import {
  AgentEventSchema,
  CampaignProposalSchema,
  type AdVariant,
  type AgentError,
  type AgentEvent,
  type AgentRequest,
  type AudiencePlan,
  type BudgetLine,
  type CampaignDraft,
  type CampaignProposal,
  type FailedStep,
  type LaunchConfirmation,
  type PartialCampaignDraft,
  type ToolName,
} from "@/lib/agent/schemas";
import {
  cloneCampaignDraft,
  validateCampaignDraft,
} from "@/lib/campaign/draft-validation";

import { createInitialRunState } from "./initial-state";

export type RunStatus =
  | "idle"
  | "running"
  | "step_failed"
  | "awaiting_approval"
  | "editing"
  | "launching"
  | "rejecting"
  | "launched"
  | "rejected"
  | "stopped"
  | "error";

export type ToolStepStatus = "pending" | "running" | "done" | "error" | "cancelled";

export interface ToolStep {
  stepId: string;
  tool: ToolName;
  status: ToolStepStatus;
  summary?: string;
  error?: AgentError;
  attempt?: number;
}

export interface NarrativeMessage {
  id: string;
  role: "agent" | "system";
  text: string;
  streaming: boolean;
}

export interface RunState {
  status: RunStatus;
  goalInput: string;
  goal: string | null;
  activeRequest: AgentRequest["type"] | null;
  /** Internal guard: only events tagged with this token can mutate the run. */
  streamToken: number | null;
  messages: NarrativeMessage[];
  steps: ToolStep[];
  draft: PartialCampaignDraft;
  proposal: CampaignProposal | null;
  editBuffer: CampaignDraft | null;
  edited: boolean;
  failedStep: FailedStep | null;
  error: AgentError | null;
  launchResult: LaunchConfirmation | null;
}

export type AudienceEditChanges = Partial<
  Pick<AudiencePlan, "name" | "summary" | "ageMin" | "ageMax" | "locations" | "interests">
>;

export type EditorUpdate =
  | { target: "audience"; changes: AudienceEditChanges }
  | {
      target: "budget_line";
      lineId: string;
      changes: Partial<Pick<BudgetLine, "channel" | "amountMinor">>;
    }
  | {
      target: "variant";
      variantId: string;
      changes: Partial<Pick<AdVariant, "headline" | "primaryText" | "cta">>;
    };

export type RunAction =
  | { type: "SET_GOAL_INPUT"; value: string }
  | { type: "SUBMIT_GOAL"; token: number }
  | { type: "RUN_EXAMPLE"; goal: string; token: number }
  | { type: "AGENT_EVENT"; token: number; event: AgentEvent }
  | { type: "STOP_GENERATION" }
  | { type: "RETRY_STEP"; token: number }
  | { type: "EDIT_PROPOSAL" }
  | { type: "UPDATE_EDITOR"; update: EditorUpdate }
  | { type: "RESET_EDITS" }
  | { type: "DISCARD_EDITS" }
  | { type: "SAVE_EDITS" }
  | { type: "APPROVE"; token: number }
  | { type: "REJECT"; token: number }
  | { type: "START_OVER" }
  | { type: "RESET_WORKSPACE" };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}

function isValidToken(token: number): boolean {
  return Number.isSafeInteger(token) && token > 0;
}

function finishStreamingMessages(messages: NarrativeMessage[]): NarrativeMessage[] {
  return messages.map((message) =>
    message.streaming ? { ...message, streaming: false } : message,
  );
}

function appendTextDelta(messages: NarrativeMessage[], delta: string): NarrativeMessage[] {
  const last = messages[messages.length - 1];
  if (last && last.role === "agent" && last.streaming) {
    return [...messages.slice(0, -1), { ...last, text: last.text + delta }];
  }
  return [
    ...messages,
    {
      id: `msg-${messages.length + 1}`,
      role: "agent",
      text: delta,
      streaming: true,
    },
  ];
}

interface StepPatch {
  status: ToolStepStatus;
  summary?: string | undefined;
  error?: AgentError | undefined;
  attempt?: number | undefined;
}

