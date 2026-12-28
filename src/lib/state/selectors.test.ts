import { describe, expect, it } from "vitest";

import { createAgentError, getCanonicalDraft } from "@/lib/agent";
import { createInitialRunState } from "@/lib/state/initial-state";
import { runReducer } from "@/lib/state/run-machine";
import {
  canApprove,
  canEditProposal,
  canRetryFailedStep,
  canStartOver,
  isDrafting,
  isEditValid,
  selectDisplayDraft,
} from "@/lib/state/selectors";
import {
  TIMEOUT_ERROR,
  applyEvents,
  awaitingApprovalState,
  startRun,
  stepFailedState,
} from "@/test/state-factories";

describe("state selectors", () => {
  it("reports drafting activity only for start and retry streams", () => {
    const initial = createInitialRunState();
    expect(isDrafting(initial)).toBe(false);

    const running = startRun();
    expect(isDrafting(running)).toBe(true);

    const failed = stepFailedState(getCanonicalDraft("pottery-workshop-error"));
    expect(isDrafting(failed)).toBe(false);
    const retrying = runReducer(failed, { type: "RETRY_STEP", token: 2 });
    expect(isDrafting(retrying)).toBe(true);

    const stopped = runReducer(retrying, { type: "STOP_GENERATION" });
    expect(isDrafting(stopped)).toBe(false);

    const awaiting = awaitingApprovalState();
    const launching = runReducer(awaiting, { type: "APPROVE", token: 9 });
    expect(isDrafting(launching)).toBe(false);
  });

  it("checks retry availability from failed step state", () => {
    const failed = stepFailedState(getCanonicalDraft("pottery-workshop-error"));
    expect(canRetryFailedStep(failed)).toBe(true);

    const retrying = runReducer(failed, { type: "RETRY_STEP", token: 2 });
    expect(canRetryFailedStep(retrying)).toBe(false);

    const nonRetryable = {
      ...failed,
      failedStep: {
        stepId: "suggest_audience",
        tool: "suggest_audience" as const,
        attempt: 1,
        error: { ...TIMEOUT_ERROR, retryable: false },
      },
    };
    expect(canRetryFailedStep(nonRetryable)).toBe(false);

    const fatal = applyEvents(startRun(), 1, [
      { type: "run_failed", error: createAgentError("UNKNOWN"), failedStep: null },
    ]);
    expect(canRetryFailedStep(fatal)).toBe(false);
  });

  it("checks approval and editing availability only when awaiting approval", () => {
    const initial = createInitialRunState();
    expect(canApprove(initial)).toBe(false);
    expect(canEditProposal(initial)).toBe(false);

    const awaiting = awaitingApprovalState();
    expect(canApprove(awaiting)).toBe(true);
    expect(canEditProposal(awaiting)).toBe(true);

    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    expect(canApprove(editing)).toBe(false);
    expect(canEditProposal(editing)).toBe(false);
    expect(isEditValid(editing)).toBe(true);

    const invalidEditing = runReducer(editing, {
      type: "UPDATE_EDITOR",
      update: { target: "audience", changes: { name: "x" } },
    });
    expect(isEditValid(invalidEditing)).toBe(false);

    const launching = runReducer(awaiting, { type: "APPROVE", token: 2 });
    expect(canApprove(launching)).toBe(false);
    expect(canEditProposal(launching)).toBe(false);
    expect(isEditValid(launching)).toBe(false);
  });

  it("derives start-over availability and display draft", () => {
    const initial = createInitialRunState();
    expect(canStartOver(initial)).toBe(false);
    expect(selectDisplayDraft(initial)).toBeNull();

    const awaiting = awaitingApprovalState();
    expect(canStartOver(awaiting)).toBe(true);
    expect(selectDisplayDraft(awaiting)).toEqual(awaiting.proposal?.draft);

    const editing = runReducer(awaiting, { type: "EDIT_PROPOSAL" });
    expect(selectDisplayDraft(editing)).toBe(editing.editBuffer);

    const launching = runReducer(awaiting, { type: "APPROVE", token: 3 });
    expect(canStartOver(launching)).toBe(false);
    expect(selectDisplayDraft(launching)).toEqual(launching.proposal?.draft);
  });
});
