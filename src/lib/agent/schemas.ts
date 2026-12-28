import { z } from "zod";

/**
 * Runtime schemas are the single source of truth for campaign data and the
 * agent boundary. TypeScript types are inferred from these schemas below.
 */

export const CurrencyCodeSchema = z.enum(["EUR", "GBP", "USD"]);
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

export const ToolNameSchema = z.enum([
  "analyze_brief",
  "suggest_audience",
  "plan_budget",
  "draft_creatives",
  "launch_campaign",
]);
export type ToolName = z.infer<typeof ToolNameSchema>;

const SafePositiveInt = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const SafeNonNegativeInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const IdSchema = z.string().trim().min(1).max(80);

export const BriefAnalysisSchema = z.object({
  product: z.string().trim().min(2).max(120),
  objective: z.string().trim().min(2).max(120),
  market: z.string().trim().min(2).max(80),
  budget: z.object({
    amountMinor: SafePositiveInt,
    currency: CurrencyCodeSchema,
  }),
  durationDays: z.number().int().min(1).max(365),
  keyMessage: z.string().trim().min(5).max(240),
  assumptions: z.array(z.string().trim().min(3).max(200)).max(5),
});
export type BriefAnalysis = z.infer<typeof BriefAnalysisSchema>;

export const AudienceSegmentSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(240),
  sharePercent: z.number().int().min(1).max(100),
});
export type AudienceSegment = z.infer<typeof AudienceSegmentSchema>;

export const AudiencePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    summary: z.string().trim().min(10).max(280),
    ageMin: z.number().int().min(13).max(99),
    ageMax: z.number().int().min(13).max(99),
    locations: z.array(z.string().trim().min(2).max(40)).min(1).max(10),
    interests: z.array(z.string().trim().min(2).max(40)).min(1).max(12),
    segments: z.array(AudienceSegmentSchema).min(1).max(5),
    estimatedReachMin: SafePositiveInt,
    estimatedReachMax: SafePositiveInt,
  })
  .superRefine((value, ctx) => {
    if (value.ageMin > value.ageMax) {
      ctx.addIssue({
        code: "custom",
        message: "Age max must be greater than or equal to age min.",
        path: ["ageMax"],
      });
    }

    if (value.estimatedReachMax < value.estimatedReachMin) {
      ctx.addIssue({
        code: "custom",
        message: "Estimated reach max must be greater than or equal to reach min.",
        path: ["estimatedReachMax"],
      });
    }

    const ids = new Set<string>();
    for (const [index, segment] of value.segments.entries()) {
      if (ids.has(segment.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Audience segment ids must be unique.",
          path: ["segments", index, "id"],
        });
      }
      ids.add(segment.id);
    }

    const shareTotal = value.segments.reduce((sum, segment) => sum + segment.sharePercent, 0);
    if (shareTotal !== 100) {
      ctx.addIssue({
        code: "custom",
        message: `Audience segment shares must sum to 100 (currently ${shareTotal}).`,
        path: ["segments"],
      });
    }
  });
export type AudiencePlan = z.infer<typeof AudiencePlanSchema>;

export const BudgetLineSchema = z.object({
  id: IdSchema,
  channel: z.string().trim().min(2).max(60),
  amountMinor: SafeNonNegativeInt,
  rationale: z.string().trim().min(5).max(200),
});
export type BudgetLine = z.infer<typeof BudgetLineSchema>;

export const BudgetPlanSchema = z
  .object({
    currency: CurrencyCodeSchema,
    totalMinor: SafePositiveInt,
    lines: z.array(BudgetLineSchema).min(2).max(8),
  })
  .superRefine((value, ctx) => {
    const ids = new Set<string>();
    for (const [index, line] of value.lines.entries()) {
      if (ids.has(line.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Budget line ids must be unique.",
          path: ["lines", index, "id"],
        });
      }
      ids.add(line.id);
    }

    const allocated = value.lines.reduce((sum, line) => sum + line.amountMinor, 0);
    if (!Number.isSafeInteger(allocated) || allocated !== value.totalMinor) {
      ctx.addIssue({
        code: "custom",
        message: `Budget lines must sum exactly to the total (${value.totalMinor} minor units).`,
        path: ["lines"],
      });
    }
  });
