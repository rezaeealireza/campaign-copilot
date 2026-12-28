import { describe, expect, it } from "vitest";

import { getCanonicalDraft } from "@/lib/agent/mock-fixtures";

import {
  cloneCampaignDraft,
  normalizeCommaList,
  validateCampaignDraft,
} from "./draft-validation";

describe("validateCampaignDraft", () => {
  it("returns a validated, trimmed draft on success", () => {
    const draft = getCanonicalDraft("coffee-subscription");
    draft.audience.name = "  UK coffee drinkers  ";
    const result = validateCampaignDraft(draft);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.draft.audience.name).toBe("UK coffee drinkers");
    }
  });

  it("returns readable issues with paths on failure", () => {
    const draft = getCanonicalDraft("shoe-launch");
    draft.budget.lines[0] = { ...draft.budget.lines[0]!, amountMinor: 1 };
    const result = validateCampaignDraft(draft);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues.some((issue) => issue.path.startsWith("budget"))).toBe(true);
      expect(result.issues.every((issue) => issue.message.length > 0)).toBe(true);
    }
  });
});

describe("normalizeCommaList", () => {
  it("trims items, drops empties, and removes case-insensitive duplicates", () => {
    expect(normalizeCommaList("  Lisbon, Sintra ,, lisbon , CASCAIS, ")).toEqual([
      "Lisbon",
      "Sintra",
      "CASCAIS",
    ]);
    expect(normalizeCommaList("  ,  ")).toEqual([]);
  });
});

describe("cloneCampaignDraft", () => {
  it("deep-copies nested arrays and objects", () => {
    const original = getCanonicalDraft("shoe-launch");
    const copy = cloneCampaignDraft(original);
    copy.brief.budget.amountMinor = 1;
    copy.audience.locations.push("Austria");
    copy.audience.segments[0]!.sharePercent = 1;
    copy.budget.lines[0]!.channel = "Changed";
    copy.creatives.variants[0]!.headline = "Changed";

    expect(original.brief.budget.amountMinor).toBe(500000);
    expect(original.audience.locations).toEqual(["Germany"]);
    expect(original.audience.segments[0]?.sharePercent).toBe(45);
    expect(original.budget.lines[0]?.channel).toBe("Paid social");
    expect(original.creatives.variants[0]?.headline).toBe("Grip for wet trails");
  });
});
