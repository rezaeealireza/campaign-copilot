import { CampaignDraftSchema, type CampaignDraft } from "@/lib/agent/schemas";

export interface DraftValidationIssue {
  path: string;
  message: string;
}

export type DraftValidationResult =
  | { valid: true; draft: CampaignDraft }
  | { valid: false; issues: DraftValidationIssue[] };

/** Validate an edited or inbound draft with the same schema used by adapters. */
export function validateCampaignDraft(input: unknown): DraftValidationResult {
  const parsed = CampaignDraftSchema.safeParse(input);
  if (parsed.success) {
    return { valid: true, draft: parsed.data };
  }
  return {
    valid: false,
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.map((segment) => String(segment)).join("."),
      message: issue.message,
    })),
  };
}

/** Parse a comma-separated edit value: trim, drop empties, dedupe case-insensitively. */
export function normalizeCommaList(raw: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of raw.split(",")) {
    const item = part.trim();
    if (item === "") {
      continue;
    }
    const key = item.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    items.push(item);
  }
  return items;
}

export function cloneCampaignDraft(draft: CampaignDraft): CampaignDraft {
  return {
    brief: {
      ...draft.brief,
      budget: { ...draft.brief.budget },
      assumptions: [...draft.brief.assumptions],
    },
    audience: {
      ...draft.audience,
      locations: [...draft.audience.locations],
      interests: [...draft.audience.interests],
      segments: draft.audience.segments.map((segment) => ({ ...segment })),
    },
    budget: {
      ...draft.budget,
      lines: draft.budget.lines.map((line) => ({ ...line })),
    },
    creatives: {
      variants: draft.creatives.variants.map((variant) => ({ ...variant })),
    },
  };
}
