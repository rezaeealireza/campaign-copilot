import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  EXAMPLE_PROMPTS,
  TEACHING_ERROR,
  createAgentClient,
  getCanonicalDraft,
  type AgentClient,
  type AgentError,
  type AgentEvent,
  type AgentRequest,
  type AgentStreamOptions,
  type FetchLike,
} from "@/lib/agent";
import { zeroSleep } from "@/test/factories";
import {
  LIVE_TEST_CONFIG,
  LIVE_TOOLS,
  canonicalToolArgs,
  makeRoundResponse,
  makeSseResponse,
  sseText,
  toolCallPayloads,
} from "@/test/live-fixtures";
import { draftingEvents } from "@/test/state-factories";

import { CampaignApp } from "./campaign-app";

function renderDemoApp() {
  const client = createAgentClient({ mode: "mock", sleep: zeroSleep });
  return render(<CampaignApp client={client} />);
}

function scriptedClient(
  stream: (request: AgentRequest, options?: AgentStreamOptions) => AsyncIterable<AgentEvent>,
): AgentClient {
  return { kind: "mock", stream };
}

function eventsClient(events: readonly AgentEvent[]): AgentClient {
  return scriptedClient(async function* () {
    for (const event of events) {
      yield event;
    }
  });
}

function createBlockingClient() {
  let resolveGate!: () => void;
  const gate = new Promise<void>((resolve) => {
    resolveGate = resolve;
  });
  let signalRef: AbortSignal | undefined;

  const client = scriptedClient(async function* (_request, options) {
    signalRef = options?.signal;
    yield { type: "run_started", goal: "Blocking test goal" };
    yield { type: "text_delta", delta: "Working on your campaign." };
    yield { type: "tool_pending", stepId: "analyze_brief", tool: "analyze_brief" };
    yield { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" };
    await gate;
    yield { type: "text_delta", delta: "Late event after stop." };
  });

  return {
    client,
    release: () => resolveGate(),
    signal: () => signalRef,
  };
}

function createDecisionClient() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requests: AgentRequest[] = [];
  const draft = getCanonicalDraft("shoe-launch");

  const client = scriptedClient(async function* (request) {
    requests.push(request);
    if (request.type === "start") {
      yield { type: "run_started", goal: request.goal };
      for (const event of draftingEvents(draft)) {
        yield event;
      }
      return;
    }
    if (request.type === "approve") {
      yield { type: "run_started", goal: request.goal };
      yield { type: "tool_running", stepId: "launch_campaign", tool: "launch_campaign" };
      await gate;
      yield {
        type: "tool_succeeded",
        stepId: "launch_campaign",
        tool: "launch_campaign",
        summary: "Simulated launch confirmed — no ads were purchased.",
        result: {
          campaignId: "cmp_gate_001",
          name: "Aero Ridge trail running shoe — Germany",
          status: "launched" as const,
          market: "Germany",
          currency: "EUR" as const,
          totalMinor: 500000,
          durationDays: 14,
          variantCount: 3,
          simulated: true as const,
        },
      };
      yield { type: "run_completed", outcome: "launched" };
      return;
    }
    if (request.type === "reject") {
      yield { type: "run_started", goal: request.goal };
      await gate;
      yield { type: "run_completed", outcome: "rejected" };
    }
  });

  return { client, release: () => release(), requests };
}

async function startExample(
  user: ReturnType<typeof userEvent.setup>,
  buttonName: RegExp,
) {
  await user.click(screen.getByRole("button", { name: buttonName }));
}

async function waitForApproval() {
  return screen.findByRole("heading", {
    name: /approve, edit, or reject this campaign/i,
  });
}

function launchStepItem() {
  const heading = screen.getByRole("heading", { name: "Launching campaign" });
  const item = heading.closest("li");
  expect(item).not.toBeNull();
  return item as HTMLElement;
}

