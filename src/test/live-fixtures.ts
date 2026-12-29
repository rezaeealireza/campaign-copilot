import type { CampaignDraft } from "@/lib/agent";

export const LIVE_TEST_CONFIG = {
  baseUrl: "https://api.example.com/v1",
  model: "demo-model",
  apiKey: "sk-test-secret-key-12345",
} as const;

export const LIVE_TOOLS = [
  "analyze_brief",
  "suggest_audience",
  "plan_budget",
  "draft_creatives",
] as const;

export type LiveTool = (typeof LIVE_TOOLS)[number];

export function canonicalToolArgs(tool: LiveTool, draft: CampaignDraft): string {
  switch (tool) {
    case "analyze_brief":
      return JSON.stringify(draft.brief);
    case "suggest_audience":
      return JSON.stringify(draft.audience);
    case "plan_budget":
      return JSON.stringify(draft.budget);
    case "draft_creatives":
      return JSON.stringify(draft.creatives);
  }
}

function splitEvery(value: string, size: number): string[] {
  if (value.length === 0) {
    return [""];
  }
  const chunks: string[] = [];
  for (let index = 0; index < value.length; index += size) {
    chunks.push(value.slice(index, index + size));
  }
  return chunks;
}

export interface ToolCallPayloadOptions {
  /** Name sent in the function tool call; defaults to the expected tool. */
  name?: string;
  id?: string;
  content?: readonly string[];
  fragmentSize?: number;
  /** Extra tool calls sent alongside the primary call. */
  extraToolCall?: { index: number; name: string; arguments: string };
}

export function toolCallPayloads(
  tool: string,
  args: string,
  options: ToolCallPayloadOptions = {},
): unknown[] {
  const payloads: unknown[] = [];
  for (const content of options.content ?? []) {
    payloads.push({ choices: [{ delta: { content } }] });
  }
  const fragments = splitEvery(args, options.fragmentSize ?? 64);
  const firstArguments = fragments[0] ?? "";
  const toolCalls: unknown[] = [
    {
      index: 0,
      id: options.id ?? `call_${tool}`,
      type: "function",
      function: {
        name: options.name ?? tool,
        arguments: firstArguments,
      },
    },
  ];
  if (options.extraToolCall) {
    toolCalls.push({
      index: options.extraToolCall.index,
      id: `call_extra_${options.extraToolCall.index}`,
      type: "function",
      function: {
        name: options.extraToolCall.name,
        arguments: options.extraToolCall.arguments,
      },
    });
  }
  payloads.push({ choices: [{ delta: { tool_calls: toolCalls } }] });
  for (const fragment of fragments.slice(1)) {
    payloads.push({
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                function: { arguments: fragment },
              },
            ],
          },
        },
      ],
    });
  }
  return payloads;
}

export function canonicalRoundPayloads(
  tool: LiveTool,
  draft: CampaignDraft,
  options: ToolCallPayloadOptions = {},
): unknown[] {
  return toolCallPayloads(tool, canonicalToolArgs(tool, draft), options);
}

export function sseEvent(payload: unknown): string {
  const data = typeof payload === "string" ? payload : JSON.stringify(payload);
  return `data: ${data}\n\n`;
}

export function sseText(payloads: readonly unknown[], options: { done?: boolean } = {}): string {
  let text = payloads.map((payload) => sseEvent(payload)).join("");
  if (options.done !== false) {
    text += "data: [DONE]\n\n";
  }
  return text;
}

/** Build a stream that emits the encoded text in fixed-size byte chunks. */
export function makeByteStream(
  text: string,
  options: { chunkSize?: number; keepOpen?: boolean; onCancel?: () => void } = {},
): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = options.chunkSize ?? bytes.length;
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) {
        if (options.keepOpen) {
          return new Promise<void>(() => {});
        }
        controller.close();
        return;
      }
      const end = Math.min(offset + chunkSize, bytes.length);
      controller.enqueue(bytes.slice(offset, end));
      offset = end;
    },
    cancel() {
      options.onCancel?.();
    },
  });
}

export function makeSseResponse(
  text: string,
  options: { status?: number; chunkSize?: number; keepOpen?: boolean; onCancel?: () => void } = {},
): Response {
  const status = options.status ?? 200;
  const body = makeByteStream(text, options);
  if (status === 204 || status === 205 || status === 304) {
    return new Response(null, { status });
  }
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/event-stream" },
  });
}

export function makeRoundResponse(
  tool: LiveTool,
  draft: CampaignDraft,
  options: ToolCallPayloadOptions & { chunkSize?: number } = {},
): Response {
  const payloads = canonicalRoundPayloads(tool, draft, options);
  return makeSseResponse(sseText(payloads), { chunkSize: options.chunkSize });
}