function updateStep(
  steps: ToolStep[],
  stepId: string,
  tool: ToolName,
  patch: StepPatch,
): ToolStep[] {
  const index = steps.findIndex((step) => step.stepId === stepId);
  if (index < 0) {
    return [...steps, { stepId, tool, ...patch }];
  }
  const existing = steps[index];
  if (!existing) {
    return steps;
  }
  const next: ToolStep = { ...existing, ...patch, stepId, tool };
  if (patch.error === undefined && "error" in patch) {
    delete next.error;
  }
  if (patch.summary === undefined && "summary" in patch) {
    delete next.summary;
  }
  if (patch.attempt === undefined && "attempt" in patch) {
    delete next.attempt;
  }
  const copy = [...steps];
  copy[index] = next;
  return copy;
}

function resetPendingStep(steps: ToolStep[], stepId: string, tool: ToolName): ToolStep[] {
  const resetStep: ToolStep = { stepId, tool, status: "pending" };
  const index = steps.findIndex((step) => step.stepId === stepId);
  if (index < 0) {
    return [...steps, resetStep];
  }
  const copy = [...steps];
  copy[index] = resetStep;
  return copy;
}

function upsertApprovalLaunchStep(steps: ToolStep[]): ToolStep[] {
  const launchPending: ToolStep = {
    stepId: "launch_campaign",
    tool: "launch_campaign",
    status: "pending",
    summary: "Waiting for approval",
  };
  const index = steps.findIndex((step) => step.stepId === "launch_campaign");
  if (index < 0) {
    return [...steps, launchPending];
  }
  const copy = [...steps];
  copy[index] = launchPending;
  return copy;
}

function cancelPendingAndRunningSteps(steps: ToolStep[]): ToolStep[] {
  return steps.map((step) =>
    step.status === "pending" || step.status === "running"
      ? { ...step, status: "cancelled" }
      : step,
  );
}

function settleRejectedLaunchStep(steps: ToolStep[]): ToolStep[] {
  const index = steps.findIndex((step) => step.stepId === "launch_campaign");
  if (index < 0) {
    return steps;
  }
  const copy = [...steps];
  copy[index] = {
    stepId: "launch_campaign",
    tool: "launch_campaign",
    status: "cancelled",
    summary: "Not launched",
  };
  return copy;
}

function markFailedStep(
  steps: ToolStep[],
  failedStep: FailedStep,
): ToolStep[] {
  return updateStep(steps, failedStep.stepId, failedStep.tool, {
    status: "error",
    error: failedStep.error,
    attempt: failedStep.attempt,
    summary: undefined,
  });
}

function startFreshRun(goal: string, token: number): RunState {
  return {
    ...createInitialRunState(goal),
    status: "running",
    goal,
    activeRequest: "start",
    streamToken: token,
  };
}

function applyEditorUpdate(buffer: CampaignDraft, update: EditorUpdate): CampaignDraft | null {
  switch (update.target) {
    case "audience": {
      const audience: AudiencePlan = { ...buffer.audience };
      const changes = update.changes;
      if (changes.name !== undefined) audience.name = changes.name;
      if (changes.summary !== undefined) audience.summary = changes.summary;
      if (changes.ageMin !== undefined) audience.ageMin = changes.ageMin;
      if (changes.ageMax !== undefined) audience.ageMax = changes.ageMax;
      if (changes.locations !== undefined) audience.locations = [...changes.locations];
      if (changes.interests !== undefined) audience.interests = [...changes.interests];
      return { ...buffer, audience };
    }
    case "budget_line": {
      const index = buffer.budget.lines.findIndex((line) => line.id === update.lineId);
      if (index < 0) {
        return null;
      }
      const existing = buffer.budget.lines[index];
      if (!existing) {
        return null;
      }
      const nextLine: BudgetLine = { ...existing };
      if (update.changes.channel !== undefined) nextLine.channel = update.changes.channel;
      if (update.changes.amountMinor !== undefined) {
        nextLine.amountMinor = update.changes.amountMinor;
      }
      const lines = [...buffer.budget.lines];
      lines[index] = nextLine;
      return { ...buffer, budget: { ...buffer.budget, lines } };
    }
    case "variant": {
      const index = buffer.creatives.variants.findIndex(
        (variant) => variant.id === update.variantId,
      );
      if (index < 0) {
        return null;
      }
      const existing = buffer.creatives.variants[index];
      if (!existing) {
        return null;
      }
      const nextVariant: AdVariant = { ...existing };
      if (update.changes.headline !== undefined) nextVariant.headline = update.changes.headline;
      if (update.changes.primaryText !== undefined) {
        nextVariant.primaryText = update.changes.primaryText;
      }
      if (update.changes.cta !== undefined) nextVariant.cta = update.changes.cta;
      const variants = [...buffer.creatives.variants];
      variants[index] = nextVariant;
      return { ...buffer, creatives: { variants } };
    }
    default:
      return assertNever(update);
  }
}

