import { z } from "zod";

import {
  createAbortError,
  createAgentError,
  isAbortError,
  throwIfAborted,
} from "./errors";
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
  type AudiencePlan,
  type BriefAnalysis,
  type BudgetPlan,
  type CreativeSet,
  type PartialCampaignDraft,
  type ToolSucceededEvent,
} from "./schemas";
import { parseSseJson, SseParseError } from "./sse";
import type {
  AgentClient,
  AgentStreamOptions,
  FetchLike,
  LiveModelConfig,
  LiveModelConfigErrors,
  LiveModelConfigValidation,
  OpenAICompatibleAgentOptions,
} from "./types";

const DRAFTING_PIPELINE = [
  "analyze_brief",
  "suggest_audience",
  "plan_budget",
  "draft_creatives",
] as const;

type DraftingTool = (typeof DRAFTING_PIPELINE)[number];

const LAUNCH_STEP_ID = "launch_campaign";
const LIVE_CAMPAIGN_ID = "cmp_live_001";
export const MAX_NARRATIVE_CHARS = 8000;
export const MAX_TOOL_ARGUMENT_CHARS = 32000;

type DraftingToolSucceededEvent = Extract<ToolSucceededEvent, { tool: DraftingTool }>;

type ValidatedToolRecord =
  | {
      tool: "analyze_brief";
      callId: string;
      rawArguments: string;
      result: BriefAnalysis;
    }
  | {
      tool: "suggest_audience";
      callId: string;
      rawArguments: string;
      result: AudiencePlan;
    }
  | {
      tool: "plan_budget";
      callId: string;
      rawArguments: string;
      result: BudgetPlan;
    }
  | {
      tool: "draft_creatives";
      callId: string;
      rawArguments: string;
      result: CreativeSet;
    };

function makeToolRecord(
  event: DraftingToolSucceededEvent,
  callId: string,
  rawArguments: string,
): ValidatedToolRecord {
  switch (event.tool) {
    case "analyze_brief":
      return { tool: event.tool, callId, rawArguments, result: event.result };
    case "suggest_audience":
      return { tool: event.tool, callId, rawArguments, result: event.result };
    case "plan_budget":
      return { tool: event.tool, callId, rawArguments, result: event.result };
    case "draft_creatives":
      return { tool: event.tool, callId, rawArguments, result: event.result };
  }
}

interface ChatToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: null; tool_calls: ChatToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const LOCATION_HOST_ALLOWLIST = new Set(["localhost", "127.0.0.1"]);

/** Trim, validate, and normalize in-memory live-model settings. */
export function validateLiveConfig(input: LiveModelConfig): LiveModelConfigValidation {
  const errors: LiveModelConfigErrors = {};
  const rawBaseUrl = input.baseUrl.trim();
  let normalizedBaseUrl = "";

  if (rawBaseUrl.length === 0) {
    errors.baseUrl = "Enter the Base URL for your OpenAI-compatible endpoint.";
  } else {
    let parsedUrl: URL | null = null;
    try {
      parsedUrl = new URL(rawBaseUrl);
    } catch {
      parsedUrl = null;
    }

    if (parsedUrl === null) {
      errors.baseUrl = "Enter a valid Base URL, for example https://api.example.com/v1.";
    } else if (parsedUrl.username.length > 0 || parsedUrl.password.length > 0) {
      errors.baseUrl = "Base URL must not include embedded credentials.";
    } else if (
      parsedUrl.protocol !== "https:" &&
      !(
        parsedUrl.protocol === "http:" &&
        LOCATION_HOST_ALLOWLIST.has(parsedUrl.hostname.toLowerCase())
      )
    ) {
      errors.baseUrl = "Use an HTTPS Base URL. HTTP is allowed only for localhost or 127.0.0.1.";
    } else if (parsedUrl.search.length > 0 || parsedUrl.hash.length > 0) {
      errors.baseUrl = "Base URL must not include a query string or fragment.";
    } else {
      normalizedBaseUrl = rawBaseUrl.replace(/\/+$/, "");
    }
  }

  const model = input.model.trim();
  if (model.length === 0) {
    errors.model = "Enter a model name.";
  }

  const apiKey = input.apiKey.trim();
  if (apiKey.length === 0) {
    errors.apiKey = "Enter an API key.";
  } else if (/[\r\n]/.test(apiKey)) {
    errors.apiKey = "API key must be a single line.";
  }

  if (errors.baseUrl || errors.model || errors.apiKey) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    config: {
      baseUrl: normalizedBaseUrl,
      model,
      apiKey,
    },
  };
}

const briefJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "product",
    "objective",
    "market",
    "budget",
    "durationDays",
    "keyMessage",
    "assumptions",
  ],
  properties: {
    product: { type: "string", minLength: 2, maxLength: 120 },
    objective: { type: "string", minLength: 2, maxLength: 120 },
    market: { type: "string", minLength: 2, maxLength: 80 },
    budget: {
      type: "object",
      additionalProperties: false,
      required: ["amountMinor", "currency"],
      properties: {
        amountMinor: {
          type: "integer",
          minimum: 1,
          maximum: Number.MAX_SAFE_INTEGER,
        },
        currency: { type: "string", enum: ["EUR", "GBP", "USD"] },
      },
    },
    durationDays: { type: "integer", minimum: 1, maximum: 365 },
    keyMessage: { type: "string", minLength: 5, maxLength: 240 },
    assumptions: {
      type: "array",
      maxItems: 5,
      items: { type: "string", minLength: 3, maxLength: 200 },
    },
  },
} as const;

const audienceJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "name",
    "summary",
    "ageMin",
    "ageMax",
    "locations",
    "interests",
    "segments",
    "estimatedReachMin",
    "estimatedReachMax",
  ],
  properties: {
    name: { type: "string", minLength: 2, maxLength: 80 },
    summary: { type: "string", minLength: 10, maxLength: 280 },
    ageMin: { type: "integer", minimum: 13, maximum: 99 },
    ageMax: { type: "integer", minimum: 13, maximum: 99 },
    locations: {
      type: "array",
      minItems: 1,
      maxItems: 10,
      items: { type: "string", minLength: 2, maxLength: 40 },
    },
    interests: {
      type: "array",
      minItems: 1,
      maxItems: 12,
      items: { type: "string", minLength: 2, maxLength: 40 },
    },
    segments: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "name", "description", "sharePercent"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 80 },
          name: { type: "string", minLength: 2, maxLength: 80 },
          description: { type: "string", minLength: 2, maxLength: 240 },
          sharePercent: { type: "integer", minimum: 1, maximum: 100 },
        },
      },
    },
    estimatedReachMin: {
      type: "integer",
      minimum: 1,
      maximum: Number.MAX_SAFE_INTEGER,
    },
    estimatedReachMax: {
      type: "integer",
      minimum: 1,
      maximum: Number.MAX_SAFE_INTEGER,
    },
  },
} as const;

const budgetJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["currency", "totalMinor", "lines"],
  properties: {
    currency: { type: "string", enum: ["EUR", "GBP", "USD"] },
    totalMinor: {
      type: "integer",
      minimum: 1,
      maximum: Number.MAX_SAFE_INTEGER,
    },
    lines: {
      type: "array",
      minItems: 2,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "channel", "amountMinor", "rationale"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 80 },
          channel: { type: "string", minLength: 2, maxLength: 60 },
          amountMinor: {
            type: "integer",
            minimum: 0,
            maximum: Number.MAX_SAFE_INTEGER,
          },
          rationale: { type: "string", minLength: 5, maxLength: 200 },
        },
      },
    },
  },
} as const;

const creativesJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["variants"],
  properties: {
    variants: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "angle", "headline", "primaryText", "cta"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 80 },
          angle: { type: "string", minLength: 2, maxLength: 60 },
          headline: { type: "string", minLength: 1, maxLength: 60 },
          primaryText: { type: "string", minLength: 1, maxLength: 160 },
          cta: { type: "string", minLength: 1, maxLength: 24 },
        },
      },
    },
  },
} as const;

