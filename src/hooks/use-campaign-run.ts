"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import {
  createAgentClient,
  createAgentError,
  type AgentClient,
  type AgentEvent,
  type AgentMode,
  type AgentModeSelection,
  type AgentRequest,
  type FetchLike,
  type LiveModelConfig,
  type SleepFn,
} from "@/lib/agent";
import { createInitialRunState } from "@/lib/state/initial-state";
import {
  runReducer,
  type EditorUpdate,
  type RunState,
  type RunStatus,
} from "@/lib/state/run-machine";
import { canApprove, canRetryFailedStep, canStartOver, isDrafting } from "@/lib/state/selectors";

export interface UseCampaignRunOptions {
  /** Fixed client override for tests; when set, mode selections do not swap clients. */
  client?: AgentClient;
  /** Injectable delay function for Demo-mode tests. */
  sleep?: SleepFn;
  /** Injectable fetch for live-adapter tests; production uses platform fetch. */
  fetch?: FetchLike;
}

export interface CampaignRun {
  state: RunState;
  mode: AgentMode;
  liveConfig: LiveModelConfig | null;
  applyModeSelection: (selection: AgentModeSelection) => void;
  setGoalInput: (value: string) => void;
  submitGoal: () => boolean;
  runExample: (goal: string) => void;
  stopGeneration: () => void;
  retryStep: () => void;
  startOver: () => void;
  editProposal: () => void;
  updateEditor: (update: EditorUpdate) => void;
  resetEdits: () => void;
  discardEdits: () => void;
  saveEdits: () => void;
  approve: () => void;
  reject: () => void;
}

interface ActiveStream {
  token: number;
  controller: AbortController;
}

function isTerminalEvent(event: AgentEvent): boolean {
  return (
    event.type === "approval_required" ||
    event.type === "run_completed" ||
    event.type === "run_failed"
  );
}

function focusElementById(id: string): void {
  const element = document.getElementById(id);
  if (element instanceof HTMLElement) {
    element.focus();
  }
}

