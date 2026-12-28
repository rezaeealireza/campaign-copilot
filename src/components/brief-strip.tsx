"use client";

import { formatCurrency, formatDuration } from "@/lib/campaign/format";
import type { BriefAnalysis } from "@/lib/agent";

export interface BriefStripProps {
  brief: BriefAnalysis | undefined;
}

export function BriefStrip({ brief }: BriefStripProps) {
  return (
    <section aria-labelledby="brief-heading" className="border border-rule bg-surface p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3
          id="brief-heading"
          className="font-display text-xl font-semibold tracking-[-0.015em] text-ink"
        >
          <span className="mr-2 font-mono text-xs font-medium text-accent">01</span>
          Brief
        </h3>
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
          Read-only
        </span>
      </div>

      {brief ? (
        <div className="mt-4 space-y-4">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Product
              </dt>
              <dd className="mt-1 text-sm font-semibold text-ink">{brief.product}</dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Market
              </dt>
              <dd className="mt-1 text-sm font-semibold text-ink">{brief.market}</dd>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Objective
              </dt>
              <dd className="mt-1 text-sm leading-relaxed text-ink">{brief.objective}</dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Budget
              </dt>
              <dd className="mt-1 text-sm font-semibold text-ink">
                {formatCurrency(brief.budget.amountMinor, brief.budget.currency)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Duration
              </dt>
              <dd className="mt-1 text-sm font-semibold text-ink">
                {formatDuration(brief.durationDays)}
              </dd>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Key message
              </dt>
              <dd className="mt-1 text-sm leading-relaxed text-ink">{brief.keyMessage}</dd>
            </div>
          </dl>

          {brief.assumptions.length > 0 ? (
            <div className="rounded-sm border border-warning/35 bg-warning-soft px-3.5 py-3">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-warning">
                Assumptions
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink">
                {brief.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 space-y-2" aria-busy="true">
          <p className="text-sm text-ink-muted">
            Waiting for the brief to be analyzed. Product, market, budget, and timing will appear
            here.
          </p>
          <div aria-hidden="true" className="space-y-2">
            <div className="h-3 w-2/3 rounded-sm bg-surface-muted" />
            <div className="h-3 w-1/2 rounded-sm bg-surface-muted" />
          </div>
        </div>
      )}
    </section>
  );
}