describe("CampaignApp idle view", () => {
  it("shows the editorial idle view, persistent Demo mode, and three examples", () => {
    renderDemoApp();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /from a plain goal to a launch-ready campaign/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Demo mode")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Dark theme" })).toBeInTheDocument();

    const exampleButtons = screen
      .getAllByRole("button")
      .filter((button) => button.textContent?.includes("Curated demo") || button.textContent?.includes("Error + retry demo"));
    expect(exampleButtons).toHaveLength(3);
    expect(screen.getByRole("button", { name: /Demo: error \+ retry/i })).toHaveTextContent(
      "Error + retry demo",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("opens the mode dialog from settings and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderDemoApp();

    const settings = screen.getByRole("button", { name: "Agent mode settings" });
    await user.click(settings);
    expect(screen.getByRole("dialog", { name: "Agent mode" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(settings).toHaveFocus();
  });
});

describe("CampaignApp happy path and approval", () => {
  it("streams artifacts, pauses for approval, and only launches after explicit approval", async () => {
    const user = userEvent.setup();
    const { container } = renderDemoApp();

    await startExample(user, /New product launch/i);
    await waitForApproval();

    expect(screen.getByText("Demo mode")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeDisabled();
    expect(
      screen.getByRole("heading", { name: /approve, edit, or reject this campaign/i }),
    ).toHaveFocus();

    const narrative = screen.getByTestId("narrative-stream");
    expect(narrative).not.toHaveAttribute("aria-live");
    expect(narrative).toHaveTextContent("check the work. Brief confirmed");
    expect(narrative).toHaveTextContent(/Nothing launches until you approve/i);

    const toolList = screen.getByRole("list", { name: "Tool steps" });
    const toolItems = within(toolList).getAllByRole("listitem");
    expect(toolItems).toHaveLength(5);
    expect(
      toolItems.map((item) => within(item).getByRole("heading").textContent),
    ).toEqual([
      "Analyzing brief",
      "Suggesting audience",
      "Planning budget",
      "Drafting creatives",
      "Launching campaign",
    ]);
    expect(launchStepItem()).toHaveTextContent("Waiting for approval");
    expect(launchStepItem()).toHaveTextContent("Pending");

    const briefRegion = screen
      .getByRole("heading", { name: /01\s*Brief/ })
      .closest("section");
    expect(briefRegion).not.toBeNull();
    expect(briefRegion).toHaveTextContent("Aero Ridge trail running shoe");
    expect(within(briefRegion as HTMLElement).getByText("€5,000.00")).toBeInTheDocument();
    expect(
      screen.getByText("German trail runners and weekend hikers"),
    ).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByText("Grip for wet trails")).toHaveLength(1);
    expect(screen.getByText("Trail performance")).toBeInTheDocument();
    expect(screen.getByText("Weekend adventure")).toBeInTheDocument();
    expect(screen.getByText("Early-bird offer")).toBeInTheDocument();
    expect(container.querySelector("img, script")).toBeNull();

    const dock = screen.getByTestId("approval-dock");
    expect(within(dock).getByText(/Revision 1 — approval required/i)).toBeInTheDocument();
    expect(within(dock).getByRole("button", { name: /approve campaign/i })).toBeInTheDocument();

    await user.click(within(dock).getByRole("button", { name: /approve campaign/i }));
    const launchedHeading = await screen.findByRole("heading", {
      name: /campaign launched — simulated/i,
    });
    await waitFor(() => expect(launchedHeading).toHaveFocus());

    expect(
      screen.getByText(/Simulated launch — no ads were purchased/i),
    ).toBeInTheDocument();
    expect(screen.getByText("cmp_demo_001")).toBeInTheDocument();
    expect(screen.getByTestId("saved-draft-summary")).toHaveTextContent(
      "German trail runners",
    );
    expect(screen.getByTestId("narrative-stream")).toHaveTextContent(
      /Simulated launch confirmed as cmp_demo_001/i,
    );
    expect(launchStepItem()).toHaveTextContent("Done");
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reject/i })).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("approval-dock")).getByRole("button", { name: "Start over" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeDisabled();
  });

  it("locks cancellation and decisions while launching, then focuses the launched outcome", async () => {
    const user = userEvent.setup();
    const decision = createDecisionClient();
    render(<CampaignApp client={decision.client} />);

    await startExample(user, /New product launch/i);
    await waitForApproval();
    const dock = screen.getByTestId("approval-dock");
    await user.click(within(dock).getByRole("button", { name: /approve campaign/i }));

    expect(
      await screen.findByRole("heading", { name: /launching approved campaign/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start over" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /stop generation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit proposal/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(decision.requests.map((request) => request.type)).toEqual(["start", "approve"]);

    decision.release();
    const launchedHeading = await screen.findByRole("heading", {
      name: /campaign launched — simulated/i,
    });
    await waitFor(() => expect(launchedHeading).toHaveFocus());
    expect(screen.getByText("cmp_gate_001")).toBeInTheDocument();
  });

  it("locks controls while rejecting, never sends approve, and focuses the rejected outcome", async () => {
    const user = userEvent.setup();
    const decision = createDecisionClient();
    render(<CampaignApp client={decision.client} />);

    await startExample(user, /New product launch/i);
    await waitForApproval();
    const dock = screen.getByTestId("approval-dock");
    await user.click(within(dock).getByRole("button", { name: "Reject" }));

    expect(
      screen.getByRole("heading", { name: /rejecting campaign/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start over" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /stop generation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();

    decision.release();
    const rejectedHeading = await screen.findByRole("heading", {
      name: /campaign rejected\./i,
    });
    await waitFor(() => expect(rejectedHeading).toHaveFocus());
    expect(decision.requests.map((request) => request.type)).toEqual(["start", "reject"]);
  });
});

describe("CampaignApp recovery", () => {
  it("handles the error example, retries the failed step in place, and reaches approval", async () => {
    const user = userEvent.setup();
    renderDemoApp();

    await startExample(user, /Demo: error \+ retry/i);
    const failedHeading = await screen.findByRole("heading", {
      name: /suggesting audience could not finish/i,
    });
    expect(failedHeading).toBeInTheDocument();
    expect(screen.getAllByText(TEACHING_ERROR.message).length).toBeGreaterThanOrEqual(2);

    expect(screen.queryByTestId("approval-dock")).not.toBeInTheDocument();
    const statusPanel = screen.getByTestId("run-status-panel");
    const retryButton = within(statusPanel).getByRole("button", { name: /retry step/i });
    await waitFor(() => expect(retryButton).toHaveFocus());
    expect(screen.queryByText("Aero Ridge trail running shoe")).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Tool steps" })).getAllByRole("button", {
        name: /retry step/i,
      }),
    ).toHaveLength(1);

    await user.click(retryButton);
    await waitForApproval();

    const toolList = screen.getByRole("list", { name: "Tool steps" });
    expect(within(toolList).getAllByRole("listitem")).toHaveLength(5);
    expect(
      within(toolList).getAllByRole("heading", { name: "Suggesting audience" }),
    ).toHaveLength(1);
    const audienceStep = within(toolList)
      .getByRole("heading", { name: "Suggesting audience" })
      .closest("li");
    expect(audienceStep).toHaveTextContent("Done");
    const briefRegion = screen
      .getByRole("heading", { name: /01\s*Brief/ })
      .closest("section");
    expect(briefRegion).not.toBeNull();
    expect(briefRegion).toHaveTextContent("Barro Studio weekend pottery workshops");
    expect(
      screen.getByText("Lisbon young professionals and weekend creatives"),
    ).toBeInTheDocument();
    expect(within(briefRegion as HTMLElement).getByText("€1,200.00")).toBeInTheDocument();
  });

  it("stops generation, cancels unfinished steps, ignores late events, and starts over", async () => {
    const user = userEvent.setup();
    const blocking = createBlockingClient();
    render(<CampaignApp client={blocking.client} />);

    const textarea = screen.getByLabelText("Campaign goal");
    await user.type(textarea, "Promote a bookshop");
    await user.click(screen.getByRole("button", { name: /build my campaign/i }));

    const activityHeading = screen.getByRole("heading", { name: "Agent activity" });
    await waitFor(() => expect(activityHeading).toHaveFocus());
    const narrative = await screen.findByTestId("narrative-stream");
    await waitFor(() => expect(narrative).toHaveTextContent("Working on your campaign."));

    const toolList = await screen.findByRole("list", { name: "Tool steps" });
    const stepItem = within(toolList).getByRole("listitem");
    await waitFor(() => expect(stepItem).toHaveAttribute("aria-busy", "true"));
    expect(activityHeading).toHaveFocus();
    expect(screen.getByRole("button", { name: /stop generation/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /stop generation/i }));
    const stoppedHeading = screen.getByRole("heading", { name: /generation stopped/i });
    await waitFor(() => expect(stoppedHeading).toHaveFocus());

    expect(blocking.signal()?.aborted).toBe(true);
    expect(screen.queryByTestId("approval-dock")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /stop generation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    expect(stepItem).toHaveTextContent("Cancelled");
    expect(stepItem).toHaveAttribute("aria-busy", "false");
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();

    blocking.release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(narrative).not.toHaveTextContent("Late event after stop.");

    const statusPanel = screen.getByTestId("run-status-panel");
    await user.click(within(statusPanel).getByRole("button", { name: "Start over" }));
    const composer = screen.getByLabelText("Campaign goal");
    expect(composer).toHaveValue("Promote a bookshop");
    await waitFor(() => expect(composer).toHaveFocus());
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: "Agent activity" })).not.toBeInTheDocument();
  });

  it("aborts an active stream when Start over is used", async () => {
    const user = userEvent.setup();
    const blocking = createBlockingClient();
    render(<CampaignApp client={blocking.client} />);

    const composer = screen.getByLabelText("Campaign goal");
    await user.type(composer, "Launch a local service");
    await user.click(screen.getByRole("button", { name: /build my campaign/i }));
    const narrative = await screen.findByTestId("narrative-stream");
    await waitFor(() => expect(narrative).toHaveTextContent("Working on your campaign."));

    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(blocking.signal()?.aborted).toBe(true);

    const restoredComposer = screen.getByLabelText("Campaign goal");
    expect(restoredComposer).toHaveValue("Launch a local service");
    await waitFor(() => expect(restoredComposer).toHaveFocus());
    expect(screen.queryByTestId("approval-dock")).not.toBeInTheDocument();
    blocking.release();
  });

  it("turns thrown abort-like errors and abnormal exhaustion into safe fatal errors", async () => {
    const user = userEvent.setup();
    const throwingClient = scriptedClient(async function* () {
      yield { type: "run_started", goal: "A goal" };
      throw new DOMException("secret-token-should-not-leak", "AbortError");
    });
    const { unmount } = render(<CampaignApp client={throwingClient} />);

    await startExample(user, /New product launch/i);
    const errorHeading = await screen.findByRole("heading", {
      name: /the run could not finish/i,
    });
    await waitFor(() => expect(errorHeading).toHaveFocus());
    expect(
      screen.getByText("The agent stream was interrupted. Start over to try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret-token-should-not-leak/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("approval-dock")).not.toBeInTheDocument();

    const statusPanel = screen.getByTestId("run-status-panel");
    await user.click(within(statusPanel).getByRole("button", { name: "Start over" }));
    expect(screen.getByLabelText("Campaign goal")).toHaveValue(EXAMPLE_PROMPTS[0].prompt);
    unmount();

    const exhaustedClient = scriptedClient(async function* () {
      yield { type: "run_started", goal: "A goal" };
    });
    render(<CampaignApp client={exhaustedClient} />);
    await startExample(user, /Subscription growth/i);
    expect(
      await screen.findByText("The agent stopped unexpectedly. Start over to try again."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /the run could not finish/i }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("approval-dock")).not.toBeInTheDocument();
  });

  it("offers only Start over on a non-retryable step failure", async () => {
    const user = userEvent.setup();
    const error: AgentError = {
      code: "MODEL_OUTPUT_INVALID",
      message: "The brief could not be validated. Start over to try again.",
      retryable: false,
    };
    const client = eventsClient([
      { type: "run_started", goal: EXAMPLE_PROMPTS[0].prompt },
      { type: "tool_pending", stepId: "analyze_brief", tool: "analyze_brief" },
      { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" },
      {
        type: "tool_failed",
        stepId: "analyze_brief",
        tool: "analyze_brief",
        error,
        attempt: 1,
      },
      {
        type: "run_failed",
        error,
        failedStep: {
          stepId: "analyze_brief",
          tool: "analyze_brief",
          attempt: 1,
          error,
        },
      },
    ]);
    render(<CampaignApp client={client} />);

    await startExample(user, /New product launch/i);
    const errorHeading = await screen.findByRole("heading", {
      name: /analyzing brief could not finish/i,
    });
    await waitFor(() => expect(errorHeading).toHaveFocus());
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("approval-dock")).not.toBeInTheDocument();
    expect(screen.getAllByText(error.message).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("button", { name: "Start over" }).length).toBeGreaterThan(0);
    expect(screen.getByTestId("run-status-panel")).toHaveTextContent("Attempt 1 · start over required");
  });
});

describe("CampaignApp editing and rejection", () => {
  it("validates edits, supports reset, saves a revision with normalized values, and discards edits", async () => {
    const user = userEvent.setup();
    renderDemoApp();
    const draft = getCanonicalDraft("shoe-launch");
    const firstVariant = draft.creatives.variants[0]!;

    await startExample(user, /New product launch/i);
    await waitForApproval();
    await user.click(screen.getByRole("button", { name: /edit proposal/i }));

    const nameInput = screen.getByLabelText("Audience name");
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    expect(screen.getByText("Committed trail runners")).toBeInTheDocument();

    let saveButton = screen.getByRole("button", { name: /save changes/i });
    expect(saveButton).toBeEnabled();

    await user.clear(nameInput);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(saveButton).toBeDisabled();
    expect(screen.getByText(/1 validation issue blocking save/i)).toBeInTheDocument();

    const amountInput = screen.getByLabelText("Amount for budget line 1");
    await user.clear(amountInput);
    await user.type(amountInput, "2000.00");
    expect(screen.getByText("Over budget")).toBeInTheDocument();
    expect(screen.getByText("€5,100.00")).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /reset to suggested values/i }));
    expect(screen.getByLabelText("Audience name")).toHaveValue(draft.audience.name);
    expect(screen.getByLabelText("Amount for budget line 1")).toHaveValue("1900.00");
    expect(screen.queryByText(/validation issue blocking save/i)).not.toBeInTheDocument();
    saveButton = screen.getByRole("button", { name: /save changes/i });
    expect(saveButton).toBeEnabled();

    const locationsInput = screen.getByLabelText("Locations");
    await user.clear(locationsInput);
    await user.type(locationsInput, "Berlin, Hamburg, berlin,  Munich ");
    expect(locationsInput).toHaveValue("Berlin, Hamburg, berlin,  Munich ");

    const headlineInput = screen.getByLabelText("Headline", {
      selector: `#creative-headline-${firstVariant.id}`,
    });
    await user.clear(headlineInput);
    await user.type(headlineInput, "Grip for wet trails!");
    expect(
      screen.getByText("20/60", {
        selector: `#creative-headline-count-${firstVariant.id}`,
      }),
    ).toBeInTheDocument();

    await user.click(saveButton);
    await waitForApproval();
    expect(screen.getByText(/Revision 2 — approval required · edited/i)).toBeInTheDocument();
    expect(screen.getByText("Berlin, Hamburg, Munich")).toBeInTheDocument();
    expect(screen.getByText("Grip for wet trails!")).toBeInTheDocument();
    expect(screen.queryByLabelText("Locations")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /approve campaign/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /edit proposal/i }));
    await user.clear(screen.getByLabelText("Audience name"));
    await user.type(screen.getByLabelText("Audience name"), "Unsaved rename");
    await user.click(screen.getByRole("button", { name: /discard edits/i }));
    await waitForApproval();

    expect(screen.getByText(draft.audience.name)).toBeInTheDocument();
    expect(screen.queryByText("Unsaved rename")).not.toBeInTheDocument();
    expect(screen.getByText(/Revision 2 — approval required · edited/i)).toBeInTheDocument();
  });

  it("summarizes the saved edited draft in the launched outcome", async () => {
    const user = userEvent.setup();
    renderDemoApp();
    const firstVariant = getCanonicalDraft("shoe-launch").creatives.variants[0]!;

    await startExample(user, /New product launch/i);
    await waitForApproval();
    await user.click(screen.getByRole("button", { name: /edit proposal/i }));

    const nameInput = screen.getByLabelText("Audience name");
    await user.clear(nameInput);
    await user.type(nameInput, "Edited trail crew");
    const locationsInput = screen.getByLabelText("Locations");
    await user.clear(locationsInput);
    await user.type(locationsInput, "Berlin, Munich");
    const headlineInput = screen.getByLabelText("Headline", {
      selector: `#creative-headline-${firstVariant.id}`,
    });
    await user.clear(headlineInput);
    await user.type(headlineInput, "Edited trail headline");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitForApproval();

    const dock = screen.getByTestId("approval-dock");
    await user.click(within(dock).getByRole("button", { name: /approve campaign/i }));
    const launchedHeading = await screen.findByRole("heading", {
      name: /campaign launched — simulated/i,
    });
    await waitFor(() => expect(launchedHeading).toHaveFocus());

    const summary = screen.getByTestId("saved-draft-summary");
    expect(summary).toHaveTextContent("Edited trail crew");
    expect(summary).toHaveTextContent("Berlin, Munich");
    expect(summary).toHaveTextContent("Paid social €1,900.00");
    expect(summary).toHaveTextContent("Edited trail headline");
  });

  it("rejects from editing using the saved proposal and returns to idle with the goal prefilled", async () => {
    const user = userEvent.setup();
    renderDemoApp();

    await startExample(user, /New product launch/i);
    await waitForApproval();
    await user.click(screen.getByRole("button", { name: /edit proposal/i }));
    await user.type(screen.getByLabelText("Audience name"), " (unsaved)");
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();

    const dock = screen.getByTestId("approval-dock");
    await user.click(within(dock).getByRole("button", { name: "Reject" }));

    const rejectedHeading = await screen.findByRole("heading", {
      name: /campaign rejected\./i,
    });
    await waitFor(() => expect(rejectedHeading).toHaveFocus());
    const rejectedDock = screen.getByTestId("approval-dock");
    expect(within(rejectedDock).getByText(/Nothing was launched/i)).toBeInTheDocument();
    expect(
      within(rejectedDock).getByText(/Saved revision 1 was not launched/i),
    ).toBeInTheDocument();
    expect(launchStepItem()).toHaveTextContent("Cancelled");
    expect(launchStepItem()).toHaveTextContent("Not launched");
    expect(screen.getByTestId("narrative-stream")).not.toHaveTextContent(
      /Simulated launch confirmed/i,
    );
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Unsaved rename")).not.toBeInTheDocument();

    await user.click(within(rejectedDock).getByRole("button", { name: "Start over" }));
    const composer = screen.getByLabelText("Campaign goal");
    expect(composer).toHaveValue(EXAMPLE_PROMPTS[0].prompt);
    await waitFor(() => expect(composer).toHaveFocus());
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
  });
});

