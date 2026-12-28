import { formatMoney } from "@/lib/campaign/budget";

import {
  abortableSleep,
  createAgentError,
  throwIfAborted,
} from "./errors";
import { createProposal, getDraftForScenario, matchMockScenario } from "./mock-fixtures";
import {
  AudiencePlanSchema,
  BriefAnalysisSchema,
  BudgetPlanSchema,
  CampaignDraftSchema,
  CampaignProposalSchema,
  CreativeSetSchema,
  LaunchConfirmationSchema,
  PartialCampaignDraftSchema,
  type AgentError,
  type AgentEvent,
  type AgentRequest,
  type CampaignDraft,
  type PartialCampaignDraft,
  type ToolName,
  type ToolSucceededEvent,
} from "./schemas";
import type {
  AgentClient,
  AgentStreamOptions,
  MockAgentOptions,
  SleepFn,
} from "./types";

export const DRAFTING_PIPELINE = [
  "analyze_brief",
  "suggest_audience",
  "plan_budget",
  "draft_creatives",
] as const;

export type DraftingTool = (typeof DRAFTING_PIPELINE)[number];

/** Deterministic pacing for the default MockAgent experience. */
export const MOCK_TIMING = {
  textChunkMs: 35,
  pendingMs: 250,
  stepMs: 900,
  launchMs: 900,
} as const;

export const TEACHING_ERROR: AgentError = {
  code: "TOOL_TIMEOUT",
  message: "The audience insights service timed out. Retry this step to continue.",
  retryable: true,
};

const LAUNCH_STEP_ID = "launch_campaign";

function toRunGoal(rawGoal: string): string {
  const goal = rawGoal.trim();
  if (goal.length < 1) {
    return "Campaign goal";
  }
  return goal.slice(0, 500);
}

/**
 * Split narrative into deterministic 2–4 word chunks, preserving exact text
 * when deltas are concatenated.
 */
export function chunkNarrative(text: string): string[] {
  const tokens = text.match(/\S+\s*/g) ?? [];
  if (tokens.length === 0) {
    return [];
  }
  if (tokens.length === 1) {
    return [text];
  }

  const pattern = [3, 2, 4] as const;
  const chunks: string[] = [];
  let index = 0;
  let patternIndex = 0;

  while (index < tokens.length) {
    const remaining = tokens.length - index;
    if (remaining <= 4) {
      if (remaining === 1) {
        chunks[chunks.length - 1] = `${chunks[chunks.length - 1] ?? ""}${tokens[index] ?? ""}`;
      } else {
        chunks.push(tokens.slice(index).join(""));
      }
      break;
    }

    let size: number = pattern[patternIndex % pattern.length] ?? 3;
    if (remaining - size === 1) {
      size = size === 2 ? 3 : size - 1;
    }
    chunks.push(tokens.slice(index, index + size).join(""));
    index += size;
    patternIndex += 1;
  }

  return chunks;
}

type DraftingToolSucceededEvent = Extract<ToolSucceededEvent, { tool: DraftingTool }>;

type DraftingValidationResult =
  | { ok: true; event: DraftingToolSucceededEvent }
  | { ok: false; error: AgentError };

function invalidOutputError(tool: DraftingTool): AgentError {
  return createAgentError("MODEL_OUTPUT_INVALID", {
    message: `The agent produced an invalid result for ${tool}. Start over to try again.`,
    retryable: false,
  });
}

