import { MockAgent } from "./mock-agent";
import { OpenAICompatibleAgent } from "./openai-agent";
import type { AgentClient, AgentClientConfig } from "./types";

export * from "./errors";
export * from "./mock-agent";
export * from "./mock-fixtures";
export * from "./openai-agent";
export * from "./schemas";
export * from "./sse";
export * from "./types";

export function createAgentClient(config: AgentClientConfig): AgentClient {
  switch (config.mode) {
    case "mock":
      return new MockAgent({ sleep: config.sleep });
    case "openai-compatible":
      return new OpenAICompatibleAgent({
        baseUrl: config.baseUrl,
        model: config.model,
        apiKey: config.apiKey,
        fetch: config.fetch,
      });
    default: {
      const unreachable: never = config;
      throw new Error(`Unsupported agent mode: ${String(unreachable)}`);
    }
  }
}
