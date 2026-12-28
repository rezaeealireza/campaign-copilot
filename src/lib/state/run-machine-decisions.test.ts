import { describe, expect, it } from "vitest";

import {
  createAgentError,
  getCanonicalDraft,
  type CampaignProposal,
  type LaunchConfirmation,
} from "@/lib/agent";
import { runReducer, type RunState } from "@/lib/state/run-machine";
import {
  canApprove,
  canEditProposal,
  canRetryFailedStep,
  canStartOver,
  isDrafting,
} from "@/lib/state/selectors";
import {
  SHOE_GOAL,
  applyEvents,
  awaitingApprovalState,
  startRun,
  stepFailedState,
} from "@/test/state-factories";

function launchConfirmationFor(proposal: CampaignProposal): LaunchConfirmation {
  return {
    campaignId: "cmp_demo_001",
    name: `${proposal.draft.brief.product} — ${proposal.draft.brief.market}`,
    status: "launched",
    market: proposal.draft.brief.market,
    currency: proposal.draft.budget.currency,
    totalMinor: proposal.draft.budget.totalMinor,
    durationDays: proposal.draft.brief.durationDays,
    variantCount: proposal.draft.creatives.variants.length,
    simulated: true,
  };
}

function launchingState(token = 4) {
  const awaiting = awaitingApprovalState(undefined, 1);
  const launching = runReducer(awaiting, { type: "APPROVE", token });
  return { awaiting, launching };
}

