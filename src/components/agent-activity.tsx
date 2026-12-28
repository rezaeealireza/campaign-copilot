"use client";

import { NarrativeStream } from "@/components/narrative-stream";
import { RunStatusPanel } from "@/components/run-status-panel";
import { ToolCard } from "@/components/tool-card";
import { StopIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { isDrafting, canStartOver } from "@/lib/state/selectors";
import type { RunState } from "@/lib/state/run-machine";

export interface AgentActivityProps {
  state: RunState;
  onStop: () => void;
  onRetry: () => void;
  onStartOver: () => void;
}

export function AgentActivity({ state, onStop, onRetry, onStartOver }: AgentActivityProps) {
  const drafting = isDrafting(state);
  const startOverEnabled = canStartOver(state);

  return (
    <section
      aria-labelledby="activity-heading"
      className="flex min-w-0 flex-col gap-5 border border-rule bg-canvas/60 p-4 sm:p-5"
    >
      <div className="border-b border-rule pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-accent">
              Live run
            </p>
            <h2
              id="activity-heading"
              tabIndex={-1}
              className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-ink focus:outline-none"
            >
              Agent activity
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {drafting ? (
              <Button variant="secondary" size="small" onClick={onStop}>
                <StopIcon className="size-3.5" />
                Stop generation
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="small"
              onClick={onStartOver}
              disabled={!startOverEnabled}
              title={
                startOverEnabled
                  ? "Abort this run and return to the composer"
                  : "Available once this decision finishes"
              }
            >
              Start over
            </Button>
          </div>
        </div>

        {state.goal ? (
          <div className="mt-4 rounded-sm border border-rule bg-surface px-3.5 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
              Goal
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink">{state.goal}</p>
          </div>
        ) : null}
      </div>

      <RunStatusPanel state={state} onRetry={onRetry} onStartOver={onStartOver} />

      <div>
        <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-subtle">
          Narrative
        </h3>
        <div className="mt-2.5">
          <NarrativeStream messages={state.messages} activeRequest={state.activeRequest} />
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-subtle">
            Tool steps
          </h3>
          {state.steps.length > 0 ? (
            <span className="font-mono text-[10px] text-ink-subtle">
              {state.steps.length} step{state.steps.length === 1 ? "" : "s"}
            </span>
          ) : null}
        </div>
        {state.steps.length === 0 ? (
          <p className="mt-2.5 rounded-sm border border-dashed border-rule px-3.5 py-3 text-xs text-ink-muted">
            Tool steps will appear here as the agent starts working.
          </p>
        ) : (
          <ol aria-label="Tool steps" className="mt-2.5 space-y-2.5">
            {state.steps.map((step) => (
              <ToolCard
                key={step.stepId}
                step={step}
                onRetry={state.status === "step_failed" ? onRetry : undefined}
              />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