export const DRAFTING_TOOL_JSON_SCHEMAS = {
  analyze_brief: briefJsonSchema,
  suggest_audience: audienceJsonSchema,
  plan_budget: budgetJsonSchema,
  draft_creatives: creativesJsonSchema,
} as const;

const DRAFTING_TOOLS = [
  {
    type: "function",
    function: {
      name: "analyze_brief",
      description:
        "Turn the campaign goal into a concise, validated brief with fictional assumptions clearly listed.",
      parameters: briefJsonSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "suggest_audience",
      description:
        "Propose a focused audience plan with segments whose shares sum to 100 percent.",
      parameters: audienceJsonSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "plan_budget",
      description:
        "Split the brief budget across channels. Currency and total minor units must match the brief exactly.",
      parameters: budgetJsonSchema,
    },
  },
  {
    type: "function",
    function: {
      name: "draft_creatives",
      description: "Draft exactly three distinct ad variants with fictional campaign copy.",
      parameters: creativesJsonSchema,
    },
  },
] as const;

const ToolCallDeltaSchema = z.object({
  index: z.number().int().min(0).max(32).nullable().optional(),
  id: z.string().max(200).nullable().optional(),
  type: z.string().max(40).nullable().optional(),
  function: z
    .object({
      name: z.string().max(200).nullable().optional(),
      arguments: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const ChatCompletionChunkSchema = z.object({
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullable().optional(),
            tool_calls: z.array(ToolCallDeltaSchema).max(8).nullable().optional(),
          })
          .nullable()
          .optional(),
      }),
    )
    .max(8)
    .nullable()
    .optional(),
});

interface ToolCallAccumulator {
  index: number;
  id?: string;
  name: string;
  arguments: string;
}

class ToolRoundError extends Error {
  readonly agentError: AgentError;

  constructor(agentError: AgentError) {
    super(agentError.message);
    this.name = "ToolRoundError";
    this.agentError = agentError;
  }
}

function invalidToolError(
  message = "The model returned invalid tool data. Retry this step to continue.",
): AgentError {
  return createAgentError("INVALID_TOOL_ARGUMENTS", { message, retryable: true });
}

function toRunGoal(rawGoal: string): string {
  const goal = rawGoal.trim();
  if (goal.length < 1) {
    return "Campaign goal";
  }
  return goal.slice(0, 500);
}

function httpErrorForStatus(status: number): AgentError {
  if (status === 401 || status === 403) {
    return createAgentError("AUTH_FAILED");
  }
  if (status === 429) {
    return createAgentError("RATE_LIMITED");
  }
  if (status >= 500) {
    return createAgentError("UNKNOWN", {
      message: "The model provider returned a server error. Start over to try again.",
      retryable: false,
    });
  }
  return createAgentError("BAD_REQUEST");
}

function summarizeContext(context: PartialCampaignDraft): string {
  const lines: string[] = [];
  if (context.brief) {
    const { brief } = context;
    lines.push(
      `Brief: product "${brief.product}"; objective "${brief.objective}"; market "${brief.market}"; budget ${brief.budget.amountMinor} ${brief.budget.currency} minor units; duration ${brief.durationDays} days; key message "${brief.keyMessage}".`,
    );
  }
  if (context.audience) {
    const { audience } = context;
    lines.push(
      `Audience: "${audience.name}"; ages ${audience.ageMin}-${audience.ageMax}; locations ${audience.locations.join(", ")}; segments ${audience.segments
        .map((segment) => `${segment.name} ${segment.sharePercent}%`)
        .join(", ")}.`,
    );
  }
  if (context.budget) {
    const { budget } = context;
    lines.push(
      `Budget: ${budget.totalMinor} ${budget.currency} minor units across ${budget.lines
        .map((line) => `${line.channel} ${line.amountMinor}`)
        .join(", ")}.`,
    );
  }
  if (context.creatives) {
    lines.push(
      `Creatives: ${context.creatives.variants
        .map((variant) => `${variant.id} — "${variant.headline}"`)
        .join("; ")}.`,
    );
  }
  return lines.length > 0
    ? `Validated results so far:\n${lines.join("\n")}`
    : "No validated results yet.";
}

