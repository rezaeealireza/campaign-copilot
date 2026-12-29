import { describe, expect, it, vi } from "vitest";

import {
  LIVE_TEST_CONFIG,
  LIVE_TOOLS,
  canonicalToolArgs,
  makeByteStream,
  makeRoundResponse,
  makeSseResponse,
  sseEvent,
  sseText,
  toolCallPayloads,
  type LiveTool,
} from "@/test/live-fixtures";
import { collectEvents } from "@/test/factories";

import { createAgentClient } from "./index";
import {
  DRAFTING_TOOL_JSON_SCHEMAS,
  MAX_NARRATIVE_CHARS,
  MAX_TOOL_ARGUMENT_CHARS,
  OpenAICompatibleAgent,
  validateLiveConfig,
} from "./openai-agent";
import {
  AgentErrorSchema,
  AgentEventSchema,
  CampaignDraftSchema,
  CampaignProposalSchema,
  LaunchConfirmationSchema,
  type AgentEvent,
  type AgentRequest,
  type CampaignProposal,
  type FailedStep,
  type PartialCampaignDraft,
} from "./schemas";
import { createAgentError } from "./errors";
import { createProposal, getCanonicalDraft } from "./mock-fixtures";
import type { FetchLike } from "./types";

const GOAL = "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.";
const SHOE_DRAFT = getCanonicalDraft("shoe-launch");

interface FetchCall {
  url: string;
  init: RequestInit;
}

function makeAgent(fetchImpl: FetchLike, overrides: Partial<typeof LIVE_TEST_CONFIG> = {}) {
  return new OpenAICompatibleAgent({ ...LIVE_TEST_CONFIG, ...overrides, fetch: fetchImpl });
}

function scriptedFetch(factories: Array<() => Response>): {
  fetch: FetchLike;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  let index = 0;
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const factory = factories[index];
    index += 1;
    if (!factory) {
      throw new Error(`Unexpected fetch call #${index}`);
    }
    return factory();
  };
  return { fetch: fetchImpl, calls };
}

function happyFactories(draft = SHOE_DRAFT, options: { content?: boolean } = {}) {
  return LIVE_TOOLS.map(
    (tool) => () =>
      makeRoundResponse(tool, draft, {
        content: options.content === false ? [] : [`Working on ${tool}. `],
        fragmentSize: 23,
      }),
  );
}

async function collectFailure(events: AgentEvent[]) {
  const terminal = events[events.length - 1];
  expect(terminal?.type).toBe("run_failed");
  if (terminal?.type !== "run_failed") {
    throw new Error("Expected run_failed.");
  }
  return terminal;
}

function parseBody(call: FetchCall): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>;
}

function messagesOf(call: FetchCall): Array<Record<string, unknown>> {
  return parseBody(call).messages as Array<Record<string, unknown>>;
}

