import {
  EXAMPLE_PROMPTS,
  createProposal,
  getCanonicalDraft,
  type AgentError,
  type AgentEvent,
  type CampaignDraft,
  type ToolName,
  type ToolSucceededEvent,
} from "@/lib/agent";
import { createInitialRunState } from "@/lib/state/initial-state";
import { runReducer, type RunAction, type RunState } from "@/lib/state/run-machine";

export const SHOE_GOAL = EXAMPLE_PROMPTS[0].prompt;
export const COFFEE_GOAL = EXAMPLE_PROMPTS[1].prompt;
export const POTTERY_GOAL = EXAMPLE_PROMPTS[2].prompt;

export const TIMEOUT_ERROR: AgentError = {
  code: "TOOL_TIMEOUT",
  message: "The audience insights service timed out. Retry this step to continue.",
  retryable: true,
};

export function applyActions(state: RunState, actions: readonly RunAction[]): RunState {
  return actions.reduce((current, action) => runReducer(current, action), state);
}

export function applyEvents(
  state: RunState,
  token: number,
  events: readonly AgentEvent[],
): RunState {
  return applyActions(
    state,
    events.map((event) => ({ type: "AGENT_EVENT" as const, token, event })),
  );
}

export function startRun(goal: string = SHOE_GOAL, token = 1): RunState {
  const initial = createInitialRunState();
  const withInput = runReducer(initial, { type: "SET_GOAL_INPUT", value: goal });
  return runReducer(withInput, { type: "SUBMIT_GOAL", token });
}

export function succeededEvent(
  tool: Exclude<ToolName, "launch_campaign">,
  draft: CampaignDraft,
): ToolSucceededEvent {
  switch (tool) {
    case "analyze_brief":
      return {
        type: "tool_succeeded",
        stepId: tool,
        tool,
        summary: "Brief analyzed.",
        result: draft.brief,
      };
    case "suggest_audience":
      return {
        type: "tool_succeeded",
        stepId: tool,
        tool,
        summary: "Audience proposed.",
        result: draft.audience,
      };
    case "plan_budget":
      return {
        type: "tool_succeeded",
        stepId: tool,
        tool,
        summary: "Budget allocated.",
        result: draft.budget,
      };
    case "draft_creatives":
      return {
        type: "tool_succeeded",
        stepId: tool,
        tool,
        summary: "Creative variants drafted.",
        result: draft.creatives,
      };
  }
}

export function draftingEvents(draft: CampaignDraft): AgentEvent[] {
  const tools = [
    "analyze_brief",
    "suggest_audience",
    "plan_budget",
    "draft_creatives",
  ] as const;
  const events: AgentEvent[] = [
    { type: "text_delta", delta: "Planning your campaign. " },
  ];
  for (const tool of tools) {
    events.push({ type: "tool_pending", stepId: tool, tool });
    events.push({ type: "tool_running", stepId: tool, tool });
    events.push(succeededEvent(tool, draft));
  }
  events.push({ type: "text_delta", delta: "Ready for your review." });
  events.push({
    type: "approval_required",
    proposal: createProposal(draft),
  });
  return events;
}

export function stepFailedEvents(draft: CampaignDraft): AgentEvent[] {
  return [
    { type: "tool_pending", stepId: "analyze_brief", tool: "analyze_brief" },
    { type: "tool_running", stepId: "analyze_brief", tool: "analyze_brief" },
    succeededEvent("analyze_brief", draft),
    { type: "tool_pending", stepId: "suggest_audience", tool: "suggest_audience" },
    { type: "tool_running", stepId: "suggest_audience", tool: "suggest_audience" },
    {
      type: "tool_failed",
      stepId: "suggest_audience",
      tool: "suggest_audience",
      attempt: 1,
      error: TIMEOUT_ERROR,
    },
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
  ];
}

export function awaitingApprovalState(
  scenario: "shoe-launch" | "coffee-subscription" | "pottery-workshop-error" = "shoe-launch",
  token = 1,
): RunState {
  const draft =
    scenario === "coffee-subscription"
      ? getCanonicalDraft("coffee-subscription")
      : scenario === "pottery-workshop-error"
        ? getCanonicalDraft("pottery-workshop-error")
        : getCanonicalDraft("shoe-launch");
  const state = startRun(
    scenario === "coffee-subscription"
      ? COFFEE_GOAL
      : scenario === "pottery-workshop-error"
        ? POTTERY_GOAL
        : SHOE_GOAL,
    token,
  );
  return applyEvents(state, token, draftingEvents(draft));
}

export function stepFailedState(draft: CampaignDraft, token = 1): RunState {
  const state = startRun(POTTERY_GOAL, token);
  return applyEvents(state, token, stepFailedEvents(draft));
}

export function makeApprovalEvent(draft: CampaignDraft): AgentEvent {
  return { type: "approval_required", proposal: createProposal(draft) };
}