function buildMessages(
  goal: string,
  context: PartialCampaignDraft,
  history: readonly ValidatedToolRecord[],
): ChatMessage[] {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: [
        "You are Campaign Copilot, a campaign planning assistant for a portfolio demo.",
        "All brands, audiences, reach figures, and results are fictional; do not use real company names.",
        "Always call the forced function tool with one JSON object matching its schema.",
        "Do not decide whether to launch. Approval, rejection, and simulated launches are handled locally.",
        "",
        summarizeContext(context),
      ].join("\n"),
    },
    {
      role: "user",
      content: `Campaign goal: ${goal}`,
    },
  ];

  for (const record of history) {
    messages.push({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: record.callId,
          type: "function",
          function: {
            name: record.tool,
            arguments: record.rawArguments,
          },
        },
      ],
    });
    messages.push({
      role: "tool",
      tool_call_id: record.callId,
      content: JSON.stringify(record.result),
    });
  }

  return messages;
}

type ToolValidationResult =
  | {
      ok: true;
      tool: "analyze_brief";
      event: Extract<ToolSucceededEvent, { tool: "analyze_brief" }>;
      result: BriefAnalysis;
    }
  | {
      ok: true;
      tool: "suggest_audience";
      event: Extract<ToolSucceededEvent, { tool: "suggest_audience" }>;
      result: AudiencePlan;
    }
  | {
      ok: true;
      tool: "plan_budget";
      event: Extract<ToolSucceededEvent, { tool: "plan_budget" }>;
      result: BudgetPlan;
    }
  | {
      ok: true;
      tool: "draft_creatives";
      event: Extract<ToolSucceededEvent, { tool: "draft_creatives" }>;
      result: CreativeSet;
    }
  | { ok: false; error: AgentError };

function validateToolArguments(
  tool: DraftingTool,
  stepId: string,
  input: unknown,
  context: PartialCampaignDraft,
): ToolValidationResult {
  switch (tool) {
    case "analyze_brief": {
      const parsed = BriefAnalysisSchema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: invalidToolError() };
      }
      const result = parsed.data;
      return {
        ok: true,
        tool,
        result,
        event: {
          type: "tool_succeeded",
          stepId,
          tool,
          summary: `Brief analyzed for ${result.market} over ${result.durationDays} days.`,
          result,
        },
      };
    }
    case "suggest_audience": {
      const parsed = AudiencePlanSchema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: invalidToolError() };
      }
      const result = parsed.data;
      return {
        ok: true,
        tool,
        result,
        event: {
          type: "tool_succeeded",
          stepId,
          tool,
          summary: `Audience proposed: ${result.name}.`,
          result,
        },
      };
    }
    case "plan_budget": {
      const parsed = BudgetPlanSchema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: invalidToolError() };
      }
      const result = parsed.data;
      const brief = context.brief;
      if (
        !brief ||
        result.currency !== brief.budget.currency ||
        result.totalMinor !== brief.budget.amountMinor
      ) {
        return { ok: false, error: invalidToolError() };
      }
      return {
        ok: true,
        tool,
        result,
        event: {
          type: "tool_succeeded",
          stepId,
          tool,
          summary: `Budget split across ${result.lines.length} channels.`,
          result,
        },
      };
    }
    case "draft_creatives": {
      const parsed = CreativeSetSchema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: invalidToolError() };
      }
      const result = parsed.data;
      return {
        ok: true,
        tool,
        result,
        event: {
          type: "tool_succeeded",
          stepId,
          tool,
          summary: "Three ad variants drafted.",
          result,
        },
      };
    }
  }
}

type RoundOutcome =
  | {
      ok: true;
      event: DraftingToolSucceededEvent;
      record: ValidatedToolRecord;
    }
  | { ok: false; error: AgentError };