export type BudgetPlan = z.infer<typeof BudgetPlanSchema>;

export const AdVariantSchema = z.object({
  id: IdSchema,
  angle: z.string().trim().min(2).max(60),
  headline: z.string().trim().min(1).max(60),
  primaryText: z.string().trim().min(1).max(160),
  cta: z.string().trim().min(1).max(24),
});
export type AdVariant = z.infer<typeof AdVariantSchema>;

export const CreativeSetSchema = z
  .object({
    variants: z.array(AdVariantSchema).length(3),
  })
  .superRefine((value, ctx) => {
    const ids = new Set<string>();
    for (const [index, variant] of value.variants.entries()) {
      if (ids.has(variant.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Ad variant ids must be unique.",
          path: ["variants", index, "id"],
        });
      }
      ids.add(variant.id);
    }
  });
export type CreativeSet = z.infer<typeof CreativeSetSchema>;

export const CampaignDraftSchema = z
  .object({
    brief: BriefAnalysisSchema,
    audience: AudiencePlanSchema,
    budget: BudgetPlanSchema,
    creatives: CreativeSetSchema,
  })
  .superRefine((value, ctx) => {
    if (value.budget.currency !== value.brief.budget.currency) {
      ctx.addIssue({
        code: "custom",
        message: "Budget currency must match the brief currency.",
        path: ["budget", "currency"],
      });
    }
    if (value.budget.totalMinor !== value.brief.budget.amountMinor) {
      ctx.addIssue({
        code: "custom",
        message: "Budget total must match the brief budget.",
        path: ["budget", "totalMinor"],
      });
    }
  });
export type CampaignDraft = z.infer<typeof CampaignDraftSchema>;

export const PartialCampaignDraftSchema = z.object({
  brief: BriefAnalysisSchema.optional(),
  audience: AudiencePlanSchema.optional(),
  budget: BudgetPlanSchema.optional(),
  creatives: CreativeSetSchema.optional(),
});
export type PartialCampaignDraft = z.infer<typeof PartialCampaignDraftSchema>;

export const CampaignProposalSchema = z.object({
  id: IdSchema,
  revision: SafePositiveInt,
  draft: CampaignDraftSchema,
});
export type CampaignProposal = z.infer<typeof CampaignProposalSchema>;

export const LaunchConfirmationSchema = z.object({
  campaignId: IdSchema,
  name: z.string().trim().min(1).max(200),
  status: z.literal("launched"),
  market: z.string().trim().min(2).max(80),
  currency: CurrencyCodeSchema,
  totalMinor: SafePositiveInt,
  durationDays: z.number().int().min(1).max(365),
  variantCount: z.number().int().min(1).max(3),
  simulated: z.literal(true),
});
export type LaunchConfirmation = z.infer<typeof LaunchConfirmationSchema>;

export const AgentErrorCodeSchema = z.enum([
  "TOOL_TIMEOUT",
  "TOOL_FAILED",
  "INVALID_TOOL_ARGUMENTS",
  "MODEL_OUTPUT_INVALID",
  "AUTH_FAILED",
  "RATE_LIMITED",
  "NETWORK_ERROR",
  "BAD_REQUEST",
  "UNKNOWN",
]);
export type AgentErrorCode = z.infer<typeof AgentErrorCodeSchema>;

export const AgentErrorSchema = z.object({
  code: AgentErrorCodeSchema,
  message: z.string().trim().min(1).max(500),
  retryable: z.boolean(),
});
export type AgentError = z.infer<typeof AgentErrorSchema>;

export const FailedStepSchema = z.object({
  stepId: IdSchema,
  tool: ToolNameSchema,
  attempt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  error: AgentErrorSchema,
});
export type FailedStep = z.infer<typeof FailedStepSchema>;

export const toolResultSchemas = {
  analyze_brief: BriefAnalysisSchema,
  suggest_audience: AudiencePlanSchema,
  plan_budget: BudgetPlanSchema,
  draft_creatives: CreativeSetSchema,
  launch_campaign: LaunchConfirmationSchema,
} satisfies Record<ToolName, z.ZodType>;

