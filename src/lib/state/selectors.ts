import type { CampaignDraft } from "@/lib/agent/schemas";
import { validateCampaignDraft } from "@/lib/campaign/draft-validation";

import type { RunState } from "./run-machine";

export function isDrafting(state: RunState): boolean {
  return (
    state.status === "running" &&
    (state.activeRequest === "start" || state.activeRequest === "retry_step")
  );
}

export function canStartOver(state: RunState): boolean {
  return (
    state.status !== "idle" &&
    state.status !== "launching" &&
    state.status !== "rejecting"
  );
}

export function canRetryFailedStep(state: RunState): boolean {
  return state.status === "step_failed" && state.failedStep?.error.retryable === true;
}

export function canApprove(state: RunState): boolean {
  return state.status === "awaiting_approval" && state.proposal !== null;
}

export function canEditProposal(state: RunState): boolean {
  return state.status === "awaiting_approval" && state.proposal !== null;
}

export function isEditValid(state: RunState): boolean {
  return (
    state.status === "editing" &&
    state.editBuffer !== null &&
    validateCampaignDraft(state.editBuffer).valid
  );
}

/** Draft currently shown in the workspace: unsaved edits, saved proposal, or partial draft. */
export function selectDisplayDraft(state: RunState): CampaignDraft | null {
  if (state.editBuffer) {
    return state.editBuffer;
  }
  if (state.proposal) {
    return state.proposal.draft;
  }
  if (
    state.draft.brief &&
    state.draft.audience &&
    state.draft.budget &&
    state.draft.creatives
  ) {
    return {
      brief: state.draft.brief,
      audience: state.draft.audience,
      budget: state.draft.budget,
      creatives: state.draft.creatives,
    };
  }
  return null;
}