interface PipelineOutcome {
  completed: boolean;
  context: PartialCampaignDraft;
  history: ValidatedToolRecord[];
}

interface StreamBudget {
  narrativeRemaining: number;
  argumentRemaining: number;
}

interface RoundParams {
  goal: string;
  tool: DraftingTool;
  stepId: string;
  context: PartialCampaignDraft;
  history: readonly ValidatedToolRecord[];
  budget: StreamBudget;
  signal?: AbortSignal;
}

export class OpenAICompatibleAgent implements AgentClient {
  readonly kind = "openai-compatible" as const;
  private readonly endpoint: string;
  private readonly model: string;
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: OpenAICompatibleAgentOptions) {
    const validation = validateLiveConfig(options);
    if (!validation.ok) {
      throw new Error("Live model configuration is invalid.");
    }
    this.endpoint = `${validation.config.baseUrl}/chat/completions`;
    this.model = validation.config.model;
    this.apiKey = validation.config.apiKey;
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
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

  private async *runToolRound(params: RoundParams): AsyncGenerator<AgentEvent, RoundOutcome> {
    const { goal, tool, stepId, context, history, budget, signal } = params;

    yield { type: "tool_pending", stepId, tool };
    yield { type: "tool_running", stepId, tool };
    throwIfAborted(signal);

    const body = {
      model: this.model,
      stream: true,
      messages: buildMessages(goal, context, history),
      tools: DRAFTING_TOOLS,
      tool_choice: { type: "function", function: { name: tool } },
    };

    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) {
        throw createAbortError();
      }
      return { ok: false, error: createAgentError("NETWORK_ERROR") };
    }

    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore cleanup failures; status mapping stays independent of the body.
      }
      return { ok: false, error: httpErrorForStatus(response.status) };
    }
    if (!response.body) {
      return {
        ok: false,
        error: invalidToolError(
          "The model returned an empty response. Retry this step to continue.",
        ),
      };
    }

    const calls = new Map<number, ToolCallAccumulator>();

    try {
      for await (const payload of parseSseJson(response.body, { signal })) {
        throwIfAborted(signal);
        const parsedChunk = ChatCompletionChunkSchema.safeParse(payload);
        if (!parsedChunk.success) {
          throw new ToolRoundError(invalidToolError());
        }

        for (const choice of parsedChunk.data.choices ?? []) {
          const delta = choice.delta;
          if (!delta) {
            continue;
          }

          if (
            typeof delta.content === "string" &&
            delta.content.length > 0 &&
            budget.narrativeRemaining > 0
          ) {
            const chunk = delta.content.slice(0, budget.narrativeRemaining);
            if (chunk.length > 0) {
              budget.narrativeRemaining -= chunk.length;
              yield { type: "text_delta", delta: chunk };
            }
          }

          if (delta.tool_calls) {
            for (const toolCall of delta.tool_calls) {
              const index = toolCall.index ?? 0;
              let accumulated = calls.get(index);
              if (!accumulated) {
                accumulated = { index, name: "", arguments: "" };
                calls.set(index, accumulated);
              }
              if (toolCall.id && !accumulated.id) {
                accumulated.id = toolCall.id;
              }
              if (toolCall.function?.name && accumulated.name.length === 0) {
                accumulated.name = toolCall.function.name;
              }
              const fragment = toolCall.function?.arguments;
              if (typeof fragment === "string" && fragment.length > 0) {
                if (budget.argumentRemaining < fragment.length) {
                  throw new ToolRoundError(
                    invalidToolError(
                      "The model's tool data was too large. Retry this step to continue.",
                    ),
                  );
                }
                budget.argumentRemaining -= fragment.length;
                accumulated.arguments += fragment;
              }
            }
          }
        }
      }
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) {
        throw createAbortError();
      }
      if (error instanceof ToolRoundError) {
        return { ok: false, error: error.agentError };
      }
      if (error instanceof SseParseError) {
        return {
          ok: false,
          error: invalidToolError(
            "The model stream returned malformed data. Retry this step to continue.",
          ),
        };
      }
      return {
        ok: false,
        error: createAgentError("NETWORK_ERROR", {
          message:
            "The model stream was interrupted. Check your connection and the provider's CORS settings, then retry.",
          retryable: true,
        }),
      };
    }

    const callList = Array.from(calls.values());
    if (callList.length !== 1) {
      return { ok: false, error: invalidToolError() };
    }
    const call = callList[0];
    if (!call || call.name !== tool) {
      return { ok: false, error: invalidToolError() };
    }

    let parsedArguments: unknown;
    try {
      parsedArguments = JSON.parse(call.arguments);
    } catch {
      return { ok: false, error: invalidToolError() };
    }

    const validated = validateToolArguments(tool, stepId, parsedArguments, context);
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }

    return {
      ok: true,
      event: validated.event,
      record: makeToolRecord(
        validated.event,
        call.id ?? `call_${stepId}`,
        call.arguments,
      ),
    };
  }

  private async *runPipeline(options: {
    goal: string;
    context: PartialCampaignDraft;
    history: ValidatedToolRecord[];
    startIndex: number;
    firstAttempt: number;
    firstStepId?: string;
    budget: StreamBudget;
    signal?: AbortSignal;
  }): AsyncGenerator<AgentEvent, PipelineOutcome> {
    const {
      goal,
      context,
      history,
      startIndex,
      firstAttempt,
      firstStepId,
      budget,
      signal,
    } = options;

    for (let index = startIndex; index < DRAFTING_PIPELINE.length; index += 1) {
      const tool = DRAFTING_PIPELINE[index];
      if (!tool) {
        continue;
      }
      const isFirst = index === startIndex;
      const stepId = isFirst && firstStepId !== undefined ? firstStepId : tool;
      const attempt = isFirst ? firstAttempt : 1;

      const outcome = yield* this.runToolRound({
        goal,
        tool,
        stepId,
        context,
        history,
        budget,
        signal,
      });

      if (!outcome.ok) {
        yield { type: "tool_failed", stepId, tool, error: outcome.error, attempt };
        yield {
          type: "run_failed",
          error: outcome.error,
          failedStep: { stepId, tool, attempt, error: outcome.error },
        };
        return { completed: false, context, history };
      }

      yield outcome.event;
      const { record } = outcome;
      switch (record.tool) {
        case "analyze_brief":
          context.brief = record.result;
          break;
        case "suggest_audience":
          context.audience = record.result;
          break;
        case "plan_budget":
          context.budget = record.result;
          break;
        case "draft_creatives":
          context.creatives = record.result;
          break;
      }
      history.push(record);
      throwIfAborted(signal);
    }

    return { completed: true, context, history };
  }

  private async *emitApproval(
    context: PartialCampaignDraft,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    const parsedDraft = CampaignDraftSchema.safeParse(context);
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

    const parsedProposal = CampaignProposalSchema.safeParse({
      id: "proposal-1",
      revision: 1,
      draft: parsedDraft.data,
    });
    if (!parsedProposal.success) {
      yield {
        type: "run_failed",
        error: createAgentError("MODEL_OUTPUT_INVALID"),
        failedStep: null,
      };
      return;
    }

    throwIfAborted(signal);
    yield { type: "approval_required", proposal: parsedProposal.data };
  }

  private async *runStart(rawGoal: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
    const goal = toRunGoal(rawGoal);
    throwIfAborted(signal);
    yield { type: "run_started", goal };

    const outcome = yield* this.runPipeline({
      goal,
      context: {},
      history: [],
      startIndex: 0,
      firstAttempt: 1,
      budget: { narrativeRemaining: MAX_NARRATIVE_CHARS, argumentRemaining: MAX_TOOL_ARGUMENT_CHARS },
      signal,
    });
    if (!outcome.completed) {
      return;
    }
    yield* this.emitApproval(outcome.context, signal);
  }

  private async *runRetry(
    request: Extract<AgentRequest, { type: "retry_step" }>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    const goal = toRunGoal(request.goal);
    throwIfAborted(signal);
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

    const context: PartialCampaignDraft = {};
    const history: ValidatedToolRecord[] = [];
    let incomplete = false;

    for (let index = 0; index < startIndex; index += 1) {
      const tool = DRAFTING_PIPELINE[index];
      if (!tool) {
        continue;
      }

      switch (tool) {
        case "analyze_brief": {
          const result = parsedCompleted.data.brief;
          if (!result) {
            incomplete = true;
            break;
          }
          context.brief = result;
          history.push({
            tool,
            callId: `call_${tool}_context`,
            rawArguments: JSON.stringify(result),
            result,
          });
          break;
        }
        case "suggest_audience": {
          const result = parsedCompleted.data.audience;
          if (!result) {
            incomplete = true;
            break;
          }
          context.audience = result;
          history.push({
            tool,
            callId: `call_${tool}_context`,
            rawArguments: JSON.stringify(result),
            result,
          });
          break;
        }
        case "plan_budget": {
          const result = parsedCompleted.data.budget;
          if (!result) {
            incomplete = true;
            break;
          }
          context.budget = result;
          history.push({
            tool,
            callId: `call_${tool}_context`,
            rawArguments: JSON.stringify(result),
            result,
          });
          break;
        }
        case "draft_creatives": {
          const result = parsedCompleted.data.creatives;
          if (!result) {
            incomplete = true;
            break;
          }
          context.creatives = result;
          history.push({
            tool,
            callId: `call_${tool}_context`,
            rawArguments: JSON.stringify(result),
            result,
          });
          break;
        }
      }

      if (incomplete) {
        break;
      }
    }

    if (incomplete) {
      yield {
        type: "run_failed",
        error: createAgentError("BAD_REQUEST", {
          message: "The saved work is incomplete. Start over to try again.",
          retryable: false,
        }),
        failedStep: null,
      };
      return;
    }

    const outcome = yield* this.runPipeline({
      goal,
      context,
      history,
      startIndex,
      firstAttempt: request.failedStep.attempt + 1,
      firstStepId: request.failedStep.stepId,
      budget: { narrativeRemaining: MAX_NARRATIVE_CHARS, argumentRemaining: MAX_TOOL_ARGUMENT_CHARS },
      signal,
    });
    if (!outcome.completed) {
      return;
    }
    yield* this.emitApproval(outcome.context, signal);
  }

  private async *runApprove(
    request: Extract<AgentRequest, { type: "approve" }>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    const goal = toRunGoal(request.goal);
    throwIfAborted(signal);
    yield { type: "run_started", goal };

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

    const { draft } = parsedProposal.data;
    throwIfAborted(signal);
    yield { type: "tool_running", stepId: LAUNCH_STEP_ID, tool: "launch_campaign" };

    const confirmation = LaunchConfirmationSchema.safeParse({
      campaignId: LIVE_CAMPAIGN_ID,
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

    throwIfAborted(signal);
    yield {
      type: "tool_succeeded",
      stepId: LAUNCH_STEP_ID,
      tool: "launch_campaign",
      summary: "Simulated launch confirmed — no ads were purchased.",
      result: confirmation.data,
    };
    throwIfAborted(signal);
    yield {
      type: "text_delta",
      delta: `Simulated launch confirmed as ${LIVE_CAMPAIGN_ID}. No ads were purchased and no ad platform was contacted.`,
    };
    throwIfAborted(signal);
    yield { type: "run_completed", outcome: "launched" };
  }

  private async *runReject(
    request: Extract<AgentRequest, { type: "reject" }>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    const goal = toRunGoal(request.goal);
    throwIfAborted(signal);
    yield { type: "run_started", goal };
    throwIfAborted(signal);
    yield {
      type: "text_delta",
      delta:
        "Campaign rejected. Nothing was launched, no ads were purchased, and no ad platform was contacted.",
    };
    throwIfAborted(signal);
    yield { type: "run_completed", outcome: "rejected" };
  }
}
