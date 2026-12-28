"use client";

import { EXAMPLE_PROMPTS } from "@/lib/agent";

export interface ExamplePromptsProps {
  onSelect: (goal: string) => void;
}

export function ExamplePrompts({ onSelect }: ExamplePromptsProps) {
  return (
    <section aria-labelledby="examples-heading" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="examples-heading"
          className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-subtle"
        >
          Or start with an example
        </h2>
        <p className="text-xs text-ink-subtle">Three scripted Demo mode scenarios</p>
      </div>
      <div className="mt-3 grid gap-2.5">
        {EXAMPLE_PROMPTS.map((example) => (
          <button
            key={example.id}
            type="button"
            onClick={() => onSelect(example.prompt)}
            className="group flex w-full cursor-pointer flex-col gap-1.5 rounded-sm border border-rule bg-surface px-4 py-3 text-left transition-colors hover:border-rule-strong hover:bg-surface-muted"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">{example.label}</span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] ${
                  example.demonstratesError
                    ? "border-warning/35 bg-warning-soft text-warning"
                    : "border-rule bg-surface-muted text-ink-muted"
                }`}
              >
                {example.demonstratesError ? "Error + retry demo" : "Curated demo"}
              </span>
            </span>
            <span className="text-xs leading-relaxed text-ink-muted">
              “{example.prompt}”
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
