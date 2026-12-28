import { describe, expect, it } from "vitest";

import { getCanonicalDraft, createProposal } from "./mock-fixtures";
import {
  AgentEventSchema,
  AgentRequestSchema,
  AudiencePlanSchema,
  BriefAnalysisSchema,
  BudgetPlanSchema,
  CampaignDraftSchema,
  CampaignProposalSchema,
  CreativeSetSchema,
  LaunchConfirmationSchema,
  ToolSucceededEventSchema,
} from "./schemas";

function validDraft() {
  return getCanonicalDraft("shoe-launch");
}

describe("domain schemas", () => {
  it("accepts every canonical fixture", () => {
    for (const scenario of [
      "shoe-launch",
      "coffee-subscription",
      "pottery-workshop-error",
    ] as const) {
      const result = CampaignDraftSchema.safeParse(getCanonicalDraft(scenario));
      expect(result.success, scenario).toBe(true);
    }
  });

  it("validates and trims brief fields", () => {
    const brief = validDraft().brief;
    const parsed = BriefAnalysisSchema.safeParse({ ...brief, product: "  Trail shoe  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.product).toBe("Trail shoe");
    }

    expect(BriefAnalysisSchema.safeParse({ ...brief, product: "x" }).success).toBe(false);
    expect(BriefAnalysisSchema.safeParse({ ...brief, objective: " " }).success).toBe(false);
    expect(
      BriefAnalysisSchema.safeParse({ ...brief, budget: { amountMinor: 0, currency: "EUR" } })
        .success,
    ).toBe(false);
    expect(
      BriefAnalysisSchema.safeParse({ ...brief, budget: { amountMinor: 12.5, currency: "EUR" } })
        .success,
    ).toBe(false);
    expect(BriefAnalysisSchema.safeParse({ ...brief, durationDays: 0 }).success).toBe(false);
    expect(BriefAnalysisSchema.safeParse({ ...brief, durationDays: 366 }).success).toBe(false);
    expect(
      BriefAnalysisSchema.safeParse({ ...brief, assumptions: ["ok", "no", "bad", "no", "no", "no"] })
        .success,
    ).toBe(false);
  });

  it("enforces audience age, reach, segment uniqueness, and share sum", () => {
    const audience = validDraft().audience;

    const invertedAges = AudiencePlanSchema.safeParse({ ...audience, ageMin: 50, ageMax: 30 });
    expect(invertedAges.success).toBe(false);
    if (!invertedAges.success) {
      expect(invertedAges.error.issues.some((issue) => issue.path.includes("ageMax"))).toBe(true);
    }

    expect(
      AudiencePlanSchema.safeParse({ ...audience, estimatedReachMin: 900, estimatedReachMax: 100 })
        .success,
    ).toBe(false);
    expect(AudiencePlanSchema.safeParse({ ...audience, locations: [] }).success).toBe(false);
    expect(AudiencePlanSchema.safeParse({ ...audience, interests: ["a"] }).success).toBe(false);

    const badShares = audience.segments.map((segment, index) =>
      index === 0 ? { ...segment, sharePercent: segment.sharePercent + 5 } : segment,
    );
    const shareResult = AudiencePlanSchema.safeParse({ ...audience, segments: badShares });
    expect(shareResult.success).toBe(false);
    if (!shareResult.success) {
      expect(shareResult.error.issues.some((issue) => issue.message.includes("sum to 100"))).toBe(
        true,
      );
    }

    const duplicateSegments = audience.segments.map((segment, index) =>
      index === 1 ? { ...segment, id: audience.segments[0]?.id ?? "missing" } : segment,
    );
    expect(
      AudiencePlanSchema.safeParse({ ...audience, segments: duplicateSegments }).success,
    ).toBe(false);
  });

  it("enforces budget totals, line count, amounts, and unique ids", () => {
    const budget = validDraft().budget;
    expect(BudgetPlanSchema.safeParse(budget).success).toBe(true);

    const mismatch = BudgetPlanSchema.safeParse({ ...budget, totalMinor: budget.totalMinor + 1 });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.issues.some((issue) => issue.message.includes("sum exactly"))).toBe(
        true,
      );
    }

    const duplicateIds = budget.lines.map((line, index) =>
      index === 1 ? { ...line, id: budget.lines[0]?.id ?? "missing" } : line,
    );
    expect(BudgetPlanSchema.safeParse({ ...budget, lines: duplicateIds }).success).toBe(false);

    expect(
      BudgetPlanSchema.safeParse({ ...budget, lines: budget.lines.slice(0, 1) }).success,
    ).toBe(false);
    expect(
      BudgetPlanSchema.safeParse({
        ...budget,
        lines: budget.lines.map((line, index) =>
          index === 0 ? { ...line, amountMinor: -1 } : line,
        ),
      }).success,
    ).toBe(false);
  });

  it("requires exactly three distinct ad variants within character limits", () => {
    const creatives = validDraft().creatives;
    expect(CreativeSetSchema.safeParse(creatives).success).toBe(true);
    expect(
      CreativeSetSchema.safeParse({ variants: creatives.variants.slice(0, 2) }).success,
    ).toBe(false);

    const duplicateIds = creatives.variants.map((variant, index) =>
      index === 1 ? { ...variant, id: creatives.variants[0]?.id ?? "missing" } : variant,
    );
    expect(CreativeSetSchema.safeParse({ variants: duplicateIds }).success).toBe(false);

    const first = creatives.variants[0];
    if (!first) throw new Error("fixture missing first variant");
    expect(
      CreativeSetSchema.safeParse({
        variants: [{ ...first, headline: "x".repeat(61) }, ...creatives.variants.slice(1)],
      }).success,
    ).toBe(false);
    expect(
      CreativeSetSchema.safeParse({
        variants: [{ ...first, primaryText: "x".repeat(161) }, ...creatives.variants.slice(1)],
      }).success,
    ).toBe(false);
    expect(
      CreativeSetSchema.safeParse({
        variants: [{ ...first, cta: "x".repeat(25) }, ...creatives.variants.slice(1)],
      }).success,
    ).toBe(false);
  });

  it("enforces cross-field currency and total consistency in a draft", () => {
    const draft = validDraft();

    const currencyMismatch = CampaignDraftSchema.safeParse({
      ...draft,
      budget: { ...draft.budget, currency: "USD" },
    });
    expect(currencyMismatch.success).toBe(false);
    if (!currencyMismatch.success) {
      expect(currencyMismatch.error.issues[0]?.path).toEqual(["budget", "currency"]);
    }

    const totalMismatch = CampaignDraftSchema.safeParse({
      ...draft,
      brief: { ...draft.brief, budget: { ...draft.brief.budget, amountMinor: 400000 } },
    });
    expect(totalMismatch.success).toBe(false);
    if (!totalMismatch.success) {
      expect(totalMismatch.error.issues[0]?.path).toEqual(["budget", "totalMinor"]);
    }
  });
});

