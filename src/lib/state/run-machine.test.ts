import { describe, expect, it } from "vitest";

import {
  createAgentError,
  createProposal,
  getCanonicalDraft,
  type AgentEvent,
  type CampaignProposal,
  type LaunchConfirmation,
} from "@/lib/agent";
import { createInitialRunState } from "@/lib/state/initial-state";
import { runReducer, type RunState } from "@/lib/state/run-machine";
import { canRetryFailedStep, isDrafting } from "@/lib/state/selectors";
import {
  SHOE_GOAL,
  TIMEOUT_ERROR,
  applyActions,
  applyEvents,
  draftingEvents,
  startRun,
  stepFailedEvents,
} from "@/test/state-factories";

function confirmationFor(proposal: CampaignProposal): LaunchConfirmation {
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

describe("initial state and idle composer", () => {
  it("starts idle with empty run fields", () => {
    expect(createInitialRunState()).toEqual({
      status: "idle",
      goalInput: "",
      goal: null,
      activeRequest: null,
      streamToken: null,
      messages: [],
      steps: [],
      draft: {},
      proposal: null,
      editBuffer: null,
      edited: false,
      failedStep: null,
      error: null,
      launchResult: null,
    });
    expect(createInitialRunState("seed").goalInput).toBe("seed");
  });

  it("updates goal input up to 500 characters and ignores longer values", () => {
    const initial = createInitialRunState();
    const typed = runReducer(initial, { type: "SET_GOAL_INPUT", value: "  A goal  " });
    expect(typed.goalInput).toBe("  A goal  ");
    expect(typed.status).toBe("idle");

    const max = "x".repeat(500);
    const atLimit = runReducer(initial, { type: "SET_GOAL_INPUT", value: max });
    expect(atLimit.goalInput).toBe(max);

    const overLimit = runReducer(atLimit, { type: "SET_GOAL_INPUT", value: "x".repeat(501) });
    expect(overLimit).toBe(atLimit);

    const unchanged = runReducer(atLimit, { type: "SET_GOAL_INPUT", value: max });
    expect(unchanged).toBe(atLimit);
  });

  it("guards goal submission for trimmed length and token validity", () => {
    const blank = runReducer(createInitialRunState(), { type: "SET_GOAL_INPUT", value: "   " });
    expect(runReducer(blank, { type: "SUBMIT_GOAL", token: 1 })).toBe(blank);

    const tooLong = createInitialRunState("x".repeat(501));
    expect(runReducer(tooLong, { type: "SUBMIT_GOAL", token: 1 })).toBe(tooLong);

    const ready = runReducer(createInitialRunState(), {
      type: "SET_GOAL_INPUT",
      value: "  Launch a product  ",
    });
    for (const token of [0, -1, 1.5, Number.NaN]) {
      expect(runReducer(ready, { type: "SUBMIT_GOAL", token })).toBe(ready);
    }

    const running = runReducer(ready, { type: "SUBMIT_GOAL", token: 7 });
    expect(running).toMatchObject({
      status: "running",
      goalInput: "Launch a product",
      goal: "Launch a product",
      activeRequest: "start",
      streamToken: 7,
      messages: [],
      steps: [],
      draft: {},
      proposal: null,
      editBuffer: null,
      edited: false,
      failedStep: null,
      error: null,
      launchResult: null,
    });
  });

  it("starts examples immediately and ignores invalid example actions", () => {
    const initial = createInitialRunState();
    expect(runReducer(initial, { type: "RUN_EXAMPLE", goal: "  ", token: 1 })).toBe(initial);
    expect(runReducer(initial, { type: "RUN_EXAMPLE", goal: SHOE_GOAL, token: 0 })).toBe(initial);

    const running = runReducer(initial, { type: "RUN_EXAMPLE", goal: SHOE_GOAL, token: 3 });
    expect(running).toMatchObject({
      status: "running",
      goalInput: SHOE_GOAL,
      goal: SHOE_GOAL,
      activeRequest: "start",
      streamToken: 3,
    });

    expect(
      runReducer(running, { type: "RUN_EXAMPLE", goal: SHOE_GOAL, token: 4 }),
    ).toBe(running);
    expect(runReducer(running, { type: "SET_GOAL_INPUT", value: "edited" })).toBe(running);
    expect(runReducer(running, { type: "SUBMIT_GOAL", token: 4 })).toBe(running);
  });
});

describe("drafting events", () => {
  it("appends narrative deltas lazily to one streaming agent message", () => {
    const running = startRun();
    const first = runReducer(running, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "text_delta", delta: "Hello " },
    });
    expect(first.messages).toEqual([
      { id: "msg-1", role: "agent", text: "Hello ", streaming: true },
    ]);

    const second = runReducer(first, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "text_delta", delta: "world." },
    });
    expect(second.messages).toEqual([
      { id: "msg-1", role: "agent", text: "Hello world.", streaming: true },
    ]);
  });

  it("ignores events with a wrong token or malformed event payload", () => {
    const running = startRun();
    const wrongToken = runReducer(running, {
      type: "AGENT_EVENT",
      token: 2,
      event: { type: "text_delta", delta: "late" },
    });
    expect(wrongToken).toBe(running);

    const invalid = runReducer(running, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "text_delta", delta: "" },
    });
    expect(invalid).toBe(running);

    const unknown = runReducer(running, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "not_an_event" } as unknown as AgentEvent,
    });
    expect(unknown).toBe(running);

    const runStarted = runReducer(running, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "run_started", goal: SHOE_GOAL },
    });
    expect(runStarted).toBe(running);
  });

  it("moves steps pending -> running -> done without duplicates and fills draft artifacts", () => {
    const draft = getCanonicalDraft("shoe-launch");
    let state = startRun();
    state = applyEvents(state, 1, [
      { type: "tool_pending", stepId: "analyze_brief", tool: "analyze_brief" },
    ]);
    expect(state.steps).toEqual([
      { stepId: "analyze_brief", tool: "analyze_brief", status: "pending" },
    ]);

    state = applyEvents(state, 1, [
      { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" },
    ]);
    expect(state.steps).toHaveLength(1);
    expect(state.steps[0]).toMatchObject({ status: "running" });

    state = applyEvents(state, 1, [
      {
        type: "tool_succeeded",
        stepId: "analyze_brief",
        tool: "analyze_brief",
        summary: "Brief analyzed.",
        result: draft.brief,
      },
    ]);
    expect(state.draft.brief).toEqual(draft.brief);
    expect(state.steps[0]).toEqual({
      stepId: "analyze_brief",
      tool: "analyze_brief",
      status: "done",
      summary: "Brief analyzed.",
    });

    const remaining: AgentEvent[] = [
      { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
      { type: "tool_running", stepId: "suggest_audience", tool: "suggest_audience" },
      {
        type: "tool_succeeded",
        stepId: "suggest_audience",
        tool: "suggest_audience",
        summary: "Audience proposed.",
        result: draft.audience,
      },
      { type: "tool_pending", stepId: "plan_budget", tool: "plan_budget" },
      { type: "tool_running", stepId: "plan_budget", tool: "plan_budget" },
      {
        type: "tool_succeeded",
        stepId: "plan_budget",
        tool: "plan_budget",
        summary: "Budget allocated.",
        result: draft.budget,
      },
      { type: "tool_pending", stepId: "draft_creatives", tool: "draft_creatives" },
      { type: "tool_running", stepId: "draft_creatives", tool: "draft_creatives" },
      {
        type: "tool_succeeded",
        stepId: "draft_creatives",
        tool: "draft_creatives",
        summary: "Creative variants drafted.",
        result: draft.creatives,
      },
    ];
    state = applyEvents(state, 1, remaining);

    expect(state.steps.map((step) => step.stepId)).toEqual([
      "analyze_brief",
      "suggest_audience",
      "plan_budget",
      "draft_creatives",
    ]);
    expect(state.steps.every((step) => step.status === "done")).toBe(true);
    expect(state.draft).toEqual(draft);
    expect(state.status).toBe("running");
  });

  it("resets an existing step card when tool_pending repeats", () => {
    const draft = getCanonicalDraft("pottery-workshop-error");
    let state = startRun();
    state = applyEvents(state, 1, [
      { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
      { type: "tool_running", stepId: "suggest_audience", tool: "suggest_audience" },
      {
        type: "tool_failed",
        stepId: "suggest_audience",
        tool: "suggest_audience",
        attempt: 1,
        error: TIMEOUT_ERROR,
      },
      { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
    ]);
    expect(state.steps).toEqual([
      { stepId: "suggest_audience", tool: "suggest_audience", status: "pending" },
    ]);
    expect(state.draft).not.toHaveProperty("audience");
    expect(draft.audience).toBeDefined();
  });

  it("records tool_failed while running, then transitions to step_failed on run_failed", () => {
    const draft = getCanonicalDraft("pottery-workshop-error");
    let state = startRun();
    state = applyEvents(state, 1, stepFailedEvents(draft).slice(0, 6));
    expect(state.status).toBe("running");
    expect(state.error).toEqual(TIMEOUT_ERROR);
    expect(state.steps[1]).toEqual({
      stepId: "suggest_audience",
      tool: "suggest_audience",
      status: "error",
      error: TIMEOUT_ERROR,
      attempt: 1,
    });

    const failed = applyEvents(state, 1, [
      {
        type: "run_failed",
        error: TIMEOUT_ERROR,
        failedStep: {
          stepId: "suggest_audience",
          tool: "suggest_audience",
          attempt: 1,
          error: TIMEOUT_ERROR,
        },
      },
    ]);
    expect(failed.status).toBe("step_failed");
    expect(failed.activeRequest).toBeNull();
    expect(failed.streamToken).toBeNull();
    expect(failed.failedStep).toEqual({
      stepId: "suggest_audience",
      tool: "suggest_audience",
      attempt: 1,
      error: TIMEOUT_ERROR,
    });
    expect(failed.error).toEqual(TIMEOUT_ERROR);
    expect(failed.steps.map((step) => step.status)).toEqual(["done", "error"]);
    expect(failed.draft.brief).toEqual(draft.brief);
    expect(canRetryFailedStep(failed)).toBe(true);
    expect(isDrafting(failed)).toBe(false);

    const late = runReducer(failed, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "text_delta", delta: "late" },
    });
    expect(late).toBe(failed);
  });

  it("handles fatal run_failed by cancelling unfinished steps", () => {
    const draft = getCanonicalDraft("shoe-launch");
    let state = startRun();
    state = applyEvents(state, 1, [
      { type: "text_delta", delta: "Working." },
      { type: "tool_pending", stepId: "analyze_brief", tool: "analyze_brief" },
      { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" },
      {
        type: "tool_succeeded",
        stepId: "analyze_brief",
        tool: "analyze_brief",
        summary: "Brief analyzed.",
        result: draft.brief,
      },
      { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
      { type: "tool_running", stepId: "suggest_audience", tool: "suggest_audience" },
    ]);
    const fatal = createAgentError("MODEL_OUTPUT_INVALID");
    const errored = applyEvents(state, 1, [
      { type: "run_failed", error: fatal, failedStep: null },
    ]);

    expect(errored.status).toBe("error");
    expect(errored.activeRequest).toBeNull();
    expect(errored.streamToken).toBeNull();
    expect(errored.failedStep).toBeNull();
    expect(errored.error).toEqual(fatal);
    expect(errored.steps.map((step) => step.status)).toEqual(["done", "cancelled"]);
    expect(errored.draft.brief).toEqual(draft.brief);
    expect(errored.messages.every((message) => !message.streaming)).toBe(true);
    expect(runReducer(errored, { type: "STOP_GENERATION" })).toBe(errored);
    expect(runReducer(errored, { type: "RETRY_STEP", token: 2 })).toBe(errored);
    expect(
      runReducer(errored, {
        type: "AGENT_EVENT",
        token: 1,
        event: { type: "text_delta", delta: "late" },
      }),
    ).toBe(errored);
  });

  it("ignores launch tool events during drafting and stores approval only after a complete draft", () => {
    const draft = getCanonicalDraft("shoe-launch");
    const proposal = createProposal(draft);
    let running = startRun();

    const earlyApproval = applyEvents(running, 1, [
      { type: "approval_required", proposal },
    ]);
    expect(earlyApproval).toBe(running);

    const launchNoise = applyEvents(running, 1, [
      { type: "tool_pending", stepId: "launch_campaign", tool: "launch_campaign" },
      { type: "tool_running", stepId: "launch_campaign", tool: "launch_campaign" },
      {
        type: "tool_succeeded",
        stepId: "launch_campaign",
        tool: "launch_campaign",
        summary: "Simulated launch confirmed.",
        result: confirmationFor(proposal),
      },
    ]);
    expect(launchNoise).toBe(running);
    expect(launchNoise.launchResult).toBeNull();

    running = applyEvents(running, 1, draftingEvents(draft).slice(0, -1));
    expect(running.draft).toEqual(draft);
    expect(running.proposal).toBeNull();

    const invalidProposal = applyEvents(running, 1, [
      {
        type: "approval_required",
        proposal: { ...proposal, revision: 0 },
      } as unknown as AgentEvent,
    ]);
    expect(invalidProposal).toBe(running);

    const awaiting = applyEvents(running, 1, [{ type: "approval_required", proposal }]);
    expect(awaiting.status).toBe("awaiting_approval");
    expect(awaiting.activeRequest).toBeNull();
    expect(awaiting.streamToken).toBeNull();
    expect(awaiting.proposal?.id).toBe(proposal.id);
    expect(awaiting.proposal?.revision).toBe(1);
    expect(awaiting.steps.map((step) => step.stepId)).toEqual([
      "analyze_brief",
      "suggest_audience",
      "plan_budget",
      "draft_creatives",
      "launch_campaign",
    ]);
    expect(awaiting.steps[4]).toEqual({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "pending",
      summary: "Waiting for approval",
    });
    expect(awaiting.messages.every((message) => !message.streaming)).toBe(true);
    expect(awaiting.launchResult).toBeNull();
  });
});

describe("stop, retry and staleness guards", () => {
  it("stops generation, cancels pending/running steps and keeps completed work", () => {
    const draft = getCanonicalDraft("shoe-launch");
    let running = startRun();
    running = applyEvents(running, 1, [
      { type: "text_delta", delta: "Working." },
      { type: "tool_pending", stepId: "analyze_brief", tool: "analyze_brief" },
      { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" },
      {
        type: "tool_succeeded",
        stepId: "analyze_brief",
        tool: "analyze_brief",
        summary: "Brief analyzed.",
        result: draft.brief,
      },
      { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
      { type: "tool_running", stepId: "suggest_audience", tool: "suggest_audience" },
    ]);
    expect(isDrafting(running)).toBe(true);

    const stopped = runReducer(running, { type: "STOP_GENERATION" });
    expect(stopped.status).toBe("stopped");
    expect(stopped.activeRequest).toBeNull();
    expect(stopped.streamToken).toBeNull();
    expect(stopped.steps.map((step) => step.status)).toEqual(["done", "cancelled"]);
    expect(stopped.draft.brief).toEqual(draft.brief);
    expect(stopped.messages.every((message) => !message.streaming)).toBe(true);
    expect(stopped.failedStep).toBeNull();
    expect(stopped.error).toBeNull();
    expect(stopped.editBuffer).toBeNull();
    expect(stopped.launchResult).toBeNull();

    expect(
      runReducer(stopped, {
        type: "AGENT_EVENT",
        token: 1,
        event: { type: "text_delta", delta: "late" },
      }),
    ).toBe(stopped);
    expect(runReducer(stopped, { type: "STOP_GENERATION" })).toBe(stopped);
  });

  it("allows retry only for a retryable failed step with a valid token", () => {
    const draft = getCanonicalDraft("pottery-workshop-error");
    let failed = startRun();
    failed = applyEvents(failed, 1, stepFailedEvents(draft));
    expect(failed.status).toBe("step_failed");

    for (const token of [0, -2, 2.5]) {
      expect(runReducer(failed, { type: "RETRY_STEP", token })).toBe(failed);
    }

    const nonRetryable: RunState = {
      ...failed,
      failedStep: {
        stepId: "suggest_audience",
        tool: "suggest_audience",
        attempt: 1,
        error: { ...TIMEOUT_ERROR, retryable: false },
      },
    };
    expect(runReducer(nonRetryable, { type: "RETRY_STEP", token: 2 })).toBe(nonRetryable);

    const noFailedStep: RunState = { ...failed, failedStep: null };
    expect(runReducer(noFailedStep, { type: "RETRY_STEP", token: 2 })).toBe(noFailedStep);

    const retrying = runReducer(failed, { type: "RETRY_STEP", token: 2 });
    expect(retrying).toMatchObject({
      status: "running",
      activeRequest: "retry_step",
      streamToken: 2,
      error: null,
    });
    expect(retrying.failedStep).toEqual(failed.failedStep);
    expect(runReducer(retrying, { type: "RETRY_STEP", token: 3 })).toBe(retrying);

    const oldToken = runReducer(retrying, {
      type: "AGENT_EVENT",
      token: 1,
      event: { type: "text_delta", delta: "stale" },
    });
    expect(oldToken).toBe(retrying);
  });

  it("resets the failed step card on retry and reaches approval without duplicating steps", () => {
    const draft = getCanonicalDraft("pottery-workshop-error");
    let failed = startRun();
    failed = applyEvents(failed, 1, stepFailedEvents(draft));
    let state = runReducer(failed, { type: "RETRY_STEP", token: 2 });

    state = applyEvents(state, 2, [
      { type: "run_started", goal: failed.goal ?? "" },
      { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
    ]);
    expect(state.steps).toEqual([
      {
        stepId: "analyze_brief",
        tool: "analyze_brief",
        status: "done",
        summary: "Brief analyzed.",
      },
      { stepId: "suggest_audience", tool: "suggest_audience", status: "pending" },
    ]);

    state = applyEvents(state, 2, [
      { type: "tool_running", stepId: "suggest_audience", tool: "suggest_audience" },
      {
        type: "tool_succeeded",
        stepId: "suggest_audience",
        tool: "suggest_audience",
        summary: "Audience proposed.",
        result: draft.audience,
      },
      { type: "tool_pending", stepId: "plan_budget", tool: "plan_budget" },
      { type: "tool_running", stepId: "plan_budget", tool: "plan_budget" },
      {
        type: "tool_succeeded",
        stepId: "plan_budget",
        tool: "plan_budget",
        summary: "Budget allocated.",
        result: draft.budget,
      },
      { type: "tool_pending", stepId: "draft_creatives", tool: "draft_creatives" },
      { type: "tool_running", stepId: "draft_creatives", tool: "draft_creatives" },
      {
        type: "tool_succeeded",
        stepId: "draft_creatives",
        tool: "draft_creatives",
        summary: "Creative variants drafted.",
        result: draft.creatives,
      },
      { type: "approval_required", proposal: createProposal(draft) },
    ]);

    expect(state.status).toBe("awaiting_approval");
    expect(state.steps.map((step) => step.stepId)).toEqual([
      "analyze_brief",
      "suggest_audience",
      "plan_budget",
      "draft_creatives",
      "launch_campaign",
    ]);
    expect(state.steps.filter((step) => step.stepId === "suggest_audience")).toHaveLength(1);
    expect(state.failedStep).toBeNull();
    expect(state.error).toBeNull();
    expect(state.proposal?.draft).toEqual(draft);
  });

  it("allows Stop during retry and ignores stale tokens after a fresh start", () => {
    const draft = getCanonicalDraft("pottery-workshop-error");
    const failed = applyEvents(startRun(), 1, stepFailedEvents(draft));
    const retrying = runReducer(failed, { type: "RETRY_STEP", token: 2 });
    const stopped = runReducer(retrying, { type: "STOP_GENERATION" });
    expect(stopped.status).toBe("stopped");
    expect(stopped.streamToken).toBeNull();
    expect(stopped.steps.map((step) => step.status)).toEqual(["done", "error"]);
    expect(stopped.failedStep).toBeNull();

    const reset = runReducer(stopped, { type: "START_OVER" });
    expect(reset.status).toBe("idle");
    expect(reset.goalInput).toBe(stopped.goal);

    const restarted = runReducer(
      runReducer(reset, { type: "SET_GOAL_INPUT", value: SHOE_GOAL }),
      { type: "SUBMIT_GOAL", token: 9 },
    );
    expect(restarted.status).toBe("running");
    expect(restarted.streamToken).toBe(9);

    const stale = runReducer(restarted, {
      type: "AGENT_EVENT",
      token: 2,
      event: { type: "text_delta", delta: "stale" },
    });
    expect(stale).toBe(restarted);

    const fresh = runReducer(restarted, {
      type: "AGENT_EVENT",
      token: 9,
      event: { type: "text_delta", delta: "fresh" },
    });
    expect(fresh.messages[0]?.text).toBe("fresh");
  });

  it("ignores stop, submit, edit, approve and reject guards in wrong states", () => {
    const initial = createInitialRunState();
    expect(
      applyActions(initial, [
        { type: "STOP_GENERATION" },
        { type: "RETRY_STEP", token: 1 },
        { type: "EDIT_PROPOSAL" },
        { type: "UPDATE_EDITOR", update: { target: "audience", changes: { name: "X" } } },
        { type: "RESET_EDITS" },
        { type: "DISCARD_EDITS" },
        { type: "SAVE_EDITS" },
        { type: "APPROVE", token: 1 },
        { type: "REJECT", token: 1 },
        { type: "START_OVER" },
      ]),
    ).toBe(initial);
  });

  it("resets any workspace state to idle while preserving the goal on mode changes", () => {
    const typedIdle = runReducer(createInitialRunState(), {
      type: "SET_GOAL_INPUT",
      value: SHOE_GOAL,
    });
    expect(runReducer(typedIdle, { type: "RESET_WORKSPACE" })).toBe(typedIdle);

    const running = startRun(SHOE_GOAL);
    const draft = getCanonicalDraft("shoe-launch");
    const awaiting = applyEvents(running, 1, [
      ...draftingEvents(draft),
      { type: "approval_required", proposal: createProposal(draft) },
    ]);
    const failed = applyEvents(startRun(), 1, stepFailedEvents(draft));

    for (const state of [running, awaiting, failed]) {
      const reset = runReducer(state, { type: "RESET_WORKSPACE" });
      expect(reset).toEqual(createInitialRunState(state.goal ?? state.goalInput));
      expect(reset.status).toBe("idle");
      expect(reset.goalInput).toBe(state.goal);
      expect(reset.messages).toEqual([]);
      expect(reset.steps).toEqual([]);
      expect(reset.draft).toEqual({});
      expect(reset.proposal).toBeNull();
      expect(reset.streamToken).toBeNull();
      expect(reset.error).toBeNull();
      expect(reset.failedStep).toBeNull();
    }
  });
});