describe("CampaignApp untrusted text", () => {
  it("renders scripted narrative and artifact markup literally, never as HTML", async () => {
    const user = userEvent.setup();
    const payload = '<img src=x onerror="alert(1)">';
    const draft = getCanonicalDraft("shoe-launch");
    draft.audience.name = `Shoppers ${payload}`;
    const events: AgentEvent[] = [
      { type: "run_started", goal: EXAMPLE_PROMPTS[0].prompt },
      ...draftingEvents(draft).map((event) =>
        event.type === "text_delta" && event.delta === "Planning your campaign. "
          ? { ...event, delta: `Checking ${payload} before drafting. ` }
          : event,
      ),
    ];
    const { container } = render(<CampaignApp client={eventsClient(events)} />);

    await startExample(user, /New product launch/i);
    await waitForApproval();

    expect(screen.getByTestId("narrative-stream")).toHaveTextContent(
      `Checking ${payload} before drafting.`,
    );
    expect(screen.getByText(`Shoppers ${payload}`)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
  });
});

interface LiveFetchCall {
  url: string;
  init: RequestInit;
}

function scriptedLiveFetch(factories: Array<() => Response>): {
  fetch: FetchLike;
  calls: LiveFetchCall[];
} {
  const calls: LiveFetchCall[] = [];
  let index = 0;
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const factory = factories[index];
    index += 1;
    if (!factory) {
      throw new Error(`Unexpected live fetch call #${index}`);
    }
    return factory();
  };
  return { fetch: fetchImpl, calls };
}