export type ToolResultMap = {
  analyze_brief: BriefAnalysis;
  suggest_audience: AudiencePlan;
  plan_budget: BudgetPlan;
  draft_creatives: CreativeSet;
  launch_campaign: LaunchConfirmation;
};

export function getToolResultSchema<T extends ToolName>(tool: T): (typeof toolResultSchemas)[T] {
  return toolResultSchemas[tool];
}

export const RunStartedEventSchema = z.object({
  type: z.literal("run_started"),
  goal: z.string().trim().min(1).max(500),
});

export const TextDeltaEventSchema = z.object({
  type: z.literal("text_delta"),
  delta: z.string().min(1).max(8000),
});

export const ToolPendingEventSchema = z.object({
  type: z.literal("tool_pending"),
  stepId: IdSchema,
  tool: ToolNameSchema,
});

export const ToolRunningEventSchema = z.object({
  type: z.literal("tool_running"),
  stepId: IdSchema,
  tool: ToolNameSchema,
});

const toolSucceededFields = {
  type: z.literal("tool_succeeded"),
  stepId: IdSchema,
  summary: z.string().trim().min(1).max(300),
};

export const ToolSucceededEventSchema = z.discriminatedUnion("tool", [
  z.object({
    ...toolSucceededFields,
    tool: z.literal("analyze_brief"),
    result: BriefAnalysisSchema,
  }),
  z.object({
    ...toolSucceededFields,
    tool: z.literal("suggest_audience"),
    result: AudiencePlanSchema,
  }),
  z.object({
    ...toolSucceededFields,
    tool: z.literal("plan_budget"),
    result: BudgetPlanSchema,
  }),
  z.object({
    ...toolSucceededFields,
    tool: z.literal("draft_creatives"),
    result: CreativeSetSchema,
  }),
  z.object({
    ...toolSucceededFields,
    tool: z.literal("launch_campaign"),
    result: LaunchConfirmationSchema,
  }),
]);
export type ToolSucceededEvent = z.infer<typeof ToolSucceededEventSchema>;

export const ToolFailedEventSchema = z.object({
  type: z.literal("tool_failed"),
  stepId: IdSchema,
  tool: ToolNameSchema,
  error: AgentErrorSchema,
  attempt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
});

export const ApprovalRequiredEventSchema = z.object({
  type: z.literal("approval_required"),
  proposal: CampaignProposalSchema,
});

export const RunCompletedEventSchema = z.object({
  type: z.literal("run_completed"),
  outcome: z.enum(["launched", "rejected"]),
});

export const RunFailedEventSchema = z.object({
  type: z.literal("run_failed"),
  error: AgentErrorSchema,
  failedStep: FailedStepSchema.nullable(),
});

const SimpleAgentEventSchema = z.discriminatedUnion("type", [
  RunStartedEventSchema,
  TextDeltaEventSchema,
  ToolPendingEventSchema,
  ToolRunningEventSchema,
  ToolFailedEventSchema,
  ApprovalRequiredEventSchema,
  RunCompletedEventSchema,
  RunFailedEventSchema,
]);

export const AgentEventSchema = z.union([SimpleAgentEventSchema, ToolSucceededEventSchema]);
export type AgentEvent = z.infer<typeof AgentEventSchema>;

export const AgentRequestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start"),
    goal: z.string().trim().min(1).max(500),
  }),
  z.object({
    type: z.literal("retry_step"),
    goal: z.string().trim().min(1).max(500),
    failedStep: FailedStepSchema,
    completedDraft: PartialCampaignDraftSchema,
  }),
  z.object({
    type: z.literal("approve"),
    goal: z.string().trim().min(1).max(500),
    proposal: CampaignProposalSchema,
    edited: z.boolean(),
  }),
  z.object({
    type: z.literal("reject"),
    goal: z.string().trim().min(1).max(500),
    proposal: CampaignProposalSchema,
    edited: z.boolean(),
  }),
]);
export type AgentRequest = z.infer<typeof AgentRequestSchema>;