function validateDraftingResult(
  tool: DraftingTool,
  draft: CampaignDraft,
): DraftingValidationResult {
  switch (tool) {
    case "analyze_brief": {
      const parsed = BriefAnalysisSchema.safeParse(draft.brief);
      if (!parsed.success) {
        return { ok: false, error: invalidOutputError(tool) };
      }
      return {
        ok: true,
        event: {
          type: "tool_succeeded",
          stepId: tool,
          tool,
          summary: `Brief analyzed for ${parsed.data.market} over ${parsed.data.durationDays} days.`,
          result: parsed.data,
        },
      };
    }
    case "suggest_audience": {
      const parsed = AudiencePlanSchema.safeParse(draft.audience);
      if (!parsed.success) {
        return { ok: false, error: invalidOutputError(tool) };
      }
      return {
        ok: true,
        event: {
          type: "tool_succeeded",
          stepId: tool,
          tool,
          summary: `Audience proposed: ${parsed.data.name}.`,
          result: parsed.data,
        },
      };
    }
    case "plan_budget": {
      const parsed = BudgetPlanSchema.safeParse(draft.budget);
      if (!parsed.success) {
        return { ok: false, error: invalidOutputError(tool) };
      }
      return {
        ok: true,
        event: {
          type: "tool_succeeded",
          stepId: tool,
          tool,
          summary: `Budget split across ${parsed.data.lines.length} channels.`,
          result: parsed.data,
        },
      };
    }
    case "draft_creatives": {
      const parsed = CreativeSetSchema.safeParse(draft.creatives);
      if (!parsed.success) {
        return { ok: false, error: invalidOutputError(tool) };
      }
      return {
        ok: true,
        event: {
          type: "tool_succeeded",
          stepId: tool,
          tool,
          summary: "Three ad variants drafted.",
          result: parsed.data,
        },
      };
    }
  }
}

function narrativeAfterTool(event: DraftingToolSucceededEvent): string {
  switch (event.tool) {
    case "analyze_brief": {
      const brief = event.result;
      return `Brief confirmed: ${brief.product} in ${brief.market} with a ${formatMoney(brief.budget.amountMinor, brief.budget.currency)} budget over ${brief.durationDays} days. I'll keep the plan focused and easy to review. Next I'll define the audience.\n\n`;
    }
    case "suggest_audience": {
      const audience = event.result;
      return `Audience plan ready around ${audience.name}, with ${audience.segments.length} segments and clear targeting priorities. Next I'll split the budget across channels.\n\n`;
    }
    case "plan_budget": {
      const budget = event.result;
      return `Budget allocated across ${budget.lines.length} channels, totaling ${formatMoney(budget.totalMinor, budget.currency)}, with a clear share for each channel. Now I'll draft three ad directions.\n\n`;
    }
    case "draft_creatives":
      return "Three distinct ad directions are ready with different angles. Review the audience, budget, and copy — then approve, edit, or reject. Nothing launches until you approve.";
  }
}

function recordDraftResult(working: PartialCampaignDraft, event: DraftingToolSucceededEvent): void {
  switch (event.tool) {
    case "analyze_brief":
      working.brief = event.result;
      return;
    case "suggest_audience":
      working.audience = event.result;
      return;
    case "plan_budget":
      working.budget = event.result;
      return;
    case "draft_creatives":
      working.creatives = event.result;
      return;
  }
}

interface PipelineOptions {
  fullDraft: CampaignDraft;
  working: PartialCampaignDraft;
  startIndex: number;
  attemptForFirstTool: number;
  failAudienceOnce: boolean;
  signal?: AbortSignal;
}

interface PipelineResult {
  completed: boolean;
  working: PartialCampaignDraft;
}

export class MockAgent implements AgentClient {
  readonly kind = "mock" as const;
  private readonly sleep: SleepFn;

  constructor(options: MockAgentOptions = {}) {
    this.sleep = options.sleep ?? abortableSleep;
  }

  async *stream(
    request: AgentRequest,
    options: AgentStreamOptions = {},
  ): AsyncIterable<AgentEvent> {
    const signal = options.signal;
    throwIfAborted(signal);

    switch (request.type) {
      case "start":
        yield* this.runStart(request.goal, signal);
        return;
      case "retry_step":
        yield* this.runRetry(request, signal);
        return;
      case "approve":
        yield* this.runApprove(request, signal);
        return;
      case "reject":
        yield* this.runReject(request, signal);
        return;
      default: {
        const unreachable: never = request;
        throw new Error(`Unsupported request: ${String(unreachable)}`);
      }
    }
  }