function liveHappyFactories(draft = getCanonicalDraft("shoe-launch")) {
  return LIVE_TOOLS.map(
    (tool) => () =>
      makeRoundResponse(tool, draft, {
        content: [`Working on ${tool}. `],
        fragmentSize: 24,
      }),
  );
}

async function connectLive(
  user: ReturnType<typeof userEvent.setup>,
  config: { baseUrl: string; model: string; apiKey: string } = LIVE_TEST_CONFIG,
) {
  await user.click(screen.getByRole("button", { name: "Agent mode settings" }));
  const dialog = screen.getByRole("dialog", { name: "Agent mode" });
  await user.click(within(dialog).getByRole("radio", { name: /Live model/i }));
  await user.type(within(dialog).getByLabelText("Base URL"), config.baseUrl);
  await user.type(within(dialog).getByLabelText("Model"), config.model);
  await user.type(within(dialog).getByLabelText("API key"), config.apiKey);
  await user.click(within(dialog).getByRole("button", { name: "Connect live model" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Agent mode" })).not.toBeInTheDocument(),
  );
  expect(screen.getByTestId("mode-badge")).toHaveTextContent("Live model");
}

function expectSecretNotPersistedOrRendered(secret: string) {
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index) ?? "";
    expect(key).not.toContain(secret);
    expect(window.localStorage.getItem(key) ?? "").not.toContain(secret);
  }
  for (let index = 0; index < window.sessionStorage.length; index += 1) {
    const key = window.sessionStorage.key(index) ?? "";
    expect(key).not.toContain(secret);
    expect(window.sessionStorage.getItem(key) ?? "").not.toContain(secret);
  }
  expect(document.cookie).not.toContain(secret);
  expect(window.location.href).not.toContain(secret);
  expect(window.location.search).not.toContain(secret);
  expect(document.body.textContent ?? "").not.toContain(secret);
  const hrefs = Array.from(document.querySelectorAll("[href]")).map((element) =>
    element.getAttribute("href"),
  );
  expect(hrefs.join(" ")).not.toContain(secret);
}