export function useCampaignRun(options: UseCampaignRunOptions = {}): CampaignRun {
  const { client: injectedClient, sleep, fetch: fetchImpl } = options;
  const [mode, setMode] = useState<AgentMode>("demo");
  const [liveConfig, setLiveConfig] = useState<LiveModelConfig | null>(null);
  const client = useMemo<AgentClient>(() => {
    if (injectedClient) {
      return injectedClient;
    }
    if (mode === "live" && liveConfig) {
      return createAgentClient({
        mode: "openai-compatible",
        ...liveConfig,
        fetch: fetchImpl,
      });
    }
    return createAgentClient({ mode: "mock", sleep });
  }, [fetchImpl, injectedClient, liveConfig, mode, sleep]);
  const [state, dispatch] = useReducer(runReducer, undefined, () =>
    createInitialRunState(),
  );
  const activeStreamRef = useRef<ActiveStream | null>(null);
  const tokenCounterRef = useRef(0);
  const previousStatusRef = useRef<RunStatus>("idle");
  const previousRequestRef = useRef<AgentRequest["type"] | null>(null);

  const abortActiveStream = useCallback(() => {
    const active = activeStreamRef.current;
    activeStreamRef.current = null;
    active?.controller.abort();
  }, []);

  /**
   * Single stream runner: creates the AbortController, tags every dispatched
   * event with the stream token, ignores stale/aborted output, and converts
   * abnormal exhaustion or thrown errors into safe fatal run errors.
   */
  const runStream = useCallback(
    (request: AgentRequest, token: number) => {
      abortActiveStream();
      const controller = new AbortController();
      const stream: ActiveStream = { token, controller };
      activeStreamRef.current = stream;

      void (async () => {
        let receivedTerminalEvent = false;
        try {
          for await (const event of client.stream(request, { signal: controller.signal })) {
            if (activeStreamRef.current !== stream || controller.signal.aborted) {
              return;
            }
            dispatch({ type: "AGENT_EVENT", token, event });
            if (isTerminalEvent(event)) {
              receivedTerminalEvent = true;
            }
          }

          if (activeStreamRef.current !== stream || controller.signal.aborted) {
            return;
          }
          if (!receivedTerminalEvent) {
            dispatch({
              type: "AGENT_EVENT",
              token,
              event: {
                type: "run_failed",
                error: createAgentError("UNKNOWN", {
                  message: "The agent stopped unexpectedly. Start over to try again.",
                  retryable: false,
                }),
                failedStep: null,
              },
            });
          }
        } catch {
          if (controller.signal.aborted || activeStreamRef.current !== stream) {
            return;
          }
          dispatch({
            type: "AGENT_EVENT",
            token,
            event: {
              type: "run_failed",
              error: createAgentError("UNKNOWN", {
                message: "The agent stream was interrupted. Start over to try again.",
                retryable: false,
              }),
              failedStep: null,
            },
          });
        } finally {
          if (activeStreamRef.current === stream) {
            activeStreamRef.current = null;
          }
        }
      })();
    },
    [abortActiveStream, client],
  );

  const nextToken = useCallback(() => {
    tokenCounterRef.current += 1;
    return tokenCounterRef.current;
  }, []);

  const applyModeSelection = useCallback(
    (selection: AgentModeSelection) => {
      abortActiveStream();
      dispatch({ type: "RESET_WORKSPACE" });
      if (selection.mode === "demo") {
        setMode("demo");
        setLiveConfig(null);
      } else {
        setLiveConfig(selection.config);
        setMode("live");
      }
    },
    [abortActiveStream],
  );

  const setGoalInput = useCallback((value: string) => {
    dispatch({ type: "SET_GOAL_INPUT", value });
  }, []);

  const submitGoal = useCallback((): boolean => {
    if (state.status !== "idle" || activeStreamRef.current !== null) {
      return false;
    }
    const goal = state.goalInput.trim();
    if (goal.length < 1 || goal.length > 500) {
      return false;
    }
    const token = nextToken();
    dispatch({ type: "SUBMIT_GOAL", token });
    runStream({ type: "start", goal }, token);
    return true;
  }, [nextToken, runStream, state.goalInput, state.status]);

  const runExample = useCallback(
    (rawGoal: string) => {
      if (state.status !== "idle" || activeStreamRef.current !== null) {
        return;
      }
      const goal = rawGoal.trim();
      if (goal.length < 1 || goal.length > 500) {
        return;
      }
      const token = nextToken();
      dispatch({ type: "RUN_EXAMPLE", goal, token });
      runStream({ type: "start", goal }, token);
    },
    [nextToken, runStream, state.status],
  );

  const stopGeneration = useCallback(() => {
    if (!isDrafting(state)) {
      return;
    }
    abortActiveStream();
    dispatch({ type: "STOP_GENERATION" });
  }, [abortActiveStream, state]);

  const retryStep = useCallback(() => {
    if (
      !canRetryFailedStep(state) ||
      state.goal === null ||
      state.failedStep === null ||
      activeStreamRef.current !== null
    ) {
      return;
    }
    const token = nextToken();
    dispatch({ type: "RETRY_STEP", token });
    runStream(
      {
        type: "retry_step",
        goal: state.goal,
        failedStep: state.failedStep,
        completedDraft: state.draft,
      },
      token,
    );
  }, [nextToken, runStream, state]);

  const startOver = useCallback(() => {
    if (!canStartOver(state)) {
      return;
    }
    abortActiveStream();
    dispatch({ type: "START_OVER" });
  }, [abortActiveStream, state]);

  const editProposal = useCallback(() => {
    dispatch({ type: "EDIT_PROPOSAL" });
  }, []);

  const updateEditor = useCallback((update: EditorUpdate) => {
    dispatch({ type: "UPDATE_EDITOR", update });
  }, []);

  const resetEdits = useCallback(() => {
    dispatch({ type: "RESET_EDITS" });
  }, []);

  const discardEdits = useCallback(() => {
    dispatch({ type: "DISCARD_EDITS" });
  }, []);

  const saveEdits = useCallback(() => {
    dispatch({ type: "SAVE_EDITS" });
  }, []);

  const approve = useCallback(() => {
    if (
      !canApprove(state) ||
      state.proposal === null ||
      state.goal === null ||
      activeStreamRef.current !== null
    ) {
      return;
    }
    const token = nextToken();
    dispatch({ type: "APPROVE", token });
    runStream(
      {
        type: "approve",
        goal: state.goal,
        proposal: state.proposal,
        edited: state.edited,
      },
      token,
    );
  }, [nextToken, runStream, state]);

  const reject = useCallback(() => {
    if (
      (state.status !== "awaiting_approval" && state.status !== "editing") ||
      state.proposal === null ||
      state.goal === null ||
      activeStreamRef.current !== null
    ) {
      return;
    }
    const token = nextToken();
    dispatch({ type: "REJECT", token });
    runStream(
      {
        type: "reject",
        goal: state.goal,
        proposal: state.proposal,
        edited: state.edited,
      },
      token,
    );
  }, [nextToken, runStream, state]);

  // Focus moves only on state transitions, never on streamed text deltas.
  useEffect(() => {
    const previousStatus = previousStatusRef.current;
    const previousRequest = previousRequestRef.current;
    previousStatusRef.current = state.status;
    previousRequestRef.current = state.activeRequest;

    if (
      previousStatus === state.status &&
      previousRequest === state.activeRequest
    ) {
      return;
    }

    switch (state.status) {
      case "running":
        focusElementById("activity-heading");
        break;
      case "awaiting_approval":
        if (previousStatus !== "awaiting_approval") {
          focusElementById("approval-dock-heading");
        }
        break;
      case "editing":
        if (previousStatus !== "editing") {
          focusElementById("audience-name-input");
        }
        break;
      case "step_failed":
        if (previousStatus !== "step_failed") {
          if (state.failedStep?.error.retryable) {
            focusElementById("retry-step-button");
          } else {
            focusElementById("error-heading");
          }
        }
        break;
      case "error":
        if (previousStatus !== "error") {
          focusElementById("error-heading");
        }
        break;
      case "launched":
      case "rejected":
      case "stopped":
        if (previousStatus !== state.status) {
          focusElementById("outcome-heading");
        }
        break;
      case "idle":
        if (previousStatus !== "idle") {
          focusElementById("goal-input");
        }
        break;
      case "launching":
      case "rejecting":
        break;
    }
  }, [state.activeRequest, state.failedStep, state.status]);

  // Abort any in-flight stream when the workspace unmounts.
  useEffect(() => {
    return () => {
      abortActiveStream();
    };
  }, [abortActiveStream]);

  return {
    state,
    mode,
    liveConfig,
    applyModeSelection,
    setGoalInput,
    submitGoal,
    runExample,
    stopGeneration,
    retryStep,
    startOver,
    editProposal,
    updateEditor,
    resetEdits,
    discardEdits,
    saveEdits,
    approve,
    reject,
  };
}