describe("approve and launch flow", () => {
  it("guards approve by state, token, and saved proposal validity", () => {
    const awaiting = awaitingApprovalState();
    for (const token of [0, -1, 2.5]) {
      expect(runReducer(awaiting, { type: "APPROVE", token })).toBe(awaiting);
    }

    const noProposal: RunState = { ...awaiting, proposal: null };
    expect(runReducer(noProposal, { type: "APPROVE", token: 1 })).toBe(noProposal);

    const proposal = awaiting.proposal;
    if (!proposal) throw new Error("Expected proposal.");
    const invalidProposal = {
      ...proposal,
      draft: {
        ...proposal.draft,
        budget: { ...proposal.draft.budget, totalMinor: proposal.draft.budget.totalMinor + 1 },
      },
    };
    const bad: RunState = { ...awaiting, proposal: invalidProposal };
    expect(runReducer(bad, { type: "APPROVE", token: 2 })).toBe(bad);

    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    expect(runReducer(editing, { type: "APPROVE", token: 2 })).toBe(editing);
  });

  it("moves a valid saved proposal into launching and locks decision actions", () => {
    const { awaiting, launching } = launchingState();
    expect(launching.status).toBe("launching");
    expect(launching.activeRequest).toBe("approve");
    expect(launching.streamToken).toBe(4);
    expect(launching.proposal).toEqual(awaiting.proposal);
    expect(launching.editBuffer).toBeNull();
    expect(launching.failedStep).toBeNull();
    expect(launching.error).toBeNull();
    expect(launching.messages.every((message) => !message.streaming)).toBe(true);
    expect(launching.steps.find((step) => step.stepId === "launch_campaign")).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "pending",
      summary: "Waiting for approval",
    });

    expect(canApprove(launching)).toBe(false);
    expect(canEditProposal(launching)).toBe(false);
    expect(canStartOver(launching)).toBe(false);
    expect(isDrafting(launching)).toBe(false);

    expect(runReducer(launching, { type: "STOP_GENERATION" })).toBe(launching);
    expect(runReducer(launching, { type: "START_OVER" })).toBe(launching);
    expect(runReducer(launching, { type: "APPROVE", token: 5 })).toBe(launching);
    expect(runReducer(launching, { type: "EDIT_PROPOSAL" })).toBe(launching);
    expect(runReducer(launching, { type: "REJECT", token: 5 })).toBe(launching);
  });

  it("streams launch running -> done with validated confirmation, then launched", () => {
    const { awaiting, launching } = launchingState(4);
    const proposal = awaiting.proposal;
    if (!proposal) throw new Error("Expected proposal.");
    const confirmation = launchConfirmationFor(proposal);

    expect(
      runReducer(launching, {
        type: "AGENT_EVENT",
        token: 4,
        event: { type: "run_started", goal: awaiting.goal ?? "" },
      }),
    ).toBe(launching);

    const prematureComplete = applyEvents(launching, 4, [
      { type: "run_completed", outcome: "launched" },
    ]);
    expect(prematureComplete).toBe(launching);

    const wrongStep = applyEvents(launching, 4, [
      { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" },
      { type: "tool_succeeded", stepId: "plan_budget", tool: "plan_budget", summary: "Nope.", result: proposal.draft.budget },
    ]);
    expect(wrongStep).toBe(launching);

    let state = applyEvents(launching, 4, [
      { type: "tool_running", stepId: "launch_campaign", tool: "launch_campaign" },
    ]);
    expect(state.steps[state.steps.length - 1]).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "running",
    });

    state = applyEvents(state, 4, [
      { type: "text_delta", delta: "Launching campaign. " },
      {
        type: "tool_succeeded",
        stepId: "launch_campaign",
        tool: "launch_campaign",
        summary: "Simulated launch confirmed — no ads were purchased.",
        result: confirmation,
      },
    ]);
    expect(state.steps[state.steps.length - 1]).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "done",
      summary: "Simulated launch confirmed — no ads were purchased.",
    });
    expect(state.launchResult).toEqual(confirmation);
    expect(state.status).toBe("launching");
    expect(state.messages[state.messages.length - 1]).toMatchObject({
      role: "agent",
      text: "Launching campaign. ",
      streaming: true,
    });

    const wrongOutcome = applyEvents(state, 4, [
      { type: "run_completed", outcome: "rejected" },
    ]);
    expect(wrongOutcome).toBe(state);

    const launched = applyEvents(state, 4, [
      { type: "text_delta", delta: "Launch complete." },
      { type: "run_completed", outcome: "launched" },
    ]);
    expect(launched.status).toBe("launched");
    expect(launched.activeRequest).toBeNull();
    expect(launched.streamToken).toBeNull();
    expect(launched.launchResult).toEqual(confirmation);
    expect(launched.error).toBeNull();
    expect(launched.failedStep).toBeNull();
    expect(launched.messages.every((message) => !message.streaming)).toBe(true);
    expect(launched.messages[launched.messages.length - 1]?.text).toBe(
      "Launching campaign. Launch complete.",
    );
    expect(canStartOver(launched)).toBe(true);

    const late = runReducer(launched, {
      type: "AGENT_EVENT",
      token: 4,
      event: { type: "text_delta", delta: "late" },
    });
    expect(late).toBe(launched);
    expect(runReducer(launched, { type: "STOP_GENERATION" })).toBe(launched);
    expect(runReducer(launched, { type: "REJECT", token: 5 })).toBe(launched);

    const reset = runReducer(launched, { type: "START_OVER" });
    expect(reset.status).toBe("idle");
    expect(reset.goalInput).toBe(SHOE_GOAL);
    expect(reset.launchResult).toBeNull();
    expect(reset.proposal).toBeNull();
    expect(reset.steps).toEqual([]);
    expect(reset.messages).toEqual([]);
  });

  it("fails launch streams safely without showing success", () => {
    const { launching } = launchingState(4);
    const withRunning = applyEvents(launching, 4, [
      { type: "tool_running", stepId: "launch_campaign", tool: "launch_campaign" },
      { type: "text_delta", delta: "Starting launch." },
    ]);
    const networkError = createAgentError("UNKNOWN", {
      message: "The launch could not be confirmed.",
    });
    const errored = applyEvents(withRunning, 4, [
      { type: "run_failed", error: networkError, failedStep: null },
    ]);
    expect(errored.status).toBe("error");
    expect(errored.activeRequest).toBeNull();
    expect(errored.streamToken).toBeNull();
    expect(errored.launchResult).toBeNull();
    expect(errored.error).toEqual(networkError);
    expect(errored.steps.find((step) => step.stepId === "launch_campaign")?.status).toBe(
      "cancelled",
    );
    expect(errored.messages.every((message) => !message.streaming)).toBe(true);
    expect(canStartOver(errored)).toBe(true);
    expect(runReducer(errored, { type: "APPROVE", token: 6 })).toBe(errored);
    expect(runReducer(errored, { type: "STOP_GENERATION" })).toBe(errored);

    const failedWithStep = applyEvents(withRunning, 4, [
      {
        type: "run_failed",
        error: networkError,
        failedStep: {
          stepId: "launch_campaign",
          tool: "launch_campaign",
          attempt: 1,
          error: networkError,
        },
      },
    ]);
    expect(failedWithStep.status).toBe("error");
    expect(failedWithStep.launchResult).toBeNull();
    expect(failedWithStep.steps.find((step) => step.stepId === "launch_campaign")).toMatchObject({
      status: "error",
      error: networkError,
      attempt: 1,
    });
  });
});