  private async wait(ms: number, signal?: AbortSignal): Promise<void> {
    throwIfAborted(signal);
    await this.sleep(ms, signal);
    throwIfAborted(signal);
  }

  private async *narrate(text: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
    for (const delta of chunkNarrative(text)) {
      throwIfAborted(signal);
      yield { type: "text_delta", delta };
      await this.wait(MOCK_TIMING.textChunkMs, signal);
    }
  }

  private async *runPipeline(options: PipelineOptions): AsyncGenerator<AgentEvent, PipelineResult> {
    const { working, signal } = options;

    for (let index = options.startIndex; index < DRAFTING_PIPELINE.length; index += 1) {
      const tool = DRAFTING_PIPELINE[index];
      if (!tool) {
        continue;
      }
      const stepId = tool;
      const attempt = index === options.startIndex ? options.attemptForFirstTool : 1;

      throwIfAborted(signal);
      yield { type: "tool_pending", stepId, tool };
      await this.wait(MOCK_TIMING.pendingMs, signal);
      yield { type: "tool_running", stepId, tool };
      await this.wait(MOCK_TIMING.stepMs, signal);

      if (options.failAudienceOnce && tool === "suggest_audience") {
        const error: AgentError = { ...TEACHING_ERROR };
        yield { type: "tool_failed", stepId, tool, error, attempt: 1 };
        yield {
          type: "run_failed",
          error,
          failedStep: { stepId, tool, attempt: 1, error },
        };
        return { completed: false, working };
      }

      const validated = validateDraftingResult(tool, options.fullDraft);
      if (!validated.ok) {
        yield { type: "tool_failed", stepId, tool, error: validated.error, attempt };
        yield {
          type: "run_failed",
          error: validated.error,
          failedStep: { stepId, tool, attempt, error: validated.error },
        };
        return { completed: false, working };
      }

      recordDraftResult(working, validated.event);
      yield validated.event;
      yield* this.narrate(narrativeAfterTool(validated.event), signal);
    }

    return { completed: true, working };
  }

  private async *emitApprovalIfComplete(working: PartialCampaignDraft): AsyncGenerator<AgentEvent> {
    const parsedDraft = CampaignDraftSchema.safeParse(working);
    if (!parsedDraft.success) {
      yield {
        type: "run_failed",
        error: createAgentError("MODEL_OUTPUT_INVALID", {
          message: "The campaign draft is incomplete or invalid. Start over to try again.",
          retryable: false,
        }),
        failedStep: null,
      };
      return;
    }

    const parsedProposal = CampaignProposalSchema.safeParse(createProposal(parsedDraft.data));
    if (!parsedProposal.success) {
      yield {
        type: "run_failed",
        error: createAgentError("MODEL_OUTPUT_INVALID"),
        failedStep: null,
      };
      return;
    }

    yield { type: "approval_required", proposal: parsedProposal.data };
  }

  private async *runStart(rawGoal: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
    const goal = toRunGoal(rawGoal);
    yield { type: "run_started", goal };

    const scenario = matchMockScenario(goal);
    const fullDraft = getDraftForScenario(scenario, goal);
    const working: PartialCampaignDraft = {};

    yield* this.narrate(
      "I'll turn your goal into a focused campaign plan. First, I'll read the brief and confirm the budget, market, and timing. I'll keep every step visible so you can check the work.\n\n",
      signal,
    );

    const result = yield* this.runPipeline({
      fullDraft,
      working,
      startIndex: 0,
      attemptForFirstTool: 1,
      failAudienceOnce: scenario === "pottery-workshop-error",
      signal,
    });
    if (!result.completed) {
      return;
    }

    yield* this.emitApprovalIfComplete(result.working);
  }