function withDraftResult(
  draft: PartialCampaignDraft,
  event: Extract<AgentEvent, { type: "tool_succeeded" }>,
): PartialCampaignDraft {
  switch (event.tool) {
    case "analyze_brief":
      return { ...draft, brief: event.result };
    case "suggest_audience":
      return { ...draft, audience: event.result };
    case "plan_budget":
      return { ...draft, budget: event.result };
    case "draft_creatives":
      return { ...draft, creatives: event.result };
    case "launch_campaign":
      return draft;
  }
}

function reduceDraftingEvent(state: RunState, event: AgentEvent): RunState {
  if (state.status !== "running") {
    return state;
  }

  switch (event.type) {
    case "run_started":
      return state;
    case "text_delta":
      return { ...state, messages: appendTextDelta(state.messages, event.delta) };
    case "tool_pending": {
      if (event.tool === "launch_campaign") {
        return state;
      }
      return { ...state, steps: resetPendingStep(state.steps, event.stepId, event.tool) };
    }
    case "tool_running": {
      if (event.tool === "launch_campaign") {
        return state;
      }
      return {
        ...state,
        steps: updateStep(state.steps, event.stepId, event.tool, {
          status: "running",
          error: undefined,
          summary: undefined,
        }),
      };
    }
    case "tool_succeeded": {
      if (event.tool === "launch_campaign") {
        return state;
      }
      return {
        ...state,
        steps: updateStep(state.steps, event.stepId, event.tool, {
          status: "done",
          summary: event.summary,
          error: undefined,
        }),
        draft: withDraftResult(state.draft, event),
        error: null,
      };
    }
    case "tool_failed": {
      if (event.tool === "launch_campaign") {
        return state;
      }
      return {
        ...state,
        steps: updateStep(state.steps, event.stepId, event.tool, {
          status: "error",
          error: event.error,
          attempt: event.attempt,
          summary: undefined,
        }),
        error: event.error,
      };
    }
    case "approval_required": {
      const draftValidation = validateCampaignDraft(state.draft);
      const proposalValidation = CampaignProposalSchema.safeParse(event.proposal);
      if (!draftValidation.valid || !proposalValidation.success) {
        return state;
      }
      return {
        ...state,
        status: "awaiting_approval",
        steps: upsertApprovalLaunchStep(state.steps),
        proposal: proposalValidation.data,
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        editBuffer: null,
        failedStep: null,
        error: null,
      };
    }
    case "run_completed":
      return state;
    case "run_failed": {
      if (event.failedStep !== null) {
        return {
          ...state,
          status: "step_failed",
          steps: markFailedStep(state.steps, event.failedStep),
          activeRequest: null,
          streamToken: null,
          messages: finishStreamingMessages(state.messages),
          failedStep: event.failedStep,
          error: event.error,
          editBuffer: null,
        };
      }
      return {
        ...state,
        status: "error",
        steps: cancelPendingAndRunningSteps(state.steps),
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        failedStep: null,
        error: event.error,
        editBuffer: null,
        launchResult: null,
      };
    }
    default:
      return assertNever(event);
  }
}