describe("reject flow and guards", () => {
  it("guards reject by state, token, and proposal", () => {
    const awaiting = awaitingApprovalState();
    expect(runReducer(awaiting, { type: "REJECT", token: 0 })).toBe(awaiting);
    expect(runReducer(awaiting, { type: "REJECT", token: -3 })).toBe(awaiting);
    const noProposal: RunState = { ...awaiting, proposal: null };
    expect(runReducer(noProposal, { type: "REJECT", token: 1 })).toBe(noProposal);

    const running = startRun();
    expect(runReducer(running, { type: "REJECT", token: 1 })).toBe(running);
    const failed = stepFailedState(getCanonicalDraft("pottery-workshop-error"));
    expect(runReducer(failed, { type: "REJECT", token: 1 })).toBe(failed);
    const stopped = runReducer(running, { type: "STOP_GENERATION" });
    expect(runReducer(stopped, { type: "REJECT", token: 1 })).toBe(stopped);
    expect(runReducer(stopped, { type: "APPROVE", token: 1 })).toBe(stopped);
    expect(runReducer(stopped, { type: "EDIT_PROPOSAL" })).toBe(stopped);
  });

  it("acknowledges rejection, cancels launch step, and blocks launch events", () => {
    const awaiting = awaitingApprovalState();
    const proposal = awaiting.proposal;
    if (!proposal) throw new Error("Expected proposal.");
    const rejecting = runReducer(awaiting, { type: "REJECT", token: 6 });
    expect(rejecting.status).toBe("rejecting");
    expect(rejecting.activeRequest).toBe("reject");
    expect(rejecting.streamToken).toBe(6);
    expect(rejecting.proposal).toBe(awaiting.proposal);
    expect(rejecting.editBuffer).toBeNull();
    expect(rejecting.messages.every((message) => !message.streaming)).toBe(true);

    expect(isDrafting(rejecting)).toBe(false);
    expect(canStartOver(rejecting)).toBe(false);
    expect(runReducer(rejecting, { type: "STOP_GENERATION" })).toBe(rejecting);
    expect(runReducer(rejecting, { type: "START_OVER" })).toBe(rejecting);
    expect(runReducer(rejecting, { type: "APPROVE", token: 7 })).toBe(rejecting);
    expect(runReducer(rejecting, { type: "REJECT", token: 7 })).toBe(rejecting);
    expect(runReducer(rejecting, { type: "EDIT_PROPOSAL" })).toBe(rejecting);

    const launchNoise = applyEvents(rejecting, 6, [
      { type: "tool_running", stepId: "launch_campaign", tool: "launch_campaign" },
      { type: "tool_succeeded", stepId: "launch_campaign", tool: "launch_campaign", summary: "No.", result: launchConfirmationFor(proposal) },
      { type: "run_completed", outcome: "launched" },
    ]);
    expect(launchNoise).toBe(rejecting);
    expect(launchNoise.launchResult).toBeNull();

    const rejected = applyEvents(rejecting, 6, [
      { type: "run_started", goal: awaiting.goal ?? "" },
      { type: "text_delta", delta: "Campaign rejected. Nothing was launched." },
      { type: "run_completed", outcome: "rejected" },
    ]);
    expect(rejected.status).toBe("rejected");
    expect(rejected.activeRequest).toBeNull();
    expect(rejected.streamToken).toBeNull();
    expect(rejected.launchResult).toBeNull();
    expect(rejected.error).toBeNull();
    expect(rejected.failedStep).toBeNull();
    expect(rejected.steps.find((step) => step.stepId === "launch_campaign")).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "cancelled",
      summary: "Not launched",
    });
    expect(rejected.messages.every((message) => !message.streaming)).toBe(true);

    const late = runReducer(rejected, {
      type: "AGENT_EVENT",
      token: 6,
      event: { type: "text_delta", delta: "late" },
    });
    expect(late).toBe(rejected);
    expect(runReducer(rejected, { type: "APPROVE", token: 7 })).toBe(rejected);
    expect(runReducer(rejected, { type: "STOP_GENERATION" })).toBe(rejected);

    const reset = runReducer(rejected, { type: "START_OVER" });
    expect(reset.status).toBe("idle");
    expect(reset.goalInput).toBe(SHOE_GOAL);
    expect(reset.proposal).toBeNull();
    expect(reset.launchResult).toBeNull();
    expect(reset.steps).toEqual([]);
  });

  it("maps a reject stream failure to error with no success outcome", () => {
    const awaiting = awaitingApprovalState();
    const rejecting = runReducer(awaiting, { type: "REJECT", token: 6 });
    const error = createAgentError("UNKNOWN", { message: "Could not acknowledge rejection." });
    const errored = applyEvents(rejecting, 6, [
      { type: "run_failed", error, failedStep: null },
    ]);
    expect(errored.status).toBe("error");
    expect(errored.launchResult).toBeNull();
    expect(errored.activeRequest).toBeNull();
    expect(errored.streamToken).toBeNull();
    expect(errored.error).toEqual(error);
    expect(errored.failedStep).toBeNull();
    expect(errored.steps.find((step) => step.stepId === "launch_campaign")).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "cancelled",
      summary: "Not launched",
    });
    expect(canRetryFailedStep(errored)).toBe(false);
    expect(runReducer(errored, { type: "RETRY_STEP", token: 8 })).toBe(errored);
  });
});