describe("CampaignApp live mode", () => {
  it("connects, runs the live adapter, keeps the key only in memory, and clears config on Demo", async () => {
    const user = userEvent.setup();
    const draft = getCanonicalDraft("shoe-launch");
    const live = scriptedLiveFetch(liveHappyFactories(draft));
    const consoleSpies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "info").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "debug").mockImplementation(() => {}),
    ];

    render(<CampaignApp sleep={zeroSleep} fetch={live.fetch} />);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Demo mode");

    const composer = screen.getByLabelText("Campaign goal");
    await user.type(composer, "Promote a bookshop");
    await connectLive(user);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Live model");
    expect(screen.queryByText("Demo mode", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText(/In-memory key\. No backend\./i)).toBeInTheDocument();
    expect(screen.getByText(/Optional prompts for your live model/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Live model: direct browser request, simulated launches\./i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Campaign goal")).toHaveValue("Promote a bookshop");
    expect(live.calls).toHaveLength(0);
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);

    await user.click(screen.getByRole("button", { name: /build my campaign/i }));
    await waitForApproval();

    expect(live.calls).toHaveLength(4);
    for (const call of live.calls) {
      expect(call.url).toBe(`${LIVE_TEST_CONFIG.baseUrl}/chat/completions`);
      expect(call.init.method).toBe("POST");
      expect(call.init.headers).toMatchObject({
        Authorization: `Bearer ${LIVE_TEST_CONFIG.apiKey}`,
        "Content-Type": "application/json",
      });
    }
    expect(screen.getByText("Aero Ridge trail running shoe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeDisabled();
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);

    const dock = screen.getByTestId("approval-dock");
    await user.click(within(dock).getByRole("button", { name: /approve campaign/i }));
    const launchedHeading = await screen.findByRole("heading", {
      name: /campaign launched — simulated/i,
    });
    await waitFor(() => expect(launchedHeading).toHaveFocus());
    expect(screen.getByText("cmp_live_001")).toBeInTheDocument();
    expect(screen.getByText(/Simulated launch — no ads were purchased/i)).toBeInTheDocument();
    expect(live.calls).toHaveLength(4);
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);

    await user.click(
      within(screen.getByTestId("approval-dock")).getByRole("button", { name: "Start over" }),
    );
    const restoredComposer = screen.getByLabelText("Campaign goal");
    expect(restoredComposer).toHaveValue("Promote a bookshop");
    await waitFor(() => expect(restoredComposer).toHaveFocus());
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Live model");

    // Live configuration remains in memory until the user switches to Demo.
    await user.click(screen.getByRole("button", { name: "Agent mode settings" }));
    let dialog = screen.getByRole("dialog", { name: "Agent mode" });
    expect(within(dialog).getByRole("radio", { name: /Live model/i })).toBeChecked();
    expect(within(dialog).getByLabelText("Base URL")).toHaveValue(LIVE_TEST_CONFIG.baseUrl);
    expect(within(dialog).getByLabelText("Model")).toHaveValue(LIVE_TEST_CONFIG.model);
    expect(within(dialog).getByLabelText("API key")).toHaveValue(LIVE_TEST_CONFIG.apiKey);
    expect(within(dialog).getByLabelText("API key")).toHaveAttribute("type", "password");
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);

    await user.click(within(dialog).getByRole("radio", { name: /Demo mode/i }));
    await user.click(within(dialog).getByRole("button", { name: "Use Demo mode" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Agent mode" })).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Demo mode");
    expect(screen.getByText(/No key\. No backend\./i)).toBeInTheDocument();
    expect(
      screen.getByText(/Demo mode: scripted responses, simulated launches\./i),
    ).toBeInTheDocument();

    // Switching to Demo cleared the live config and key from memory.
    await user.click(screen.getByRole("button", { name: "Agent mode settings" }));
    dialog = screen.getByRole("dialog", { name: "Agent mode" });
    expect(within(dialog).getByRole("radio", { name: /Demo mode/i })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: /Live model/i }));
    expect(within(dialog).getByLabelText("Base URL")).toHaveValue("");
    expect(within(dialog).getByLabelText("Model")).toHaveValue("");
    expect(within(dialog).getByLabelText("API key")).toHaveValue("");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    // Demo runs again through MockAgent without touching fetch.
    await startExample(user, /New product launch/i);
    await waitForApproval();
    expect(live.calls).toHaveLength(4);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Demo mode");
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);

    for (const spy of consoleSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it("returns to Demo mode on a fresh mount without restoring live config", async () => {
    const user = userEvent.setup();
    const live = scriptedLiveFetch(liveHappyFactories());
    const first = render(<CampaignApp sleep={zeroSleep} fetch={live.fetch} />);
    await connectLive(user);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Live model");
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);
    first.unmount();

    render(<CampaignApp sleep={zeroSleep} fetch={live.fetch} />);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Demo mode");
    await user.click(screen.getByRole("button", { name: "Agent mode settings" }));
    const dialog = screen.getByRole("dialog", { name: "Agent mode" });
    expect(within(dialog).getByRole("radio", { name: /Demo mode/i })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: /Live model/i }));
    expect(within(dialog).getByLabelText("Base URL")).toHaveValue("");
    expect(within(dialog).getByLabelText("Model")).toHaveValue("");
    expect(within(dialog).getByLabelText("API key")).toHaveValue("");
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);
  });

  it("surfaces sanitized live errors without leaking the key and allows recovery", async () => {
    const user = userEvent.setup();
    const consoleSpies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];
    const rawProviderBody = `provider detail with ${LIVE_TEST_CONFIG.apiKey}`;
    const live = scriptedLiveFetch([() => new Response(rawProviderBody, { status: 401 })]);

    render(<CampaignApp sleep={zeroSleep} fetch={live.fetch} />);
    await connectLive(user);
    const composer = screen.getByLabelText("Campaign goal");
    await user.type(composer, "Promote a bookshop");
    await user.click(screen.getByRole("button", { name: /build my campaign/i }));

    const errorHeading = await screen.findByRole("heading", {
      name: /analyzing brief could not finish/i,
    });
    expect(errorHeading).toBeInTheDocument();
    const statusPanel = screen.getByTestId("run-status-panel");
    expect(
      within(statusPanel).getByText(
        "The API key was rejected. Check the key and live model settings.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(rawProviderBody)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();
    expect(live.calls).toHaveLength(1);
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);
    expectSecretNotPersistedOrRendered(rawProviderBody);
    for (const spy of consoleSpies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(LIVE_TEST_CONFIG.apiKey);
    }

    await user.click(within(statusPanel).getByRole("button", { name: "Start over" }));
    const restoredComposer = screen.getByLabelText("Campaign goal");
    expect(restoredComposer).toHaveValue("Promote a bookshop");
    await waitFor(() => expect(restoredComposer).toHaveFocus());
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeEnabled();
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Live model");
  });

  it("retries a failed live tool in place and resumes the remaining pipeline", async () => {
    const user = userEvent.setup();
    const draft = getCanonicalDraft("shoe-launch");
    const invalidFirstResponse = () =>
      makeSseResponse(
        sseText(toolCallPayloads("analyze_brief", canonicalToolArgs("analyze_brief", draft).slice(0, 20))),
      );
    const live = scriptedLiveFetch([invalidFirstResponse, ...liveHappyFactories(draft)]);

    render(<CampaignApp sleep={zeroSleep} fetch={live.fetch} />);
    await connectLive(user);
    await startExample(user, /New product launch/i);

    const failedHeading = await screen.findByRole("heading", {
      name: /analyzing brief could not finish/i,
    });
    expect(failedHeading).toBeInTheDocument();
    expect(screen.queryByText("Aero Ridge trail running shoe")).not.toBeInTheDocument();
    const statusPanel = screen.getByTestId("run-status-panel");
    const retryButton = within(statusPanel).getByRole("button", { name: /retry step/i });
    await waitFor(() => expect(retryButton).toHaveFocus());
    expect(
      within(statusPanel).getByText(
        "The model returned invalid tool data. Retry this step to continue.",
      ),
    ).toBeInTheDocument();
    expect(live.calls).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Agent mode settings" })).toBeDisabled();

    await user.click(retryButton);
    await waitForApproval();

    expect(live.calls).toHaveLength(5);
    expect(screen.getByText("Aero Ridge trail running shoe")).toBeInTheDocument();
    const toolList = screen.getByRole("list", { name: "Tool steps" });
    expect(within(toolList).getAllByRole("heading", { name: "Analyzing brief" })).toHaveLength(1);
    expect(
      within(toolList).getByRole("heading", { name: "Analyzing brief" }).closest("li"),
    ).toHaveTextContent("Done");
    expect(live.calls.map((call) => JSON.parse(String(call.init.body)).tool_choice)).toEqual(
      [
        "analyze_brief",
        "analyze_brief",
        "suggest_audience",
        "plan_budget",
        "draft_creatives",
      ].map((name) => ({ type: "function", function: { name } })),
    );
    expectSecretNotPersistedOrRendered(LIVE_TEST_CONFIG.apiKey);
  });
});