function reduceApproveEvent(state: RunState, event: AgentEvent): RunState {
  if (state.status !== "launching") {
    return state;
  }

  switch (event.type) {
    case "run_started":
      return state;
    case "text_delta":
      return { ...state, messages: appendTextDelta(state.messages, event.delta) };
    case "tool_running": {
      if (event.tool !== "launch_campaign" || event.stepId !== "launch_campaign") {
        return state;
      }
      return {
        ...state,
        steps: updateStep(state.steps, event.stepId, event.tool, {
          status: "running",
          summary: undefined,
          error: undefined,
        }),
      };
    }
    case "tool_succeeded": {
      if (event.tool !== "launch_campaign" || event.stepId !== "launch_campaign") {
        return state;
      }
      return {
        ...state,
        steps: updateStep(state.steps, event.stepId, event.tool, {
          status: "done",
          summary: event.summary,
          error: undefined,
        }),
        launchResult: event.result,
        error: null,
      };
    }
    case "run_completed": {
      if (event.outcome !== "launched" || state.launchResult === null) {
        return state;
      }
      return {
        ...state,
        status: "launched",
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        error: null,
        failedStep: null,
      };
    }
    case "run_failed": {
      const cancelled = cancelPendingAndRunningSteps(state.steps);
      const steps = event.failedStep
        ? markFailedStep(cancelled, event.failedStep)
        : cancelled;
      return {
        ...state,
        status: "error",
        steps,
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        error: event.error,
        failedStep: event.failedStep,
        launchResult: null,
        editBuffer: null,
      };
    }
    case "tool_pending":
    case "tool_failed":
    case "approval_required":
      return state;
    default:
      return assertNever(event);
  }
}

function reduceRejectEvent(state: RunState, event: AgentEvent): RunState {
  if (state.status !== "rejecting") {
    return state;
  }

  switch (event.type) {
    case "run_started":
      return state;
    case "text_delta":
      return { ...state, messages: appendTextDelta(state.messages, event.delta) };
    case "run_completed": {
      if (event.outcome !== "rejected") {
        return state;
      }
      return {
        ...state,
        status: "rejected",
        steps: settleRejectedLaunchStep(state.steps),
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        failedStep: null,
        error: null,
        launchResult: null,
        editBuffer: null,
      };
    }
    case "run_failed": {
      let steps = cancelPendingAndRunningSteps(state.steps);
      if (event.failedStep) {
        steps = markFailedStep(steps, event.failedStep);
      }
      steps = steps.map((step) =>
        step.stepId === "launch_campaign" && step.status === "cancelled"
          ? { ...step, summary: "Not launched" }
          : step,
      );
      return {
        ...state,
        status: "error",
        steps,
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        failedStep: event.failedStep,
        error: event.error,
        launchResult: null,
        editBuffer: null,
      };
    }
    case "tool_pending":
    case "tool_running":
    case "tool_succeeded":
    case "tool_failed":
    case "approval_required":
      return state;
    default:
      return assertNever(event);
  }
}

