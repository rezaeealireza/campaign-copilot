import { describe, expect, it } from "vitest";

import { formatMoney, sumMinor } from "@/lib/campaign/budget";

import {
  EXAMPLE_PROMPTS,
  buildGenericDraft,
  cloneDraft,
  getCanonicalDraft,
  getDraftForScenario,
  matchMockScenario,
  normalizeGoal,
} from "./mock-fixtures";
import { CampaignDraftSchema } from "./schemas";

describe("example prompts and matching", () => {
  it("defines the three canonical prompts verbatim", () => {
    expect(EXAMPLE_PROMPTS.map((example) => example.label)).toEqual([
      "New product launch",
      "Subscription growth",
      "Demo: error + retry",
    ]);
    expect(EXAMPLE_PROMPTS.map((example) => example.prompt)).toEqual([
      "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.",
      "Launch a sustainable coffee subscription in the UK with £3,000 over one month.",
      "Fill weekend pottery workshops in Lisbon with a budget of €1,200 over the next 10 days.",
    ]);
    expect(EXAMPLE_PROMPTS.map((example) => example.demonstratesError)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("normalizes goals deterministically", () => {
    expect(normalizeGoal("  “Hello”\u00A0  World!!  ")).toBe('"hello" world');
    expect(normalizeGoal("It’s   A   Test…")).toBe("it's a test");
    expect(normalizeGoal("Plain goal.")).toBe("plain goal");
  });

  it("matches only exact canonical prompts after normalization", () => {
    expect(
      matchMockScenario("  PROMOTE a new running shoe in Germany, with a budget of €5,000 over two weeks!!! "),
    ).toBe("generic");
    expect(
      matchMockScenario("  Promote   a NEW running shoe in Germany with a budget of €5,000 over two weeks! "),
    ).toBe("shoe-launch");
    expect(
      matchMockScenario("Launch a sustainable coffee subscription in the UK with £3,000 over one month"),
    ).toBe("coffee-subscription");
    expect(
      matchMockScenario("Fill weekend pottery workshops in Lisbon with a budget of €1,200 over the next 10 days…"),
    ).toBe("pottery-workshop-error");
    expect(matchMockScenario("Promote a new running shoe in Germany with a budget of €4,000.")).toBe(
      "generic",
    );
  });
});

describe("canonical fixtures", () => {
  it("produces coherent drafts for all three scenarios", () => {
    const shoe = getCanonicalDraft("shoe-launch");
    expect(shoe.brief.budget).toEqual({ amountMinor: 500000, currency: "EUR" });
    expect(shoe.brief.durationDays).toBe(14);
    expect(shoe.brief.market).toBe("Germany");

    const coffee = getCanonicalDraft("coffee-subscription");
    expect(coffee.brief.budget).toEqual({ amountMinor: 300000, currency: "GBP" });
    expect(coffee.brief.durationDays).toBe(30);
    expect(coffee.brief.market).toBe("United Kingdom");

    const pottery = getCanonicalDraft("pottery-workshop-error");
    expect(pottery.brief.budget).toEqual({ amountMinor: 120000, currency: "EUR" });
    expect(pottery.brief.durationDays).toBe(10);
    expect(pottery.brief.market).toContain("Lisbon");

    for (const scenario of [
      "shoe-launch",
      "coffee-subscription",
      "pottery-workshop-error",
    ] as const) {
      const draft = getCanonicalDraft(scenario);
      expect(CampaignDraftSchema.safeParse(draft).success, scenario).toBe(true);
      expect(draft.budget.lines).toHaveLength(4);
      expect(sumMinor(draft.budget.lines.map((line) => line.amountMinor))).toBe(
        draft.brief.budget.amountMinor,
      );
      expect(draft.audience.segments.reduce((sum, segment) => sum + segment.sharePercent, 0)).toBe(
        100,
      );
      expect(draft.creatives.variants).toHaveLength(3);
      expect(new Set(draft.creatives.variants.map((variant) => variant.id)).size).toBe(3);
      expect(new Set(draft.creatives.variants.map((variant) => variant.headline)).size).toBe(3);
    }
  });

  it("returns fresh copies that cannot mutate the fixtures", () => {
    const first = getCanonicalDraft("shoe-launch");
    first.budget.lines[0] = { ...first.budget.lines[0]!, amountMinor: 1 };
    first.audience.locations.push("Austria");
    const second = getCanonicalDraft("shoe-launch");
    expect(second.budget.lines[0]?.amountMinor).toBe(190000);
    expect(second.audience.locations).toEqual(["Germany"]);

    const clone = cloneDraft(second);
    clone.creatives.variants[0] = { ...clone.creatives.variants[0]!, cta: "Changed" };
    expect(second.creatives.variants[0]?.cta).toBe("Pre-order now");
  });

  it("routes scenarios to fixture or generic drafts", () => {
    expect(getDraftForScenario("shoe-launch", "different goal").brief.product).toBe(
      "Aero Ridge trail running shoe",
    );
    const generic = getDraftForScenario("generic", "Promote a bakery in Berlin with €2,500 over 3 weeks.");
    expect(generic.brief.product).toBe("bakery");
  });
});

describe("generic heuristic path", () => {
  it("extracts budget, duration, and market cues", () => {
    const bakery = buildGenericDraft(
      "Sell handmade lamps in France with €500.5 over 5 days.",
    );
    expect(bakery.brief.budget).toEqual({ amountMinor: 50050, currency: "EUR" });
    expect(bakery.brief.durationDays).toBe(5);
    expect(bakery.brief.market).toBe("France");
    expect(bakery.brief.product).toBe("handmade lamps");
    expect(bakery.brief.assumptions).toEqual([]);

    const coffee = buildGenericDraft(
      "Launch a candle shop in the UK with £2k over one month.",
    );
    expect(coffee.brief.budget).toEqual({ amountMinor: 200000, currency: "GBP" });
    expect(coffee.brief.durationDays).toBe(30);
    expect(coffee.brief.market).toBe("United Kingdom");
    expect(coffee.brief.assumptions).toEqual([]);

    const yoga = buildGenericDraft(
      "Run ads for a yoga studio in Portugal with a budget of 1500 dollars over 10 days.",
    );
    expect(yoga.brief.budget).toEqual({ amountMinor: 150000, currency: "USD" });
    expect(yoga.brief.durationDays).toBe(10);
    expect(yoga.brief.market).toBe("Portugal");
    expect(yoga.brief.assumptions).toEqual([]);

    const uk = buildGenericDraft("Promote a bookshop in the U.K. with £1,000 over 7 days.");
    expect(uk.brief.market).toBe("United Kingdom");
    expect(uk.brief.budget).toEqual({ amountMinor: 100000, currency: "GBP" });
    expect(uk.brief.durationDays).toBe(7);
    expect(uk.brief.assumptions).toEqual([]);
  });

  it("records every fallback in brief.assumptions", () => {
    const draft = buildGenericDraft("Grow our newsletter list.");
    expect(draft.brief.budget).toEqual({ amountMinor: 300000, currency: "EUR" });
    expect(draft.brief.durationDays).toBe(14);
    expect(draft.brief.market).toBe("Global (English)");
    const assumptions = draft.brief.assumptions.join(" ");
    expect(assumptions).toContain(formatMoney(300000, "EUR"));
    expect(assumptions).toContain("14 days");
    expect(assumptions).toContain("Global (English)");
    expect(draft.brief.assumptions).toHaveLength(3);
    expect(CampaignDraftSchema.safeParse(draft).success).toBe(true);
  });

  it("falls back when a duration is outside the supported range", () => {
    const draft = buildGenericDraft("Promote a book club in Canada for 500 days.");
    expect(draft.brief.durationDays).toBe(14);
    expect(draft.brief.assumptions.join(" ")).toContain("outside 1–365 days");
  });

  it("assumes EUR when a budget has no currency marker", () => {
    const draft = buildGenericDraft("Promote a bike repair shop in Ireland with a budget of 250 over 2 weeks.");
    expect(draft.brief.budget).toEqual({ amountMinor: 25000, currency: "EUR" });
    expect(draft.brief.durationDays).toBe(14);
    expect(draft.brief.market).toBe("Ireland");
    expect(draft.brief.assumptions).toContain("Currency was not stated, so EUR is assumed.");
  });

  it("always produces a valid draft with an exact budget split and three variants", () => {
    const goals = [
      "Promote a bakery in Berlin with €1,201 over 3 weeks.",
      "Grow a tiny newsletter.",
      "Launch a board game café in Lisbon for 9 days with a budget of 999.99 EUR.",
      "x".repeat(500),
      "Sell a service with a budget of $0.99 over two months to customers in New York.",
    ];
    for (const goal of goals) {
      const draft = buildGenericDraft(goal);
      const parsed = CampaignDraftSchema.safeParse(draft);
      expect(parsed.success, goal.slice(0, 60)).toBe(true);
      expect(sumMinor(draft.budget.lines.map((line) => line.amountMinor))).toBe(
        draft.budget.totalMinor,
      );
      expect(draft.creatives.variants).toHaveLength(3);
      expect(new Set(draft.creatives.variants.map((variant) => variant.id)).size).toBe(3);
      expect(draft.brief.assumptions.length).toBeLessThanOrEqual(5);
    }
  });
});
