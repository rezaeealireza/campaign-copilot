import { describe, expect, it } from "vitest";

import { createProposal, getCanonicalDraft } from "./mock-fixtures";
import {
  DRAFTING_PIPELINE,
  MOCK_TIMING,
  MockAgent,
  TEACHING_ERROR,
  chunkNarrative,
} from "./mock-agent";
import { createAgentClient } from "./index";
import {
  CampaignDraftSchema,
  CampaignProposalSchema,
  LaunchConfirmationSchema,
  type AgentEvent,
  type AgentRequest,
  type CampaignProposal,
  type FailedStep,
  type PartialCampaignDraft,
  type ToolSucceededEvent,
} from "./schemas";
import { collectEvents, zeroSleep } from "@/test/factories";
import type { SleepFn } from "./types";

const SHOE_GOAL = "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.";
const COFFEE_GOAL = "Launch a sustainable coffee subscription in the UK with £3,000 over one month.";
const POTTERY_GOAL =
  "Fill weekend pottery workshops in Lisbon with a budget of €1,200 over the next 10 days.";

function makeZeroDelayAgent(): MockAgent {
  return new MockAgent({ sleep: zeroSleep });
}

function expectApproval(events: AgentEvent[]): CampaignProposal {
  const last = events[events.length - 1];
  expect(last?.type).toBe("approval_required");
  if (last?.type !== "approval_required") {
    throw new Error("Expected approval_required as the terminal event.");
  }
  expect(CampaignProposalSchema.safeParse(last.proposal).success).toBe(true);
  return last.proposal;
}

function completedDraftFrom(events: AgentEvent[]): PartialCampaignDraft {
  const partial: PartialCampaignDraft = {};
  for (const event of events) {
    if (event.type !== "tool_succeeded") continue;
    if (event.tool === "analyze_brief") partial.brief = event.result;
    if (event.tool === "suggest_audience") partial.audience = event.result;
    if (event.tool === "plan_budget") partial.budget = event.result;
    if (event.tool === "draft_creatives") partial.creatives = event.result;
  }
  return partial;
}

function toolEvents(events: AgentEvent[]) {
  return events.filter(
    (event): event is Extract<AgentEvent, { type: "tool_pending" | "tool_running" | "tool_failed" }> =>
      event.type === "tool_pending" || event.type === "tool_running" || event.type === "tool_failed",
  );
}

function succeededEvents(events: AgentEvent[]): ToolSucceededEvent[] {
  return events.filter((event): event is ToolSucceededEvent => event.type === "tool_succeeded");
}

describe("chunkNarrative", () => {
  it("splits text into deterministic 2–4 word chunks while preserving exact text", () => {
    const samples = [
      "One two three four five.",
      "One two three four five six seven eight nine ten eleven twelve thirteen.",
      "Line one\nLine two continues here with several more words to chunk cleanly.",
      "one two",
      "one two three four",
    ];
    for (const text of samples) {
      const chunks = chunkNarrative(text);
      expect(chunks.join("")).toBe(text);
      for (const chunk of chunks) {
        const wordCount = chunk.trim().split(/\s+/).length;
        expect(wordCount).toBeGreaterThanOrEqual(2);
        expect(wordCount).toBeLessThanOrEqual(4);
      }
    }
    expect(chunkNarrative("Single")).toEqual(["Single"]);
  });
});