describe("validateLiveConfig", () => {
  it("normalizes a valid HTTPS configuration and strips trailing slashes", () => {
    const result = validateLiveConfig({
      baseUrl: "  https://api.example.com/v1/// ",
      model: "  demo-model  ",
      apiKey: "  sk-test  ",
    });
    expect(result).toEqual({
      ok: true,
      config: {
        baseUrl: "https://api.example.com/v1",
        model: "demo-model",
        apiKey: "sk-test",
      },
    });
  });

  it("allows HTTP only on localhost and 127.0.0.1", () => {
    for (const baseUrl of [
      "http://localhost:11434/v1/",
      "http://127.0.0.1:8000/v1",
      "https://localhost:8443/v1",
      "https://127.0.0.1/v1",
    ]) {
      const result = validateLiveConfig({
        baseUrl,
        model: "model",
        apiKey: "key",
      });
      expect(result.ok).toBe(true);
    }
  });

  it("rejects insecure, malformed, credential-bearing, and incomplete configs", () => {
    const invalidUrls = [
      "http://api.example.com/v1",
      "http://localhost.evil.com/v1",
      "http://127.0.0.1.evil.com/v1",
      "ftp://localhost/v1",
      "https://user:pass@api.example.com/v1",
      "https://api.example.com/v1?debug=1",
      "https://api.example.com/v1#fragment",
      "not a url",
      "",
    ];
    for (const baseUrl of invalidUrls) {
      const result = validateLiveConfig({
        baseUrl,
        model: "model",
        apiKey: "key",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors.baseUrl).toBeTruthy();
      }
    }

    const missing = validateLiveConfig({ baseUrl: "", model: " ", apiKey: "" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors.baseUrl).toBeTruthy();
      expect(missing.errors.model).toBeTruthy();
      expect(missing.errors.apiKey).toBeTruthy();
    }

    const multilineKey = validateLiveConfig({
      baseUrl: "https://api.example.com/v1",
      model: "model",
      apiKey: "line1\nline2",
    });
    expect(multilineKey.ok).toBe(false);
    if (!multilineKey.ok) {
      expect(multilineKey.errors.apiKey).toMatch(/single line/i);
    }
  });

  it("refuses to construct an agent with invalid configuration without echoing secrets", () => {
    const secret = "sk-should-not-appear";
    expect(
      () =>
        new OpenAICompatibleAgent({
          baseUrl: "http://api.example.com/v1",
          model: "model",
          apiKey: secret,
        }),
    ).toThrowError("Live model configuration is invalid.");
    try {
      createAgentClient({
        mode: "openai-compatible",
        baseUrl: "http://api.example.com/v1",
        model: "model",
        apiKey: secret,
      });
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});

describe("OpenAICompatibleAgent drafting pipeline", () => {
  it("streams SSE, calls the four tools in order, validates, and stops for approval", async () => {
    const baseUrl = "https://api.example.com/v1///";
    const { fetch, calls } = scriptedFetch(happyFactories());
    const agent = createAgentClient({
      mode: "openai-compatible",
      ...LIVE_TEST_CONFIG,
      baseUrl,
      fetch,
    });
    expect(agent.kind).toBe("openai-compatible");

    const controller = new AbortController();
    const events = await collectEvents(agent, { type: "start", goal: GOAL }, { signal: controller.signal });
    for (const event of events) {
      expect(AgentEventSchema.safeParse(event).success).toBe(true);
    }

    expect(events[0]).toEqual({ type: "run_started", goal: GOAL });
    expect(calls).toHaveLength(4);
    for (const [index, call] of calls.entries()) {
      const expectedTool = LIVE_TOOLS[index];
      expect(call.url).toBe("https://api.example.com/v1/chat/completions");
      expect(call.init.method).toBe("POST");
      expect(call.init.headers).toMatchObject({
        Authorization: `Bearer ${LIVE_TEST_CONFIG.apiKey}`,
        "Content-Type": "application/json",
      });
      expect(call.init.signal).toBe(controller.signal);

      const body = parseBody(call);
      expect(body.model).toBe(LIVE_TEST_CONFIG.model);
      expect(body.stream).toBe(true);
      expect(body.tool_choice).toEqual({
        type: "function",
        function: { name: expectedTool },
      });
      const tools = body.tools as Array<{
        type: string;
        function: { name: string; parameters: Record<string, unknown> };
      }>;
      expect(tools.map((tool) => tool.function.name)).toEqual([...LIVE_TOOLS]);
      expect(tools.every((tool) => tool.type === "function")).toBe(true);
      expect(tools.every((tool) => tool.function.parameters.additionalProperties === false)).toBe(
        true,
      );
      expect(tools.map((tool) => tool.function.parameters.required)).toContainEqual([
        "product",
        "objective",
        "market",
        "budget",
        "durationDays",
        "keyMessage",
        "assumptions",
      ]);

      const messages = messagesOf(call);
      expect(messages[0]).toMatchObject({ role: "system" });
      expect(messages[1]).toEqual({ role: "user", content: `Campaign goal: ${GOAL}` });
      if (index === 0) {
        expect(String(messages[0]?.content)).toContain("No validated results yet.");
      } else {
        expect(String(messages[0]?.content)).toContain("Validated results so far:");
        const previousTool = LIVE_TOOLS[index - 1];
        const expectedCallId = `call_${previousTool}`;
        expect(
          messages.some(
            (message) =>
              message.role === "tool" &&
              message.tool_call_id === expectedCallId &&
              typeof message.content === "string",
          ),
        ).toBe(true);
        expect(
          messages.some(
            (message) =>
              message.role === "assistant" &&
              Array.isArray(message.tool_calls) &&
              JSON.stringify(message.tool_calls).includes(expectedCallId),
          ),
        ).toBe(true);
      }
    }

    const pending = events
      .filter((event) => event.type === "tool_pending")
      .map((event) => event.tool);
    const running = events
      .filter((event) => event.type === "tool_running")
      .map((event) => event.tool);
    const succeeded = events.filter((event) => event.type === "tool_succeeded");
    expect(pending).toEqual([...LIVE_TOOLS]);
    expect(running).toEqual([...LIVE_TOOLS]);
    expect(succeeded.map((event) => event.tool)).toEqual([...LIVE_TOOLS]);
    for (const tool of LIVE_TOOLS) {
      const toolEventTypes = events
        .filter((event) => "tool" in event && "stepId" in event && event.stepId === tool)
        .map((event) => event.type);
      expect(toolEventTypes.slice(0, 3)).toEqual([
        "tool_pending",
        "tool_running",
        "tool_succeeded",
      ]);
    }

    const narrative = events
      .filter((event): event is Extract<AgentEvent, { type: "text_delta" }> => event.type === "text_delta")
      .map((event) => event.delta)
      .join("");
    expect(narrative).toBe(LIVE_TOOLS.map((tool) => `Working on ${tool}. `).join(""));

    const terminal = events[events.length - 1];
    expect(terminal?.type).toBe("approval_required");
    if (terminal?.type !== "approval_required") {
      throw new Error("Expected approval_required.");
    }
    expect(CampaignProposalSchema.safeParse(terminal.proposal).success).toBe(true);
    expect(terminal.proposal.id).toBe("proposal-1");
    expect(terminal.proposal.revision).toBe(1);
    expect(terminal.proposal.draft).toEqual(CampaignDraftSchema.parse(SHOE_DRAFT));
    expect(events.some((event) => event.type === "run_completed")).toBe(false);
    expect(events.some((event) => "tool" in event && event.tool === "launch_campaign")).toBe(false);
  });

  it("tolerates null optional chunk fields and late tool-call metadata", async () => {
    const briefArgs = canonicalToolArgs("analyze_brief", SHOE_DRAFT);
    const midpoint = Math.floor(briefArgs.length / 2);
    const factories: Array<() => Response> = [
      () =>
        makeSseResponse(
          sseText([
            { choices: null },
            { choices: [{ delta: null }, { delta: { content: null, tool_calls: null } }] },
            { choices: [{ delta: { content: "Checking inputs. " } }] },
            {
              choices: [
                {
                  delta: {
                    tool_calls: [{ index: 0, id: null, type: null, function: null }],
                  },
                },
              ],
            },
            {
              choices: [
                {
                  delta: {
                    tool_calls: [
                      { index: 0, id: "", function: { name: "analyze_brief", arguments: "" } },
                    ],
                  },
                },
              ],
            },
            {
              choices: [
                {
                  delta: {
                    tool_calls: [
                      {
                        index: 0,
                        function: { name: null, arguments: briefArgs.slice(0, midpoint) },
                      },
                    ],
                  },
                },
              ],
            },
            {
              choices: [
                {
                  delta: {
                    tool_calls: [
                      { index: 0, function: { arguments: briefArgs.slice(midpoint) } },
                    ],
                  },
                },
              ],
            },
          ]),
        ),
      ...LIVE_TOOLS.slice(1).map(
        (tool) => () => makeRoundResponse(tool, SHOE_DRAFT, { content: [] }),
      ),
    ];
    const { fetch } = scriptedFetch(factories);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    const narrative = events
      .filter((event): event is Extract<AgentEvent, { type: "text_delta" }> => event.type === "text_delta")
      .map((event) => event.delta)
      .join("");
    expect(narrative).toBe("Checking inputs. ");
    expect(events.filter((event) => event.type === "tool_succeeded")).toHaveLength(4);
    expect(events[events.length - 1]?.type).toBe("approval_required");
  });

  it("keeps tool parameter JSON schemas aligned with the Zod contracts", () => {
    expect(Object.keys(DRAFTING_TOOL_JSON_SCHEMAS)).toEqual([...LIVE_TOOLS]);
    expect(DRAFTING_TOOL_JSON_SCHEMAS.analyze_brief.required).toEqual([
      "product",
      "objective",
      "market",
      "budget",
      "durationDays",
      "keyMessage",
      "assumptions",
    ]);
    expect(DRAFTING_TOOL_JSON_SCHEMAS.suggest_audience.required).toEqual([
      "name",
      "summary",
      "ageMin",
      "ageMax",
      "locations",
      "interests",
      "segments",
      "estimatedReachMin",
      "estimatedReachMax",
    ]);
    expect(DRAFTING_TOOL_JSON_SCHEMAS.plan_budget.required).toEqual([
      "currency",
      "totalMinor",
      "lines",
    ]);
    expect(DRAFTING_TOOL_JSON_SCHEMAS.draft_creatives.required).toEqual(["variants"]);
    expect(
      DRAFTING_TOOL_JSON_SCHEMAS.draft_creatives.properties.variants.minItems,
    ).toBe(3);
    expect(
      DRAFTING_TOOL_JSON_SCHEMAS.draft_creatives.properties.variants.maxItems,
    ).toBe(3);
  });

  it("resumes retry at the failed tool with completedDraft context and the same stepId", async () => {
    const factories: Array<() => Response> = [
      () => makeRoundResponse("analyze_brief", SHOE_DRAFT, { content: [] }),
      () =>
        makeSseResponse(
          sseText(
            toolCallPayloads("suggest_audience", canonicalToolArgs("suggest_audience", SHOE_DRAFT), {
              name: "plan_budget",
            }),
          ),
        ),
      () => makeRoundResponse("suggest_audience", SHOE_DRAFT, { content: [] }),
      () => makeRoundResponse("plan_budget", SHOE_DRAFT, { content: [] }),
      () => makeRoundResponse("draft_creatives", SHOE_DRAFT, { content: [] }),
    ];
    const { fetch, calls } = scriptedFetch(factories);
    const agent = makeAgent(fetch);

    const first = await collectEvents(agent, { type: "start", goal: GOAL });
    const failure = await collectFailure(first);
    expect(failure.failedStep).toMatchObject({
      stepId: "suggest_audience",
      tool: "suggest_audience",
      attempt: 1,
      error: expect.objectContaining({
        code: "INVALID_TOOL_ARGUMENTS",
        retryable: true,
      }),
    });
    expect(first.at(-2)).toMatchObject({
      type: "tool_failed",
      stepId: "suggest_audience",
      tool: "suggest_audience",
      attempt: 1,
    });
    if (!failure.failedStep) {
      throw new Error("Expected failedStep.");
    }
    const completedDraft: PartialCampaignDraft = { brief: SHOE_DRAFT.brief };
    const retryRequest: AgentRequest = {
      type: "retry_step",
      goal: GOAL,
      failedStep: failure.failedStep,
      completedDraft,
    };

    const retried = await collectEvents(agent, retryRequest);
    for (const event of retried) {
      expect(AgentEventSchema.safeParse(event).success).toBe(true);
    }
    expect(retried[0]).toEqual({ type: "run_started", goal: GOAL });
    expect(calls).toHaveLength(5);
    expect(calls.slice(2).map((call) => parseBody(call).tool_choice)).toEqual(
      ["suggest_audience", "plan_budget", "draft_creatives"].map((name) => ({
        type: "function",
        function: { name },
      })),
    );

    const retryMessages = messagesOf(calls[2]!);
    expect(
      retryMessages.some(
        (message) =>
          message.role === "tool" &&
          typeof message.content === "string" &&
          message.content.includes("Aero Ridge trail running shoe"),
      ),
    ).toBe(true);
    expect(
      retryMessages.some(
        (message) =>
          message.role === "assistant" &&
          JSON.stringify(message.tool_calls).includes("call_analyze_brief_context"),
      ),
    ).toBe(true);

    expect(
      retried
        .filter((event) => event.type === "tool_pending")
        .map((event) => [event.tool, event.stepId]),
    ).toEqual([
      ["suggest_audience", "suggest_audience"],
      ["plan_budget", "plan_budget"],
      ["draft_creatives", "draft_creatives"],
    ]);
    const terminal = retried[retried.length - 1];
    expect(terminal?.type).toBe("approval_required");
    if (terminal?.type !== "approval_required") {
      throw new Error("Expected approval_required.");
    }
    expect(terminal.proposal.draft.brief).toEqual(SHOE_DRAFT.brief);
  });

  it("rejects invalid JSON, wrong tools, malformed streams, and missing fields safely", async () => {
    const scenarios: Array<{ label: string; factory: () => Response }> = [
      {
        label: "invalid JSON arguments",
        factory: () =>
          makeSseResponse(sseText(toolCallPayloads("analyze_brief", "{not-json"))),
      },
      {
        label: "wrong tool name",
        factory: () =>
          makeSseResponse(
            sseText(
              toolCallPayloads("analyze_brief", canonicalToolArgs("analyze_brief", SHOE_DRAFT), {
                name: "suggest_audience",
              }),
            ),
          ),
      },
      {
        label: "missing fields",
        factory: () =>
          makeSseResponse(
            sseText(toolCallPayloads("analyze_brief", JSON.stringify({ product: "X" }))),
          ),
      },
      {
        label: "schema violation",
        factory: () =>
          makeSseResponse(
            sseText(
              toolCallPayloads(
                "analyze_brief",
                JSON.stringify({ ...SHOE_DRAFT.brief, durationDays: 0 }),
              ),
            ),
          ),
      },
      {
        label: "malformed SSE JSON",
        factory: () => makeSseResponse('data: {"choices": [\n\n'),
      },
      {
        label: "unexpected chunk shape",
        factory: () => makeSseResponse(sseText([{ unexpected: true }])),
      },
      {
        label: "narrative without a tool call",
        factory: () =>
          makeSseResponse(
            sseText([{ choices: [{ delta: { content: "Only narrative, no tool call." } }] }]),
          ),
      },
      {
        label: "multiple tool calls",
        factory: () =>
          makeSseResponse(
            sseText(
              toolCallPayloads("analyze_brief", canonicalToolArgs("analyze_brief", SHOE_DRAFT), {
                extraToolCall: {
                  index: 1,
                  name: "analyze_brief",
                  arguments: canonicalToolArgs("analyze_brief", SHOE_DRAFT),
                },
              }),
            ),
          ),
      },
    ];

    for (const scenario of scenarios) {
      const { fetch } = scriptedFetch([scenario.factory]);
      const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
      const failure = await collectFailure(events);
      expect(failure, scenario.label).toMatchObject({
        error: {
          code: "INVALID_TOOL_ARGUMENTS",
          retryable: true,
        },
        failedStep: {
          stepId: "analyze_brief",
          tool: "analyze_brief",
          attempt: 1,
        },
      });
      expect(
        events.some((event) => event.type === "tool_succeeded"),
        scenario.label,
      ).toBe(false);
      expect(
        events.some((event) => event.type === "approval_required"),
        scenario.label,
      ).toBe(false);
      expect(events[events.length - 2]?.type).toBe("tool_failed");
      expect(AgentErrorSchema.safeParse(failure.error).success).toBe(true);
      expect(JSON.stringify(events)).not.toContain(LIVE_TEST_CONFIG.apiKey);
    }
  });

  it("rejects cross-field violations for shares, budget sums, and brief consistency", async () => {
    const failedStep: FailedStep = {
      stepId: "plan_budget",
      tool: "plan_budget",
      attempt: 1,
      error: createAgentError("TOOL_FAILED"),
    };
    const scenarios: Array<{
      label: string;
      tool: LiveTool;
      args: unknown;
      completedDraft: PartialCampaignDraft;
    }> = [
      {
        label: "audience shares do not sum to 100",
        tool: "suggest_audience",
        args: {
          ...SHOE_DRAFT.audience,
          segments: SHOE_DRAFT.audience.segments.map((segment) => ({
            ...segment,
            sharePercent: 30,
          })),
        },
        completedDraft: { brief: SHOE_DRAFT.brief },
      },
      {
        label: "budget lines do not sum to total",
        tool: "plan_budget",
        args: {
          ...SHOE_DRAFT.budget,
          lines: SHOE_DRAFT.budget.lines.map((line, index) =>
            index === 0 ? { ...line, amountMinor: line.amountMinor + 1 } : line,
          ),
        },
        completedDraft: { brief: SHOE_DRAFT.brief, audience: SHOE_DRAFT.audience },
      },
      {
        label: "budget currency differs from brief",
        tool: "plan_budget",
        args: { ...SHOE_DRAFT.budget, currency: "USD" },
        completedDraft: { brief: SHOE_DRAFT.brief, audience: SHOE_DRAFT.audience },
      },
      {
        label: "budget total differs from brief",
        tool: "plan_budget",
        args: {
          ...SHOE_DRAFT.budget,
          totalMinor: SHOE_DRAFT.budget.totalMinor + 1000,
          lines: SHOE_DRAFT.budget.lines.map((line, index) =>
            index === 0 ? { ...line, amountMinor: line.amountMinor + 1000 } : line,
          ),
        },
        completedDraft: { brief: SHOE_DRAFT.brief, audience: SHOE_DRAFT.audience },
      },
    ];

    for (const scenario of scenarios) {
      const responseText = sseText(
        toolCallPayloads(scenario.tool, JSON.stringify(scenario.args)),
      );
      const { fetch } = scriptedFetch([() => makeSseResponse(responseText)]);
      const request: AgentRequest = {
        type: "retry_step",
        goal: GOAL,
        failedStep: {
          ...failedStep,
          stepId: scenario.tool,
          tool: scenario.tool,
        },
        completedDraft: scenario.completedDraft,
      };
      const events = await collectEvents(makeAgent(fetch), request);
      const failure = await collectFailure(events);
      expect(failure, scenario.label).toMatchObject({
        error: {
          code: "INVALID_TOOL_ARGUMENTS",
          retryable: true,
        },
        failedStep: {
          tool: scenario.tool,
          attempt: 2,
        },
      });
      expect(events.some((event) => event.type === "tool_succeeded")).toBe(false);
    }
  });
});

describe("OpenAICompatibleAgent error mapping", () => {
  it.each([
    [401, "AUTH_FAILED", false],
    [403, "AUTH_FAILED", false],
    [429, "RATE_LIMITED", true],
    [400, "BAD_REQUEST", false],
    [404, "BAD_REQUEST", false],
    [500, "UNKNOWN", false],
  ] as const)("maps HTTP %i to %s", async (status, code, retryable) => {
    const secretBody = `raw provider body with ${LIVE_TEST_CONFIG.apiKey}`;
    const { fetch } = scriptedFetch([() => new Response(secretBody, { status })]);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    const failure = await collectFailure(events);
    expect(failure.error).toMatchObject({ code, retryable });
    expect(failure.failedStep).toMatchObject({
      stepId: "analyze_brief",
      tool: "analyze_brief",
      attempt: 1,
      error: { code, retryable },
    });
    expect(JSON.stringify(events)).not.toContain(secretBody);
    expect(JSON.stringify(events)).not.toContain(LIVE_TEST_CONFIG.apiKey);
  });

  it("maps fetch rejections to sanitized NETWORK_ERROR mentioning CORS", async () => {
    const internalMessage = `connect failed with ${LIVE_TEST_CONFIG.apiKey}`;
    const fetchImpl: FetchLike = async () => {
      throw new TypeError(internalMessage);
    };
    const events = await collectEvents(makeAgent(fetchImpl), { type: "start", goal: GOAL });
    const failure = await collectFailure(events);
    expect(failure.error).toMatchObject({
      code: "NETWORK_ERROR",
      retryable: true,
    });
    expect(failure.error.message).toMatch(/CORS/i);
    expect(JSON.stringify(events)).not.toContain(internalMessage);
    expect(JSON.stringify(events)).not.toContain(LIVE_TEST_CONFIG.apiKey);
  });

  it("maps a broken response stream to sanitized NETWORK_ERROR without losing streamed text", async () => {
    const internalMessage = `stream broke with ${LIVE_TEST_CONFIG.apiKey}`;
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(
            new TextEncoder().encode(
              sseEvent({ choices: [{ delta: { content: "Partial thought." } }] }),
            ),
          );
          return;
        }
        controller.error(new Error(internalMessage));
      },
    });
    const fetchImpl: FetchLike = async () =>
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    const events = await collectEvents(makeAgent(fetchImpl), { type: "start", goal: GOAL });
    expect(events.some((event) => event.type === "text_delta")).toBe(true);
    const failure = await collectFailure(events);
    expect(failure.error).toMatchObject({ code: "NETWORK_ERROR", retryable: true });
    expect(failure.error.message).toMatch(/CORS/i);
    expect(JSON.stringify(events)).not.toContain(internalMessage);
    expect(JSON.stringify(events)).not.toContain(LIVE_TEST_CONFIG.apiKey);
  });

  it("fails safely when a 200 response has no body", async () => {
    const fetchImpl: FetchLike = async () =>
      ({ ok: true, status: 200, body: null }) as Response;
    const events = await collectEvents(makeAgent(fetchImpl), { type: "start", goal: GOAL });
    const failure = await collectFailure(events);
    expect(failure.error).toMatchObject({
      code: "INVALID_TOOL_ARGUMENTS",
      retryable: true,
    });
  });
});

