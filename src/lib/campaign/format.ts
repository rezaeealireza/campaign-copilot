import type { CurrencyCode, ToolName } from "@/lib/agent/schemas";

import { formatMoney } from "./budget";

export { formatMoney };

export const TOOL_TITLES: Readonly<Record<ToolName, string>> = {
  analyze_brief: "Analyzing brief",
  suggest_audience: "Suggesting audience",
  plan_budget: "Planning budget",
  draft_creatives: "Drafting creatives",
  launch_campaign: "Launching campaign",
};

/** Short labels used in compact status announcements ("Audience failed"). */
export const TOOL_SHORT_LABELS: Readonly<Record<ToolName, string>> = {
  analyze_brief: "Brief analysis",
  suggest_audience: "Audience",
  plan_budget: "Budget",
  draft_creatives: "Creatives",
  launch_campaign: "Launch",
};

export function formatCurrency(amountMinor: number, currency: CurrencyCode): string {
  return formatMoney(amountMinor, currency);
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat("en").format(value);
}

export function formatReach(min: number, max: number): string {
  return `${formatInteger(min)}–${formatInteger(max)} people`;
}

export function formatDuration(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function formatAgeRange(ageMin: number, ageMax: number): string {
  return `${ageMin}–${ageMax} years`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}