describe("MockAgent drafting", () => {
  it("streams the full pipeline and stops at approval without launch events", async () => {
    const agent = makeZeroDelayAgent();
    const events = await collectEvents(agent, { type: "start", goal: SHOE_GOAL });

    expect(events[0]).toEqual({ type: "run_started", goal: SHOE_GOAL });
    expect(events.some((event) => event.type === "text_delta")).toBe(true);
    const narrative = events
      .filter((event): event is Extract<AgentEvent, { type: "text_delta" }> => event.type === "text_delta")
      .map((event) => event.delta)
      .join("");
    expect(narrative).toContain("check the work.\n\nBrief confirmed:");
    expect(narrative).not.toContain("check the work.Brief confirmed");
    expect(events.some((event) => event.type === "run_completed")).toBe(false);
    expect(events.some((event) => event.type === "run_failed")).toBe(false);
    expect(toolEvents(events).some((event) => event.tool === "launch_campaign")).toBe(false);

    const pending = toolEvents(events).filter((event) => event.type === "tool_pending");
    const running = toolEvents(events).filter((event) => event.type === "tool_running");
    expect(pending.map((event) => event.tool)).toEqual([...DRAFTING_PIPELINE]);
    expect(running.map((event) => event.tool)).toEqual([...DRAFTING_PIPELINE]);
    expect(pending.every((event) => event.stepId === event.tool)).toBe(true);
    expect(running.every((event) => event.stepId === event.tool)).toBe(true);

    for (const tool of DRAFTING_PIPELINE) {
      const indices = events.flatMap((event, index) =>
        "tool" in event && event.tool === tool ? [index] : [],
      );
      const pendingIndex = indices[0];
      const runningIndex = indices[1];
      const succeededIndex = indices[2];
      expect(pendingIndex).toBeTypeOf("number");
      expect(runningIndex).toBeTypeOf("number");
      expect(succeededIndex).toBeTypeOf("number");
      if (
        pendingIndex !== undefined &&
        runningIndex !== undefined &&
        succeededIndex !== undefined
      ) {
        expect(events[pendingIndex]?.type).toBe("tool_pending");
        expect(events[runningIndex]?.type).toBe("tool_running");
        expect(events[succeededIndex]?.type).toBe("tool_succeeded");
      }
    }

    const successes = succeededEvents(events);
    expect(successes.map((event) => event.tool)).toEqual([...DRAFTING_PIPELINE]);
    for (const success of successes) {
      expect(success.stepId).toBe(success.tool);
      expect(success.summary.length).toBeGreaterThan(0);
    }

    const proposal = expectApproval(events);
    expect(proposal.id).toBe("proposal-1");
    expect(proposal.revision).toBe(1);
    expect(CampaignDraftSchema.safeParse(proposal.draft).success).toBe(true);
    expect(proposal.draft.brief.budget).toEqual({ amountMinor: 500000, currency: "EUR" });
    expect(proposal.draft.brief.durationDays).toBe(14);
    expect(proposal.draft.creatives.variants).toHaveLength(3);
  });

  it("produces identical non-timing events for identical requests", async () => {
    const first = await collectEvents(makeZeroDelayAgent(), { type: "start", goal: COFFEE_GOAL });
    const second = await collectEvents(makeZeroDelayAgent(), { type: "start", goal: COFFEE_GOAL });
    expect(second).toEqual(first);
    expect(expectApproval(first).draft.brief.budget).toEqual({
      amountMinor: 300000,
      currency: "GBP",
    });
  });

  it("uses injected delays and realistic default timing constants", async () => {
    const delays: number[] = [];
    const recordingSleep: SleepFn = async (ms) => {
      delays.push(ms);
    };
    const agent = new MockAgent({ sleep: recordingSleep });
    await collectEvents(agent, { type: "start", goal: SHOE_GOAL });

    expect(delays.filter((ms) => ms === MOCK_TIMING.pendingMs)).toHaveLength(4);
    expect(delays.filter((ms) => ms === MOCK_TIMING.stepMs)).toHaveLength(4);
    expect(delays.filter((ms) => ms === MOCK_TIMING.textChunkMs).length).toBeGreaterThan(0);
    const totalMs = delays.reduce((sum, ms) => sum + ms, 0);
    expect(totalMs).toBeGreaterThanOrEqual(6000);
    expect(totalMs).toBeLessThanOrEqual(9000);
  });

  it("supports the generic path for non-canonical goals", async () => {
    const goal = "Grow our newsletter list.";
    const events = await collectEvents(makeZeroDelayAgent(), { type: "start", goal });
    const proposal = expectApproval(events);
    expect(proposal.draft.brief.market).toBe("Global (English)");
    expect(proposal.draft.brief.assumptions.length).toBeGreaterThanOrEqual(3);
    expect(proposal.draft.budget.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(
      proposal.draft.budget.totalMinor,
    );
  });

  it("fails suggest_audience once, then retry resumes at the same step", async () => {
    const agent = makeZeroDelayAgent();
    const firstRun = await collectEvents(agent, { type: "start", goal: POTTERY_GOAL });

    const failedEvents = toolEvents(firstRun).filter((event) => event.type === "tool_failed");
    expect(failedEvents).toHaveLength(1);
    expect(failedEvents[0]).toMatchObject({
      type: "tool_failed",
      stepId: "suggest_audience",
      tool: "suggest_audience",
      attempt: 1,
      error: TEACHING_ERROR,
    });
    expect(TEACHING_ERROR).toEqual({
      code: "TOOL_TIMEOUT",
      message: "The audience insights service timed out. Retry this step to continue.",
      retryable: true,
    });

    const runFailed = firstRun[firstRun.length - 1];
    expect(runFailed).toEqual({
      type: "run_failed",
      error: TEACHING_ERROR,
      failedStep: {
        stepId: "suggest_audience",
        tool: "suggest_audience",
        attempt: 1,
        error: TEACHING_ERROR,
      },
    });
    expect(succeededEvents(firstRun).map((event) => event.tool)).toEqual(["analyze_brief"]);
    expect(firstRun.some((event) => event.type === "approval_required")).toBe(false);

    if (runFailed?.type !== "run_failed" || runFailed.failedStep === null) {
      throw new Error("Expected a failed step.");
    }
    const failedStep: FailedStep = runFailed.failedStep;
    const completedDraft = completedDraftFrom(firstRun);
    expect(completedDraft.brief).toBeDefined();

    const retryEvents = await collectEvents(agent, {
      type: "retry_step",
      goal: POTTERY_GOAL,
      failedStep,
      completedDraft,
    });

    expect(retryEvents[0]).toEqual({ type: "run_started", goal: POTTERY_GOAL });
    expect(retryEvents[1]).toEqual({
      type: "tool_pending",
      stepId: "suggest_audience",
      tool: "suggest_audience",
    });
    expect(toolEvents(retryEvents).some((event) => event.tool === "analyze_brief")).toBe(false);
    expect(toolEvents(retryEvents).filter((event) => event.type === "tool_pending").map((event) => event.tool)).toEqual([
      "suggest_audience",
      "plan_budget",
      "draft_creatives",
    ]);
    expect(retryEvents.filter((event) => event.type === "tool_failed")).toHaveLength(0);

    const proposal = expectApproval(retryEvents);
    expect(proposal.draft.brief).toEqual(completedDraft.brief);
    expect(proposal.draft.brief.budget).toEqual({ amountMinor: 120000, currency: "EUR" });
    expect(proposal.draft.brief.durationDays).toBe(10);
    expect(proposal.draft.brief.market).toContain("Lisbon");

    const restarted = await collectEvents(agent, { type: "start", goal: POTTERY_GOAL });
    expect(restarted[restarted.length - 1]).toMatchObject({
      type: "run_failed",
      failedStep: { stepId: "suggest_audience", attempt: 1 },
    });
  });

  it("retries any later failed step and emits only remaining steps", async () => {
    const agent = makeZeroDelayAgent();
    const draft = getCanonicalDraft("coffee-subscription");
    const failedStep: FailedStep = {
      stepId: "plan_budget",
      tool: "plan_budget",
      attempt: 1,
      error: {
        code: "TOOL_FAILED",
        message: "Budget service failed.",
        retryable: true,
      },
    };
    const events = await collectEvents(agent, {
      type: "retry_step",
      goal: COFFEE_GOAL,
      failedStep,
      completedDraft: { brief: draft.brief, audience: draft.audience },
    });

    expect(toolEvents(events).filter((event) => event.type === "tool_pending").map((event) => event.tool)).toEqual([
      "plan_budget",
      "draft_creatives",
    ]);
    const proposal = expectApproval(events);
    expect(proposal.draft.audience).toEqual(draft.audience);
    expect(proposal.draft.brief).toEqual(draft.brief);
  });

  it("rejects an unknown retry tool with a fatal BAD_REQUEST error", async () => {
    const agent = makeZeroDelayAgent();
    const failedStep: FailedStep = {
      stepId: "launch_campaign",
      tool: "launch_campaign",
      attempt: 1,
      error: {
        code: "TOOL_FAILED",
        message: "Failed.",
        retryable: true,
      },
    };
    const events = await collectEvents(agent, {
      type: "retry_step",
      goal: SHOE_GOAL,
      failedStep,
      completedDraft: {},
    });
    expect(events).toEqual([
      { type: "run_started", goal: SHOE_GOAL },
      {
        type: "run_failed",
        error: expect.objectContaining({ code: "BAD_REQUEST", retryable: false }),
        failedStep: null,
      },
    ]);
  });
});

describe("MockAgent approvals and rejections", () => {
  it("approves with validated, proposal-derived launch confirmation and simulation disclosure", async () => {
    const agent = makeZeroDelayAgent();
    const proposal = expectApproval(
      await collectEvents(agent, { type: "start", goal: SHOE_GOAL }),
    );
    const editedProposal: CampaignProposal = {
      ...proposal,
      revision: 2,
      draft: {
        ...proposal.draft,
        brief: {
          ...proposal.draft.brief,
          product: "Edited trail shoe",
          market: "Austria",
          budget: {
            ...proposal.draft.brief.budget,
            amountMinor: proposal.draft.brief.budget.amountMinor + 1000,
          },
        },
        budget: {
          ...proposal.draft.budget,
          lines: proposal.draft.budget.lines.map((line, index) =>
            index === 0 ? { ...line, amountMinor: line.amountMinor + 1000 } : line,
          ),
          totalMinor: proposal.draft.budget.totalMinor + 1000,
        },
      },
    };

    const events = await collectEvents(agent, {
      type: "approve",
      goal: SHOE_GOAL,
      proposal: editedProposal,
      edited: true,
    });

    expect(events[0]).toEqual({ type: "run_started", goal: SHOE_GOAL });
    expect(events[1]).toEqual({
      type: "tool_running",
      stepId: "launch_campaign",
      tool: "launch_campaign",
    });
    expect(events.some((event) => event.type === "tool_pending")).toBe(false);
    const success = events.find((event) => event.type === "tool_succeeded");
    expect(success?.type).toBe("tool_succeeded");
    if (success?.type !== "tool_succeeded" || success.tool !== "launch_campaign") {
      throw new Error("Expected launch_campaign tool_succeeded.");
    }
    expect(LaunchConfirmationSchema.safeParse(success.result).success).toBe(true);
    expect(success.result).toMatchObject({
      campaignId: "cmp_demo_001",
      status: "launched",
      simulated: true,
      market: "Austria",
      currency: "EUR",
      totalMinor: 501000,
      durationDays: 14,
      variantCount: 3,
    });
    expect(success.result.name).toContain("Edited trail shoe");
    expect(events.some((event) => event.type === "text_delta")).toBe(true);
    expect(events[events.length - 1]).toEqual({ type: "run_completed", outcome: "launched" });
  });

  it("refuses to launch an invalid proposal", async () => {
    const agent = makeZeroDelayAgent();
    const proposal = createProposal(getCanonicalDraft("shoe-launch"));
    proposal.draft.budget.lines[0] = {
      ...proposal.draft.budget.lines[0]!,
      amountMinor: 1,
    };

    const events = await collectEvents(agent, {
      type: "approve",
      goal: SHOE_GOAL,
      proposal,
      edited: false,
    });

    expect(events[0]).toEqual({ type: "run_started", goal: SHOE_GOAL });
    expect(events[1]).toMatchObject({
      type: "run_failed",
      error: expect.objectContaining({ code: "BAD_REQUEST", retryable: false }),
      failedStep: null,
    });
    expect(events.some((event) => event.type === "tool_running")).toBe(false);
    expect(events.some((event) => event.type === "tool_succeeded")).toBe(false);
    expect(events.some((event) => event.type === "run_completed")).toBe(false);
  });

  it("rejects without any launch events", async () => {
    const agent = makeZeroDelayAgent();
    const proposal = createProposal(getCanonicalDraft("pottery-workshop-error"));
    const events = await collectEvents(agent, {
      type: "reject",
      goal: POTTERY_GOAL,
      proposal,
      edited: false,
    });

    expect(events[0]).toEqual({ type: "run_started", goal: POTTERY_GOAL });
    expect(events.some((event) => event.type === "text_delta")).toBe(true);
    expect(events.some((event) => event.type.startsWith("tool_"))).toBe(false);
    expect(events.some((event) => event.type === "approval_required")).toBe(false);
    expect(events[events.length - 1]).toEqual({ type: "run_completed", outcome: "rejected" });
  });
});

describe("MockAgent abort handling and factory", () => {
  it("throws AbortError before emitting anything when the signal is already aborted", async () => {
    const agent = makeZeroDelayAgent();
    const controller = new AbortController();
    controller.abort();
    const events: AgentEvent[] = [];
    const consumption = (async () => {
      for await (const event of agent.stream(
        { type: "start", goal: SHOE_GOAL },
        { signal: controller.signal },
      )) {
        events.push(event);
      }
    })();
    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(events).toEqual([]);
  });

  it("stops promptly on abort mid-stream and emits no terminal event", async () => {
    const controller = new AbortController();
    let calls = 0;
    const abortingSleep: SleepFn = async () => {
      calls += 1;
      if (calls === 2) {
        controller.abort();
      }
    };
    const agent = new MockAgent({ sleep: abortingSleep });
    const events: AgentEvent[] = [];
    const consumption = (async () => {
      for await (const event of agent.stream(
        { type: "start", goal: SHOE_GOAL },
        { signal: controller.signal },
      )) {
        events.push(event);
      }
    })();
    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(events[0]?.type).toBe("run_started");
    expect(
      events.some(
        (event) =>
          event.type === "approval_required" ||
          event.type === "run_completed" ||
          event.type === "run_failed",
      ),
    ).toBe(false);
  });

  it("aborts an approve stream before emitting a launch confirmation", async () => {
    const controller = new AbortController();
    const abortingSleep: SleepFn = async () => {
      controller.abort();
    };
    const agent = new MockAgent({ sleep: abortingSleep });
    const request: AgentRequest = {
      type: "approve",
      goal: SHOE_GOAL,
      proposal: createProposal(getCanonicalDraft("shoe-launch")),
      edited: false,
    };
    const events: AgentEvent[] = [];
    const consumption = (async () => {
      for await (const event of agent.stream(request, { signal: controller.signal })) {
        events.push(event);
      }
    })();
    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(events.map((event) => event.type)).toEqual(["run_started", "tool_running"]);
  });

  it("constructs the mock client through createAgentClient", async () => {
    const client = createAgentClient({ mode: "mock", sleep: zeroSleep });
    expect(client.kind).toBe("mock");
    const events = await collectEvents(client, { type: "start", goal: COFFEE_GOAL });
    expect(events[events.length - 1]?.type).toBe("approval_required");
  });
});