describe("OpenAICompatibleAgent abort handling", () => {
  it("throws AbortError before emitting or fetching when already aborted", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    const controller = new AbortController();
    controller.abort();
    const events: AgentEvent[] = [];
    const consumption = (async () => {
      for await (const event of makeAgent(fetchImpl).stream(
        { type: "start", goal: GOAL },
        { signal: controller.signal },
      )) {
        events.push(event);
      }
    })();
    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(events).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("aborts a pending fetch without emitting a terminal event", async () => {
    const controller = new AbortController();
    const fetchImpl: FetchLike = async (_url, init) => {
      controller.abort();
      expect(init.signal).toBe(controller.signal);
      throw new DOMException("aborted", "AbortError");
    };
    const events: AgentEvent[] = [];
    const consumption = (async () => {
      for await (const event of makeAgent(fetchImpl).stream(
        { type: "start", goal: GOAL },
        { signal: controller.signal },
      )) {
        events.push(event);
      }
    })();
    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(events.map((event) => event.type)).toEqual([
      "run_started",
      "tool_pending",
      "tool_running",
    ]);
  });

  it("aborts a pending SSE reader promptly and emits no terminal event", async () => {
    const controller = new AbortController();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(new TextEncoder().encode(sseEvent({ choices: [{ delta: { content: "Hello" } }] })));
      },
      cancel() {
        cancelled = true;
      },
    });
    const fetchImpl: FetchLike = async () =>
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    const events: AgentEvent[] = [];
    const consumption = (async () => {
      for await (const event of makeAgent(fetchImpl).stream(
        { type: "start", goal: GOAL },
        { signal: controller.signal },
      )) {
        events.push(event);
        if (event.type === "text_delta") {
          controller.abort();
        }
      }
    })();
    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(cancelled).toBe(true);
    expect(events.some((event) => event.type === "text_delta")).toBe(true);
    expect(
      events.some(
        (event) =>
          event.type === "approval_required" ||
          event.type === "run_completed" ||
          event.type === "run_failed",
      ),
    ).toBe(false);
  });
});

