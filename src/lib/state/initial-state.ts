import type { RunState } from "./run-machine";

export function createInitialRunState(goalInput = ""): RunState {
  return {
    status: "idle",
    goalInput,
    goal: null,
    activeRequest: null,
    streamToken: null,
    messages: [],
    steps: [],
    draft: {},
    proposal: null,
    editBuffer: null,
    edited: false,
    failedStep: null,
    error: null,
    launchResult: null,
  };
}
