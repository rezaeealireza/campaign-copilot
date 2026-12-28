"use client";

import { useState } from "react";

import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import type { BudgetLine, BudgetPlan } from "@/lib/agent";
import {
  calculateBudgetTotals,
  formatBudgetShare,
  formatMoney,
  minorToAmountInput,
  parseAmountInputToMinor,
} from "@/lib/campaign/budget";
import type { DraftValidationIssue } from "@/lib/campaign/draft-validation";
import { errorsForPath } from "@/lib/campaign/validation-errors";
import { cn } from "@/lib/cn";

export interface BudgetTableProps {
  budget: BudgetPlan | undefined;
  editing: boolean;
  issues: readonly DraftValidationIssue[];
  onUpdateLine: (
    lineId: string,
    changes: Partial<Pick<BudgetLine, "channel" | "amountMinor">>,
  ) => void;
  /** Changing this key remounts local raw inputs after Reset to suggested values. */
  resetKey?: number;
}

function BudgetSummary({
  allocatedMinor,
  totalMinor,
  currency,
  hasInvalidAmount,
}: {
  allocatedMinor: number;
  totalMinor: number;
  currency: BudgetPlan["currency"];
  hasInvalidAmount: boolean;
}) {
  const totals = calculateBudgetTotals([{ amountMinor: allocatedMinor }], totalMinor);
  const balanced = totals.isBalanced && !hasInvalidAmount;

  return (
    <div className="mt-4 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
          Allocation summary
        </p>
        {balanced ? (
          <Badge tone="success">
            <CheckIcon className="size-3" />
            Balanced
          </Badge>
        ) : totals.overByMinor > 0 ? (
          <Badge tone="danger">
            <AlertIcon className="size-3" />
            Over budget
          </Badge>
        ) : (
          <Badge tone="warning">
            <ClockIcon className="size-3" />
            Unallocated
          </Badge>
        )}
      </div>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-[11px] text-ink-subtle">Allocated</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
            {formatMoney(allocatedMinor, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-ink-subtle">Total budget</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
            {formatMoney(totalMinor, currency)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-ink-subtle">
            {totals.overByMinor > 0 ? "Over by" : "Remaining"}
          </dt>
          <dd
            className={cn(
              "mt-0.5 text-sm font-semibold tabular-nums",
              totals.overByMinor > 0 ? "text-danger" : "text-ink",
            )}
          >
            {formatMoney(
              totals.overByMinor > 0 ? totals.overByMinor : totals.remainingMinor,
              currency,
            )}
          </dd>
        </div>
      </dl>
      {hasInvalidAmount ? (
        <p className="mt-2 text-xs font-medium text-danger">
          Fix invalid amounts before saving.
        </p>
      ) : null}
      {!balanced && !hasInvalidAmount ? (
        <p className="mt-2 text-xs font-medium text-danger">
          Allocated lines must equal the total budget exactly. Adjust an amount by{" "}
          {formatMoney(
            totals.overByMinor > 0 ? totals.overByMinor : totals.remainingMinor,
            currency,
          )}
          .
        </p>
      ) : null}
    </div>
  );
}

interface BudgetEditorProps {
  budget: BudgetPlan;
  issues: readonly DraftValidationIssue[];
  onUpdateLine: BudgetTableProps["onUpdateLine"];
}

function BudgetEditor({ budget, issues, onUpdateLine }: BudgetEditorProps) {
  const [rawAmounts, setRawAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(budget.lines.map((line) => [line.id, minorToAmountInput(line.amountMinor)])),
  );

  const parsedLines = budget.lines.map((line) => {
    const raw = rawAmounts[line.id] ?? minorToAmountInput(line.amountMinor);
    const parsed = parseAmountInputToMinor(raw);
    return { line, raw, parsed };
  });
  const hasInvalidAmount = parsedLines.some((entry) => entry.parsed === null);
  const allocatedMinor = parsedLines.reduce(
    (sum, entry) => sum + (entry.parsed ?? 0),
    0,
  );

  return (
    <div className="mt-4">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <caption className="sr-only">Editable budget allocation by channel</caption>
        <colgroup>
          <col className="w-[54%]" />
          <col className="w-[26%]" />
          <col className="w-[20%]" />
        </colgroup>
        <thead>
          <tr className="border-b border-rule-strong">
            <th
              scope="col"
              className="py-2 pr-2 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-subtle"
            >
              Channel
            </th>
            <th
              scope="col"
              className="px-2 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-subtle"
            >
              Allocation
            </th>
            <th
              scope="col"
              className="py-2 pl-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-subtle"
            >
              Share
            </th>
          </tr>
        </thead>
        <tbody>
          {parsedLines.map(({ line, raw, parsed }, index) => {
            const channelErrors = errorsForPath(issues, `budget.lines.${index}.channel`);
            const channelMessage =
              channelErrors.length > 0
                ? line.channel.trim().length < 2
                  ? "Enter a channel name of 2–60 characters."
                  : line.channel.trim().length > 60
                    ? "Keep the channel name to 60 characters or fewer."
                    : channelErrors.join(" ")
                : null;
            const amountMessage =
              parsed === null
                ? raw.trim().length === 0
                  ? "Enter an amount."
                  : "Enter an amount like 1200.00."
                : null;
            const labelIndex = index + 1;

            return (
              <tr key={line.id} className="border-b border-rule align-top">
                <td className="py-3 pr-2">
                  <label htmlFor={`budget-channel-${line.id}`} className="sr-only">
                    Channel for budget line {labelIndex}
                  </label>
                  <input
                    id={`budget-channel-${line.id}`}
                    type="text"
                    value={line.channel}
                    maxLength={60}
                    aria-invalid={channelMessage !== null || undefined}
                    aria-describedby={
                      channelMessage !== null ? `budget-channel-error-${line.id}` : undefined
                    }
                    onChange={(event) =>
                      onUpdateLine(line.id, { channel: event.target.value })
                    }
                    className="min-h-10 w-full min-w-0 rounded-sm border border-rule-strong bg-canvas px-2 py-1.5 text-xs text-ink aria-invalid:border-danger sm:text-sm"
                  />
                  {channelMessage ? (
                    <p
                      id={`budget-channel-error-${line.id}`}
                      className="mt-1 text-[11px] font-medium leading-snug text-danger"
                    >
                      {channelMessage}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-[11px] leading-relaxed text-ink-subtle">
                    {line.rationale}
                  </p>
                </td>
                <td className="px-2 py-3">
                  <label htmlFor={`budget-amount-${line.id}`} className="sr-only">
                    Amount for budget line {labelIndex}
                  </label>
                  <input
                    id={`budget-amount-${line.id}`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={raw}
                    aria-invalid={amountMessage !== null || undefined}
                    aria-describedby={
                      amountMessage !== null ? `budget-amount-error-${line.id}` : undefined
                    }
                    onChange={(event) => {
                      const nextRaw = event.target.value;
                      const parsedNext = parseAmountInputToMinor(nextRaw);
                      const sentinel = parsedNext === null ? -1 : parsedNext;
                      setRawAmounts((previous) => ({ ...previous, [line.id]: nextRaw }));
                      onUpdateLine(line.id, { amountMinor: sentinel });
                    }}
                    className="min-h-10 w-full min-w-0 rounded-sm border border-rule-strong bg-canvas px-2 py-1.5 text-xs tabular-nums text-ink aria-invalid:border-danger sm:text-sm"
                  />
                  {amountMessage ? (
                    <p
                      id={`budget-amount-error-${line.id}`}
                      className="mt-1 text-[11px] font-medium leading-snug text-danger"
                    >
                      {amountMessage}
                    </p>
                  ) : null}
                </td>
                <td className="py-3 pl-2 text-right align-top">
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {parsed === null ? "—" : formatBudgetShare(parsed, budget.totalMinor)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <BudgetSummary
        allocatedMinor={allocatedMinor}
        totalMinor={budget.totalMinor}
        currency={budget.currency}
        hasInvalidAmount={hasInvalidAmount}
      />
    </div>
  );
}

export function BudgetTable({
  budget,
  editing,
  issues,
  onUpdateLine,
  resetKey = 0,
}: BudgetTableProps) {
  return (
    <section
      aria-labelledby="budget-heading"
      className={cn(
        "border bg-surface p-4 sm:p-5",
        editing ? "border-accent/50" : "border-rule",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3
          id="budget-heading"
          className="font-display text-xl font-semibold tracking-[-0.015em] text-ink"
        >
          <span className="mr-2 font-mono text-xs font-medium text-accent">03</span>
          Budget
        </h3>
        {editing ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
            Editing
          </span>
        ) : null}
      </div>

      {!budget ? (
        <div className="mt-4 space-y-2" aria-busy="true">
          <p className="text-sm text-ink-muted">
            Waiting for budget planning. Channel allocations and shares will appear here and
            always add up to the brief budget.
          </p>
          <div aria-hidden="true" className="space-y-2">
            <div className="h-3 w-full rounded-sm bg-surface-muted" />
            <div className="h-3 w-4/5 rounded-sm bg-surface-muted" />
          </div>
        </div>
      ) : editing ? (
        <BudgetEditor key={resetKey} budget={budget} issues={issues} onUpdateLine={onUpdateLine} />
      ) : (
        <div className="mt-4">
          <table className="w-full table-fixed border-collapse text-left text-sm">
            <caption className="sr-only">
              Budget allocation by channel in {budget.currency}
            </caption>
            <colgroup>
              <col className="w-[54%]" />
              <col className="w-[26%]" />
              <col className="w-[20%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-rule-strong">
                <th
                  scope="col"
                  className="py-2 pr-2 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-subtle"
                >
                  Channel
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-subtle"
                >
                  Allocation
                </th>
                <th
                  scope="col"
                  className="py-2 pl-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-subtle"
                >
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {budget.lines.map((line) => (
                <tr key={line.id} className="border-b border-rule align-top">
                  <td className="py-3 pr-2">
                    <p className="text-xs font-semibold text-ink sm:text-sm">{line.channel}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-subtle">
                      {line.rationale}
                    </p>
                  </td>
                  <td className="px-2 py-3 text-xs font-medium tabular-nums text-ink sm:text-sm">
                    {formatMoney(line.amountMinor, budget.currency)}
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-[11px] tabular-nums text-ink-muted">
                    {formatBudgetShare(line.amountMinor, budget.totalMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <BudgetSummary
            allocatedMinor={budget.lines.reduce((sum, line) => sum + line.amountMinor, 0)}
            totalMinor={budget.totalMinor}
            currency={budget.currency}
            hasInvalidAmount={false}
          />
        </div>
      )}
    </section>
  );
}