describe("OpenAICompatibleAgent limits", () => {
  it("caps streamed narrative at 8,000 characters across the whole stream", async () => {
    const factories = LIVE_TOOLS.map(
      (tool) => () =>
        makeRoundResponse(tool, SHOE_DRAFT, {
          content: ["a".repeat(5000), "b".repeat(5000)],
          fragmentSize: 200,
        }),
    );
    const { fetch } = scriptedFetch(factories);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    const textDeltas = events.filter(
      (event): event is Extract<AgentEvent, { type: "text_delta" }> => event.type === "text_delta",
    );
    const total = textDeltas.reduce((sum, event) => sum + event.delta.length, 0);
    expect(total).toBe(MAX_NARRATIVE_CHARS);
    expect(textDeltas.every((event) => event.delta.length <= 8000)).toBe(true);
    for (const event of events) {
      expect(AgentEventSchema.safeParse(event).success).toBe(true);
    }
    expect(events[events.length - 1]?.type).toBe("approval_required");
  });

  it("caps streamed tool arguments at 32,000 characters with a retryable safe failure", async () => {
    const oversizedArguments = "x".repeat(MAX_TOOL_ARGUMENT_CHARS + 1000);
    const payloads = toolCallPayloads("analyze_brief", oversizedArguments, {
      fragmentSize: 1000,
    });
    const { fetch } = scriptedFetch([() => makeSseResponse(sseText(payloads))]);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    const failure = await collectFailure(events);
    expect(failure.error).toMatchObject({
      code: "INVALID_TOOL_ARGUMENTS",
      retryable: true,
    });
    expect(failure.error.message).toMatch(/too large/i);
    expect(events.some((event) => event.type === "tool_succeeded")).toBe(false);
  });

  it("caps tool arguments across the whole stream, not just each round", async () => {
    const factories = LIVE_TOOLS.map((tool) => () => {
      const padded = `${" ".repeat(11000)}${canonicalToolArgs(tool, SHOE_DRAFT)}`;
      return makeSseResponse(
        sseText(toolCallPayloads(tool, padded, { fragmentSize: 500 })),
      );
    });
    const { fetch, calls } = scriptedFetch(factories);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    const failure = await collectFailure(events);
    expect(calls).toHaveLength(3);
    expect(events.filter((event) => event.type === "tool_succeeded")).toHaveLength(2);
    expect(failure).toMatchObject({
      error: {
        code: "INVALID_TOOL_ARGUMENTS",
        retryable: true,
      },
      failedStep: {
        stepId: "plan_budget",
        tool: "plan_budget",
        attempt: 1,
      },
    });
    expect(failure.error.message).toMatch(/too large/i);
  });

  it("never starts a fifth round or asks the model to launch", async () => {
    const factories = happyFactories(SHOE_DRAFT, { content: false });
    const { fetch, calls } = scriptedFetch(factories);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    expect(calls).toHaveLength(4);
    expect(events.filter((event) => event.type === "tool_pending")).toHaveLength(4);
    expect(events[events.length - 1]?.type).toBe("approval_required");
  });
});

