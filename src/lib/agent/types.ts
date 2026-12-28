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

/**
 * Phase 3 supports Demo mode only. Phase 5 extends this union with the
 * in-memory live-model config; `createAgentClient` remains the single
 * construction point for adapters.
 */
export type AgentClientConfig = { mode: "mock"; sleep?: SleepFn };
