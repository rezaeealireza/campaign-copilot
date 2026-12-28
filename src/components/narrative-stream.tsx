"use client";

import type { NarrativeMessage } from "@/lib/state/run-machine";

export interface NarrativeStreamProps {
  messages: readonly NarrativeMessage[];
  activeRequest: string | null;
}

export function NarrativeStream({ messages, activeRequest }: NarrativeStreamProps) {
  if (messages.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-ink-muted">
        {activeRequest === "reject"
          ? "Recording your decision…"
          : activeRequest === "approve"
            ? "Preparing the simulated launch…"
            : "Starting the agent…"}
      </p>
    );
  }

  return (
    <div data-testid="narrative-stream" className="space-y-3 text-sm leading-relaxed text-ink">
      {messages.map((message) => (
        <p
          key={message.id}
          className={
            message.role === "system"
              ? "font-mono text-xs text-ink-subtle"
              : "whitespace-pre-wrap break-words"
          }
        >
          {message.role === "agent" ? (
            <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
              Agent
            </span>
          ) : null}
          {message.text}
          {message.streaming ? (
            <span
              aria-hidden="true"
              className="stream-caret ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 bg-accent"
            />
          ) : null}
        </p>
      ))}
    </div>
  );
}