describe("OpenAICompatibleAgent local decisions", () => {
  it("approves deterministically without network calls and labels the launch simulated", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    const baseProposal = createProposal(SHOE_DRAFT);
    const editedProposal: CampaignProposal = {
      ...baseProposal,
      revision: 2,
      draft: {
        ...baseProposal.draft,
        brief: {
          ...baseProposal.draft.brief,
          product: "Edited trail shoe",
          market: "Austria",
          budget: {
            ...baseProposal.draft.brief.budget,
            amountMinor: baseProposal.draft.brief.budget.amountMinor + 1000,
          },
        },
        budget: {
          ...baseProposal.draft.budget,
          totalMinor: baseProposal.draft.budget.totalMinor + 1000,
          lines: baseProposal.draft.budget.lines.map((line, index) =>
            index === 0 ? { ...line, amountMinor: line.amountMinor + 1000 } : line,
          ),
        },
      },
    };
    const events = await collectEvents(makeAgent(fetchImpl), {
      type: "approve",
      goal: GOAL,
      proposal: editedProposal,
      edited: true,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    for (const event of events) {
      expect(AgentEventSchema.safeParse(event).success).toBe(true);
    }
    expect(events[0]).toEqual({ type: "run_started", goal: GOAL });
    expect(events[1]).toEqual({
      type: "tool_running",
      stepId: "launch_campaign",
      tool: "launch_campaign",
    });
    const success = events.find((event) => event.type === "tool_succeeded");
    expect(success?.type).toBe("tool_succeeded");
    if (success?.type !== "tool_succeeded" || success.tool !== "launch_campaign") {
      throw new Error("Expected launch_campaign tool_succeeded.");
    }
    expect(LaunchConfirmationSchema.safeParse(success.result).success).toBe(true);
    expect(success.result).toMatchObject({
      campaignId: "cmp_live_001",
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
    expect(
      events
        .filter((event): event is Extract<AgentEvent, { type: "text_delta" }> => event.type === "text_delta")
        .map((event) => event.delta)
        .join(""),
    ).toMatch(/simulated/i);
    expect(events[events.length - 1]).toEqual({ type: "run_completed", outcome: "launched" });
  });

  it("refuses to launch an invalid proposal", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    const proposal = createProposal(SHOE_DRAFT);
    const invalid: CampaignProposal = {
      ...proposal,
      draft: {
        ...proposal.draft,
        budget: {
          ...proposal.draft.budget,
          lines: proposal.draft.budget.lines.map((line, index) =>
            index === 0 ? { ...line, amountMinor: 1 } : line,
          ),
        },
      },
    };
    const events = await collectEvents(makeAgent(fetchImpl), {
      type: "approve",
      goal: GOAL,
      proposal: invalid,
      edited: false,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(events[0]).toEqual({ type: "run_started", goal: GOAL });
    expect(events[1]).toMatchObject({
      type: "run_failed",
      error: expect.objectContaining({ code: "BAD_REQUEST", retryable: false }),
      failedStep: null,
    });
    expect(events.some((event) => event.type === "tool_running")).toBe(false);
    expect(events.some((event) => event.type === "tool_succeeded")).toBe(false);
    expect(events.some((event) => event.type === "run_completed")).toBe(false);
  });

  it("rejects locally without network calls or launch events", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    const proposal = createProposal(SHOE_DRAFT);
    const events = await collectEvents(makeAgent(fetchImpl), {
      type: "reject",
      goal: GOAL,
      proposal,
      edited: false,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(events[0]).toEqual({ type: "run_started", goal: GOAL });
    expect(events.some((event) => event.type === "text_delta")).toBe(true);
    expect(events.some((event) => event.type.startsWith("tool_"))).toBe(false);
    expect(events.some((event) => event.type === "approval_required")).toBe(false);
    expect(events[events.length - 1]).toEqual({ type: "run_completed", outcome: "rejected" });
  });
});

describe("OpenAICompatibleAgent security boundaries", () => {
  it("sends the key only in the request header to the configured endpoint and never logs it", async () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "info").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "debug").mockImplementation(() => {}),
    ];
    const { fetch, calls } = scriptedFetch(happyFactories());
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });

    expect(calls).toHaveLength(4);
    for (const call of calls) {
      const url = new URL(call.url);
      expect(url.origin).toBe("https://api.example.com");
      expect(url.pathname).toBe("/v1/chat/completions");
      expect(url.search).toBe("");
      expect(url.username).toBe("");
      expect(url.password).toBe("");
      expect(String(call.init.body)).not.toContain(LIVE_TEST_CONFIG.apiKey);
      expect(Object.values(call.init.headers as Record<string, string>)).toContain(
        `Bearer ${LIVE_TEST_CONFIG.apiKey}`,
      );
    }
    expect(JSON.stringify(events)).not.toContain(LIVE_TEST_CONFIG.apiKey);
    expect(JSON.stringify(events)).not.toContain("sk-test-secret-key");
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it("decodes UTF-8 split across byte chunks and completes the full pipeline", async () => {
    const factories = LIVE_TOOLS.map((tool) => () => {
      const payloads = toolCallPayloads(tool, canonicalToolArgs(tool, SHOE_DRAFT), {
        content: [`Café ☕ — 東京 ${tool}. `],
        fragmentSize: 11,
      });
      const responseText = sseText(payloads);
      const bytes = new TextEncoder().encode(responseText);
      const stream = makeByteStream(responseText, { chunkSize: 2 });
      expect(bytes.length).toBeGreaterThan(10);
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });
    const { fetch } = scriptedFetch(factories);
    const events = await collectEvents(makeAgent(fetch), { type: "start", goal: GOAL });
    const narrative = events
      .filter((event): event is Extract<AgentEvent, { type: "text_delta" }> => event.type === "text_delta")
      .map((event) => event.delta)
      .join("");
    for (const tool of LIVE_TOOLS) {
      expect(narrative).toContain(`Café ☕ — 東京 ${tool}. `);
    }
    expect(events[events.length - 1]?.type).toBe("approval_required");
  });
});
