import type { DraftValidationIssue } from "./draft-validation";

/** Return validation messages whose schema path matches exactly. */
export function errorsForPath(
  issues: readonly DraftValidationIssue[],
  path: string,
): string[] {
  return issues.filter((issue) => issue.path === path).map((issue) => issue.message);
}

/** Return all messages for a branch of the schema (e.g. "budget.lines"). */
export function errorsUnderPath(
  issues: readonly DraftValidationIssue[],
  prefix: string,
): string[] {
  return issues
    .filter((issue) => issue.path === prefix || issue.path.startsWith(`${prefix}.`))
    .map((issue) => issue.message);
}