describe("proposal, launch, and agent boundary schemas", () => {
  it("validates proposals and simulated launch confirmations", () => {
    const proposal = createProposal(validDraft());
    expect(CampaignProposalSchema.safeParse(proposal).success).toBe(true);
    expect(
      CampaignProposalSchema.safeParse({ ...proposal, revision: 0 }).success,
    ).toBe(false);

    const confirmation = {
      campaignId: "cmp_demo_001",
      name: "Trail shoe — Germany",
      status: "launched" as const,
      market: "Germany",
      currency: "EUR" as const,
      totalMinor: 500000,
      durationDays: 14,
      variantCount: 3,
      simulated: true as const,
    };
    expect(LaunchConfirmationSchema.safeParse(confirmation).success).toBe(true);
    expect(
      LaunchConfirmationSchema.safeParse({ ...confirmation, simulated: false }).success,
    ).toBe(false);
    expect(
      LaunchConfirmationSchema.safeParse({ ...confirmation, status: "draft" }).success,
    ).toBe(false);
  });

  it("validates tool_succeeded results against the tool-specific schema", () => {
    const draft = validDraft();
    const valid = {
      type: "tool_succeeded",
      stepId: "analyze_brief",
      tool: "analyze_brief",
      summary: "Brief ready.",
      result: draft.brief,
    };
    expect(ToolSucceededEventSchema.safeParse(valid).success).toBe(true);
    expect(
      ToolSucceededEventSchema.safeParse({ ...valid, tool: "plan_budget" }).success,
    ).toBe(false);
    expect(
      ToolSucceededEventSchema.safeParse({ ...valid, result: { product: "only" } }).success,
    ).toBe(false);
  });

  it("parses valid events and rejects malformed ones", () => {
    const proposal = createProposal(validDraft());
    const error = {
      code: "TOOL_TIMEOUT" as const,
      message: "Timed out.",
      retryable: true,
    };

    expect(
      AgentEventSchema.safeParse({
        type: "approval_required",
        proposal,
      }).success,
    ).toBe(true);
    expect(
      AgentEventSchema.safeParse({
        type: "run_failed",
        error,
        failedStep: null,
      }).success,
    ).toBe(true);
    expect(
      AgentEventSchema.safeParse({
        type: "run_completed",
        outcome: "launched",
      }).success,
    ).toBe(true);
    expect(
      AgentEventSchema.safeParse({ type: "run_completed", outcome: "other" }).success,
    ).toBe(false);
    expect(AgentEventSchema.safeParse({ type: "text_delta", delta: "" }).success).toBe(false);
    expect(
      AgentEventSchema.safeParse({ type: "tool_pending", stepId: "", tool: "analyze_brief" })
        .success,
    ).toBe(false);
    expect(
      AgentEventSchema.safeParse({ type: "made_up_event", delta: "hi" }).success,
    ).toBe(false);
  });

  it("parses each request variant and rejects invalid goals", () => {
    const proposal = createProposal(validDraft());
    expect(AgentRequestSchema.safeParse({ type: "start", goal: "A goal" }).success).toBe(true);
    expect(AgentRequestSchema.safeParse({ type: "start", goal: "   " }).success).toBe(false);
    expect(
      AgentRequestSchema.safeParse({
        type: "retry_step",
        goal: "A goal",
        failedStep: {
          stepId: "suggest_audience",
          tool: "suggest_audience",
          attempt: 1,
          error: {
            code: "TOOL_TIMEOUT",
            message: "Timed out.",
            retryable: true,
          },
        },
        completedDraft: { brief: validDraft().brief },
      }).success,
    ).toBe(true);
    expect(
      AgentRequestSchema.safeParse({
        type: "approve",
        goal: "A goal",
        proposal,
        edited: false,
      }).success,
    ).toBe(true);
    expect(
      AgentRequestSchema.safeParse({
        type: "reject",
        goal: "A goal",
        proposal,
        edited: true,
      }).success,
    ).toBe(true);
    expect(
      AgentRequestSchema.safeParse({
        type: "reject",
        goal: "A goal",
        proposal,
        edited: "no",
      }).success,
    ).toBe(false);
  });
});
