import { MockAgent } from "./mock-agent";
import type { AgentClient, AgentClientConfig } from "./types";

export * from "./errors";
export * from "./mock-agent";
export * from "./mock-fixtures";
export * from "./schemas";
export * from "./types";

export function createAgentClient(config: AgentClientConfig): AgentClient {
  switch (config.mode) {
    case "mock":
      return new MockAgent({ sleep: config.sleep });
    default: {
      const unreachable: never = config.mode;
      throw new Error(`Unsupported agent mode: ${String(unreachable)}`);
    }
  }
}