describe("start over availability", () => {
  it("resets any non-idle state except launching and rejecting", () => {
    const running = startRun();
    const stopped = runReducer(running, { type: "STOP_GENERATION" });
    const awaiting = awaitingApprovalState();
    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    const failed = stepFailedState(getCanonicalDraft("pottery-workshop-error"));
    const { launching } = launchingState();
    const rejecting = runReducer(awaiting, { type: "REJECT", token: 3 });
    const errored = applyEvents(running, 1, [
      { type: "run_failed", error: createAgentError("UNKNOWN"), failedStep: null },
    ]);

    for (const state of [running, stopped, awaiting, editing, failed, errored]) {
      expect(canStartOver(state), state.status).toBe(true);
      const reset = runReducer(state, { type: "START_OVER" });
      expect(reset.status, state.status).toBe("idle");
      expect(reset.goalInput).toBe(state.goal ?? state.goalInput);
      expect(reset.goal).toBeNull();
      expect(reset.messages).toEqual([]);
      expect(reset.steps).toEqual([]);
      expect(reset.draft).toEqual({});
      expect(reset.proposal).toBeNull();
      expect(reset.editBuffer).toBeNull();
      expect(reset.edited).toBe(false);
      expect(reset.failedStep).toBeNull();
      expect(reset.error).toBeNull();
      expect(reset.launchResult).toBeNull();
      expect(reset.activeRequest).toBeNull();
      expect(reset.streamToken).toBeNull();
    }

    expect(canStartOver(launching)).toBe(false);
    expect(canStartOver(rejecting)).toBe(false);
    expect(runReducer(launching, { type: "START_OVER" })).toBe(launching);
    expect(runReducer(rejecting, { type: "START_OVER" })).toBe(rejecting);
  });
});
