import type {
  AgentClient,
  AgentEvent,
  AgentRequest,
  AgentStreamOptions,
  SleepFn,
} from "@/lib/agent";

/** Zero-delay sleep for deterministic tests. */
export const zeroSleep: SleepFn = async () => {};

export async function collectEvents(
  agent: AgentClient,
  request: AgentRequest,
  options?: AgentStreamOptions,
): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const event of agent.stream(request, options)) {
    events.push(event);
  }
  return events;
}