  private async *runRetry(
    request: Extract<AgentRequest, { type: "retry_step" }>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    const goal = toRunGoal(request.goal);
    yield { type: "run_started", goal };

    const startIndex = DRAFTING_PIPELINE.findIndex((tool) => tool === request.failedStep.tool);
    if (startIndex < 0) {
      yield {
        type: "run_failed",
        error: createAgentError("BAD_REQUEST", {
          message: "This step cannot be retried. Start over to try again.",
          retryable: false,
        }),
        failedStep: null,
      };
      return;
    }

    const parsedCompleted = PartialCampaignDraftSchema.safeParse(request.completedDraft);
    if (!parsedCompleted.success) {
      yield {
        type: "run_failed",
        error: createAgentError("BAD_REQUEST", {
          message: "The completed work could not be read. Start over to try again.",
          retryable: false,
        }),
        failedStep: null,
      };
      return;
    }

    const scenario = matchMockScenario(goal);
    const fullDraft = getDraftForScenario(scenario, goal);
    const working: PartialCampaignDraft = { ...parsedCompleted.data };

    const result = yield* this.runPipeline({
      fullDraft,
      working,
      startIndex,
      attemptForFirstTool: request.failedStep.attempt + 1,
      failAudienceOnce: false,
      signal,
    });
    if (!result.completed) {
      return;
    }

    yield* this.emitApprovalIfComplete(result.working);
  }

  private async *runApprove(
    request: Extract<AgentRequest, { type: "approve" }>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    yield { type: "run_started", goal: toRunGoal(request.goal) };

    const parsedProposal = CampaignProposalSchema.safeParse(request.proposal);
    if (!parsedProposal.success) {
      yield {
        type: "run_failed",
        error: createAgentError("BAD_REQUEST", {
          message: "The campaign proposal is invalid, so it was not launched.",
          retryable: false,
        }),
        failedStep: null,
      };
      return;
    }

    const draft = parsedProposal.data.draft;
    yield { type: "tool_running", stepId: LAUNCH_STEP_ID, tool: "launch_campaign" };
    await this.wait(MOCK_TIMING.launchMs, signal);

    const campaignId = "cmp_demo_001";
    const confirmation = LaunchConfirmationSchema.safeParse({
      campaignId,
      name: `${draft.brief.product} — ${draft.brief.market}`.slice(0, 200).trim(),
      status: "launched",
      market: draft.brief.market,
      currency: draft.budget.currency,
      totalMinor: draft.budget.totalMinor,
      durationDays: draft.brief.durationDays,
      variantCount: draft.creatives.variants.length,
      simulated: true,
    });

    if (!confirmation.success) {
      yield {
        type: "run_failed",
        error: createAgentError("MODEL_OUTPUT_INVALID", {
          message: "The launch confirmation could not be validated. Start over to try again.",
          retryable: false,
        }),
        failedStep: null,
      };
      return;
    }

    yield {
      type: "tool_succeeded",
      stepId: LAUNCH_STEP_ID,
      tool: "launch_campaign",
      summary: "Simulated launch confirmed — no ads were purchased.",
      result: confirmation.data,
    };
    yield* this.narrate(
      `Simulated launch confirmed as ${campaignId}. No ads were purchased and no ad platform was contacted; this is a demo outcome.`,
      signal,
    );
    yield { type: "run_completed", outcome: "launched" };
  }

  private async *runReject(
    request: Extract<AgentRequest, { type: "reject" }>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    yield { type: "run_started", goal: toRunGoal(request.goal) };
    yield* this.narrate(
      "Campaign rejected. Nothing was launched, no ads were purchased, and no ad platform was contacted.",
      signal,
    );
    yield { type: "run_completed", outcome: "rejected" };
  }
}

export function isDraftingTool(tool: ToolName): tool is DraftingTool {
  return DRAFTING_PIPELINE.some((candidate) => candidate === tool);
}
