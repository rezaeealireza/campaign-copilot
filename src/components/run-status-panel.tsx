"use client";

import { AlertIcon, RetryIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TOOL_TITLES } from "@/lib/campaign/format";
import type { RunState } from "@/lib/state/run-machine";

export interface RunStatusPanelProps {
  state: RunState;
  onRetry: () => void;
  onStartOver: () => void;
}

/**
 * Inline recovery and stopped panels for the activity column. These states
 * deliberately do not render the bottom approval dock; campaign decisions stay
 * in the dock only while a saved proposal is actually being decided.
 */
export function RunStatusPanel({ state, onRetry, onStartOver }: RunStatusPanelProps) {
  if (state.status === "step_failed") {
    const failedStep = state.failedStep;
    const retryable = failedStep?.error.retryable === true;
    const errorMessage =
      failedStep?.error.message ??
      state.error?.message ??
      "The step could not be completed. Start over to try again.";

    return (
      <section
        aria-labelledby="error-heading"
        data-testid="run-status-panel"
        className="border-l-4 border-danger bg-danger-soft px-4 py-3.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="danger">
            <AlertIcon className="size-3" />
            Step failed
          </Badge>
          {failedStep ? (
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
              Attempt {failedStep.attempt}
              {retryable ? " · retryable" : " · start over required"}
            </span>
          ) : null}
        </div>
        <h3
          id="error-heading"
          tabIndex={-1}
          className="mt-2 font-display text-lg font-semibold tracking-[-0.015em] text-ink focus:outline-none"
        >
          {failedStep ? `${TOOL_TITLES[failedStep.tool]} could not finish.` : "A step failed."}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-ink">{errorMessage}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {retryable ? (
            <Button id="retry-step-button" variant="primary" onClick={onRetry}>
              <RetryIcon className="size-4" />
              Retry step
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onStartOver}>
            Start over
          </Button>
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section
        aria-labelledby="error-heading"
        data-testid="run-status-panel"
        className="border-l-4 border-danger bg-danger-soft px-4 py-3.5"
      >
        <Badge tone="danger">
          <AlertIcon className="size-3" />
          Run failed
        </Badge>
        <h3
          id="error-heading"
          tabIndex={-1}
          className="mt-2 font-display text-lg font-semibold tracking-[-0.015em] text-ink focus:outline-none"
        >
          The run could not finish.
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-ink">
          {state.error?.message ?? "Something went wrong. Start over to try again."}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={onStartOver}>
            Start over
          </Button>
        </div>
      </section>
    );
  }

  if (state.status === "stopped") {
    return (
      <section
        aria-labelledby="outcome-heading"
        data-testid="run-status-panel"
        className="border-l-4 border-warning bg-warning-soft px-4 py-3.5"
      >
        <Badge tone="warning">Stopped</Badge>
        <h3
          id="outcome-heading"
          tabIndex={-1}
          className="mt-2 font-display text-lg font-semibold tracking-[-0.015em] text-ink focus:outline-none"
        >
          Generation stopped.
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-ink">
          The run was stopped before approval. Completed cards stay visible as a read-only
          preview, and nothing was launched.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={onStartOver}>
            Start over
          </Button>
        </div>
      </section>
    );
  }

  return null;
}
