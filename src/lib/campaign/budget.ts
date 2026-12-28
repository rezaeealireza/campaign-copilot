import type { BudgetLine, CurrencyCode } from "@/lib/agent/schemas";

/**
 * Money is always stored as integer minor units. Parsing works on decimal
 * strings (via BigInt) rather than floating-point numbers.
 */
export function parseAmountInputToMinor(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.length > 40) {
    return null;
  }

  const match = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const [wholePart] = trimmed.split(".");
  if (wholePart === undefined) {
    return null;
  }
  const wholeDigits = wholePart.replace(/,/g, "");
  const fractionDigits = (match[1] ?? "").padEnd(2, "0");

  const minor = BigInt(wholeDigits) * 100n + BigInt(fractionDigits);
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(minor);
}

/** Format a minor-unit amount as an editable plain decimal string. */
export function minorToAmountInput(amountMinor: number): string {
  const safe = Math.trunc(amountMinor);
  const whole = Math.trunc(safe / 100);
  const fraction = Math.abs(safe % 100);
  return `${whole}.${String(fraction).padStart(2, "0")}`;
}

export function sumMinor(amounts: readonly number[]): number {
  return amounts.reduce((sum, amount) => sum + amount, 0);
}

export function formatMoney(amountMinor: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}

export function formatSharePercent(sharePercent: number): string {
  return new Intl.NumberFormat("en", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(sharePercent / 100);
}

export function budgetSharePercent(amountMinor: number, totalMinor: number): number {
  if (totalMinor <= 0) {
    return 0;
  }
  return Math.round((amountMinor * 1000) / totalMinor) / 10;
}

export function formatBudgetShare(amountMinor: number, totalMinor: number): string {
  return formatSharePercent(budgetSharePercent(amountMinor, totalMinor));
}

export interface BudgetTotals {
  allocatedMinor: number;
  remainingMinor: number;
  overByMinor: number;
  isBalanced: boolean;
}

export function calculateBudgetTotals(
  lines: readonly Pick<BudgetLine, "amountMinor">[],
  totalMinor: number,
): BudgetTotals {
  const allocatedMinor = sumMinor(lines.map((line) => line.amountMinor));
  const difference = totalMinor - allocatedMinor;
  return {
    allocatedMinor,
    remainingMinor: Math.max(difference, 0),
    overByMinor: Math.max(-difference, 0),
    isBalanced: difference === 0,
  };
}