export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case "SET_GOAL_INPUT": {
      if (state.status !== "idle" || action.value.length > 500) {
        return state;
      }
      if (action.value === state.goalInput) {
        return state;
      }
      return { ...state, goalInput: action.value };
    }
    case "SUBMIT_GOAL": {
      if (state.status !== "idle" || !isValidToken(action.token)) {
        return state;
      }
      const goal = state.goalInput.trim();
      if (goal.length < 1 || goal.length > 500) {
        return state;
      }
      return startFreshRun(goal, action.token);
    }
    case "RUN_EXAMPLE": {
      if (state.status !== "idle" || !isValidToken(action.token)) {
        return state;
      }
      const goal = action.goal.trim();
      if (goal.length < 1 || goal.length > 500) {
        return state;
      }
      return startFreshRun(goal, action.token);
    }
    case "AGENT_EVENT": {
      if (state.streamToken === null || action.token !== state.streamToken) {
        return state;
      }
      const activeRequest = state.activeRequest;
      if (activeRequest === null) {
        return state;
      }
      const parsed = AgentEventSchema.safeParse(action.event);
      if (!parsed.success) {
        return state;
      }
      switch (activeRequest) {
        case "start":
        case "retry_step":
          return reduceDraftingEvent(state, parsed.data);
        case "approve":
          return reduceApproveEvent(state, parsed.data);
        case "reject":
          return reduceRejectEvent(state, parsed.data);
        default:
          return assertNever(activeRequest);
      }
    }
    case "STOP_GENERATION": {
      if (
        state.status !== "running" ||
        (state.activeRequest !== "start" && state.activeRequest !== "retry_step")
      ) {
        return state;
      }
      return {
        ...state,
        status: "stopped",
        steps: cancelPendingAndRunningSteps(state.steps),
        activeRequest: null,
        streamToken: null,
        messages: finishStreamingMessages(state.messages),
        failedStep: null,
        error: null,
        editBuffer: null,
        launchResult: null,
      };
    }
    case "RETRY_STEP": {
      if (
        state.status !== "step_failed" ||
        state.failedStep === null ||
        !state.failedStep.error.retryable ||
        !isValidToken(action.token)
      ) {
        return state;
      }
      return {
        ...state,
        status: "running",
        activeRequest: "retry_step",
        streamToken: action.token,
        error: null,
      };
    }
    case "EDIT_PROPOSAL": {
      if (state.status !== "awaiting_approval" || state.proposal === null) {
        return state;
      }
      return {
        ...state,
        status: "editing",
        editBuffer: cloneCampaignDraft(state.proposal.draft),
        activeRequest: null,
        streamToken: null,
        failedStep: null,
        error: null,
      };
    }
    case "UPDATE_EDITOR": {
      if (state.status !== "editing" || state.editBuffer === null) {
        return state;
      }
      const nextBuffer = applyEditorUpdate(state.editBuffer, action.update);
      if (nextBuffer === null) {
        return state;
      }
      return { ...state, editBuffer: nextBuffer };
    }
    case "RESET_EDITS": {
      if (
        state.status !== "editing" ||
        state.editBuffer === null ||
        state.proposal === null
      ) {
        return state;
      }
      return { ...state, editBuffer: cloneCampaignDraft(state.proposal.draft) };
    }
    case "DISCARD_EDITS": {
      if (
        state.status !== "editing" ||
        state.editBuffer === null ||
        state.proposal === null
      ) {
        return state;
      }
      return {
        ...state,
        status: "awaiting_approval",
        editBuffer: null,
        error: null,
      };
    }
    case "SAVE_EDITS": {
      if (
        state.status !== "editing" ||
        state.editBuffer === null ||
        state.proposal === null
      ) {
        return state;
      }
      const validation = validateCampaignDraft(state.editBuffer);
      if (!validation.valid) {
        return state;
      }
      const nextProposal = CampaignProposalSchema.safeParse({
        ...state.proposal,
        revision: state.proposal.revision + 1,
        draft: validation.draft,
      });
      if (!nextProposal.success) {
        return state;
      }
      return {
        ...state,
        status: "awaiting_approval",
        proposal: nextProposal.data,
        editBuffer: null,
        edited: true,
        error: null,
      };
    }
    case "APPROVE": {
      if (
        state.status !== "awaiting_approval" ||
        state.proposal === null ||
        !isValidToken(action.token)
      ) {
        return state;
      }
      const parsedProposal = CampaignProposalSchema.safeParse(state.proposal);
      if (!parsedProposal.success) {
        return state;
      }
      return {
        ...state,
        status: "launching",
        steps: upsertApprovalLaunchStep(state.steps),
        proposal: parsedProposal.data,
        activeRequest: "approve",
        streamToken: action.token,
        messages: finishStreamingMessages(state.messages),
        editBuffer: null,
        failedStep: null,
        error: null,
      };
    }
    case "REJECT": {
      if (
        (state.status !== "awaiting_approval" && state.status !== "editing") ||
        state.proposal === null ||
        !isValidToken(action.token)
      ) {
        return state;
      }
      return {
        ...state,
        status: "rejecting",
        activeRequest: "reject",
        streamToken: action.token,
        messages: finishStreamingMessages(state.messages),
        editBuffer: null,
        failedStep: null,
        error: null,
      };
    }
    case "START_OVER": {
      if (
        state.status === "idle" ||
        state.status === "launching" ||
        state.status === "rejecting"
      ) {
        return state;
      }
      return createInitialRunState(state.goal ?? state.goalInput);
    }
    case "RESET_WORKSPACE": {
      if (state.status === "idle") {
        return state;
      }
      return createInitialRunState(state.goal ?? state.goalInput);
    }
    default:
      return assertNever(action);
  }
}
