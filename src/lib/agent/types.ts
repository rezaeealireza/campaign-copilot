import type { AgentEvent, AgentRequest } from "./schemas";

export interface AgentStreamOptions {
  signal?: AbortSignal;
}

export interface AgentClient {
  readonly kind: "mock" | "openai-compatible";
  stream(request: AgentRequest, options?: AgentStreamOptions): AsyncIterable<AgentEvent>;
}

export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface MockAgentOptions {
  sleep?: SleepFn;
}

export interface LiveModelConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export type AgentMode = "demo" | "live";

export type AgentModeSelection =
  | { mode: "demo" }
  | { mode: "live"; config: LiveModelConfig };

export type LiveModelConfigField = "baseUrl" | "model" | "apiKey";

export type LiveModelConfigErrors = Partial<Record<LiveModelConfigField, string>>;

export type LiveModelConfigValidation =
  | { ok: true; config: LiveModelConfig }
  | { ok: false; errors: LiveModelConfigErrors };

/**
 * Browser fetch signature used by the live adapter. Narrowing the input to a
 * string keeps scripted test doubles simple while still matching `fetch`.
 */
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface OpenAICompatibleAgentOptions extends LiveModelConfig {
  /** Injectable for tests; production uses the platform fetch. */
  fetch?: FetchLike;
}

/**
 * `createAgentClient` is the single construction point for both adapters.
 * The live variant holds its configuration only in memory.
 */
export type AgentClientConfig =
  | { mode: "mock"; sleep?: SleepFn }
  | ({ mode: "openai-compatible"; fetch?: FetchLike } & LiveModelConfig);
