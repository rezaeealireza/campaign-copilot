"use client";

import { useId, useRef, useState } from "react";

import { ArrowRightIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { AgentMode } from "@/lib/agent";

export interface GoalComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  mode?: AgentMode;
}

export function GoalComposer({
  value,
  onChange,
  onSubmit,
  mode = "demo",
}: GoalComposerProps) {
  const headingId = useId();
  const hintId = useId();
  const countId = useId();
  const errorId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit() {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setError("Enter a goal before building your campaign.");
      textareaRef.current?.focus();
      return;
    }
    if (trimmed.length > 500) {
      setError("Keep the goal to 500 characters or fewer.");
      textareaRef.current?.focus();
      return;
    }
    setError(null);
    onSubmit();
  }

  return (
    <form
      aria-labelledby={headingId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        handleSubmit();
      }}
      className="rule-shadow border border-rule-strong bg-surface p-5 sm:p-7"
    >
      <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-4">
        <h2
          id={headingId}
          className="font-display text-2xl font-medium tracking-[-0.02em] text-ink"
        >
          Describe your goal
        </h2>
        <span id={countId} className="font-mono text-[11px] text-ink-subtle">
          {value.length}/500
        </span>
      </div>

      <label htmlFor="goal-input" className="mt-5 block text-sm font-medium text-ink">
        Campaign goal
      </label>
      <p id={hintId} className="mt-1 text-xs leading-relaxed text-ink-muted">
        Include what you are promoting, where, your budget, and how long it should run. Press
        Ctrl/⌘ + Enter to submit.
      </p>
      <textarea
        ref={textareaRef}
        id="goal-input"
        name="goal"
        rows={4}
        maxLength={500}
        value={value}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${countId} ${errorId}` : `${hintId} ${countId}`}
        onChange={(event) => {
          if (error) setError(null);
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            handleSubmit();
          }
        }}
        placeholder="Promote a new running shoe in Germany with a budget of €5,000 over two weeks."
        className="mt-3 min-h-28 w-full resize-y rounded-sm border border-rule-strong bg-canvas px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-ink-subtle/75 aria-invalid:border-danger"
      />

      {error ? (
        <p id={errorId} role="alert" className="mt-2 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-subtle">
          {mode === "demo"
            ? "Demo mode: scripted responses, simulated launches."
            : "Live model: direct browser request, simulated launches."}
        </p>
        <Button type="submit" variant="primary" className="w-full sm:w-auto">
          Build my campaign
          <ArrowRightIcon className="size-4" />
        </Button>
      </div>
    </form>
  );
}
