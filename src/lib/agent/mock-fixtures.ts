import { formatMoney, parseAmountInputToMinor } from "@/lib/campaign/budget";

import type { CampaignDraft, CampaignProposal, CurrencyCode } from "./schemas";

export type CanonicalScenario = "shoe-launch" | "coffee-subscription" | "pottery-workshop-error";
export type MockScenario = CanonicalScenario | "generic";

export const EXAMPLE_PROMPTS = [
  {
    id: "new-product-launch",
    label: "New product launch",
    prompt:
      "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.",
    scenario: "shoe-launch",
    demonstratesError: false,
  },
  {
    id: "subscription-growth",
    label: "Subscription growth",
    prompt:
      "Launch a sustainable coffee subscription in the UK with £3,000 over one month.",
    scenario: "coffee-subscription",
    demonstratesError: false,
  },
  {
    id: "error-retry-demo",
    label: "Demo: error + retry",
    prompt:
      "Fill weekend pottery workshops in Lisbon with a budget of €1,200 over the next 10 days.",
    scenario: "pottery-workshop-error",
    demonstratesError: true,
  },
] as const satisfies readonly {
  id: string;
  label: string;
  prompt: string;
  scenario: CanonicalScenario;
  demonstratesError: boolean;
}[];

export type ExamplePrompt = (typeof EXAMPLE_PROMPTS)[number];

/** Deterministic normalization used to match the three canonical prompts. */
export function normalizeGoal(goal: string): string {
  return goal
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/[.,!?;:…]+$/g, "")
    .trim();
}

const SCENARIO_BY_NORMALIZED_PROMPT: ReadonlyMap<string, CanonicalScenario> = new Map(
  EXAMPLE_PROMPTS.map((example) => [normalizeGoal(example.prompt), example.scenario]),
);

export function matchMockScenario(goal: string): MockScenario {
  return SCENARIO_BY_NORMALIZED_PROMPT.get(normalizeGoal(goal)) ?? "generic";
}

const SHOE_LAUNCH_DRAFT: CampaignDraft = {
  brief: {
    product: "Aero Ridge trail running shoe",
    objective: "Drive pre-orders for a new trail running shoe in Germany",
    market: "Germany",
    budget: { amountMinor: 500000, currency: "EUR" },
    durationDays: 14,
    keyMessage:
      "Run farther on wet trails with a lightweight shoe built for German autumn conditions.",
    assumptions: [],
  },
  audience: {
    name: "German trail runners and weekend hikers",
    summary:
      "Active adults in Germany who run on trails and look for weather-ready gear for autumn training and weekend hikes.",
    ageMin: 22,
    ageMax: 45,
    locations: ["Germany"],
    interests: ["trail running", "hiking", "outdoor gear", "fitness"],
    segments: [
      {
        id: "seg_trail_commuters",
        name: "Committed trail runners",
        description:
          "Runners logging three or more sessions a week who replace shoes regularly.",
        sharePercent: 45,
      },
      {
        id: "seg_weekend_hikers",
        name: "Weekend hikers",
        description:
          "Outdoor enthusiasts seeking versatile footwear for day hikes and light runs.",
        sharePercent: 35,
      },
      {
        id: "seg_seasonal_gifters",
        name: "Seasonal gift shoppers",
        description: "Shoppers buying performance gifts for active friends and family.",
        sharePercent: 20,
      },
    ],
    estimatedReachMin: 180000,
    estimatedReachMax: 480000,
  },
  budget: {
    currency: "EUR",
    totalMinor: 500000,
    lines: [
      {
        id: "budget_shoe_social",
        channel: "Paid social",
        amountMinor: 190000,
        rationale: "Reach runners with short vertical video and interest-based retargeting.",
      },
      {
        id: "budget_shoe_search",
        channel: "Search ads",
        amountMinor: 130000,
        rationale: "Capture high-intent searches for new trail shoes and seasonal gear.",
      },
      {
        id: "budget_shoe_creators",
        channel: "Running creators",
        amountMinor: 110000,
        rationale: "Partner with fictional running creators for try-on and trail footage.",
      },
      {
        id: "budget_shoe_retail",
        channel: "Retail landing pages",
        amountMinor: 70000,
        rationale: "Drive size-guide visits and pre-order sign-ups from product pages.",
      },
    ],
  },
  creatives: {
    variants: [
      {
        id: "ad_shoe_performance",
        angle: "Trail performance",
        headline: "Grip for wet trails",
        primaryText:
          "Meet the Aero Ridge — a light trail shoe with confident grip for rainy German mornings and weekend routes.",
        cta: "Pre-order now",
      },
      {
        id: "ad_shoe_adventure",
        angle: "Weekend adventure",
        headline: "From city to summit",
        primaryText:
          "Pack one pair. The Aero Ridge combines cushioned comfort with reliable traction for hikes and easy runs.",
        cta: "Explore the shoe",
      },
      {
        id: "ad_shoe_early_access",
        angle: "Early-bird offer",
        headline: "Ready for autumn trails",
        primaryText:
          "Sign up for first access to the Aero Ridge launch and a fictional early-bird bundle for your next season.",
        cta: "Join the list",
      },
    ],
  },
};

const COFFEE_SUBSCRIPTION_DRAFT: CampaignDraft = {
  brief: {
    product: "Moss & Kettle coffee subscription",
    objective:
      "Grow monthly subscriptions for a sustainable coffee service in the United Kingdom",
    market: "United Kingdom",
    budget: { amountMinor: 300000, currency: "GBP" },
    durationDays: 30,
    keyMessage:
      "Fresh, low-waste coffee roasted to order and delivered through a flexible monthly subscription.",
    assumptions: [],
  },
  audience: {
    name: "UK home-coffee drinkers and mindful shoppers",
    summary:
      "Adults across the UK who brew coffee at home and want convenient, low-waste subscriptions with flexible delivery.",
    ageMin: 25,
    ageMax: 54,
    locations: ["United Kingdom"],
    interests: ["specialty coffee", "sustainable living", "home brewing", "subscription boxes"],
    segments: [
      {
        id: "seg_coffee_enthusiasts",
        name: "Home-coffee enthusiasts",
        description:
          "Daily brewers who enjoy exploring seasonal roasts and trying new brewing methods.",
        sharePercent: 50,
      },
      {
        id: "seg_sustainable_shoppers",
        name: "Mindful shoppers",
        description:
          "Shoppers who favour recyclable packaging, less food waste, and transparent sourcing.",
        sharePercent: 30,
      },
      {
        id: "seg_coffee_gifters",
        name: "Gift subscribers",
        description: "Buyers looking for a thoughtful monthly gift for coffee-loving friends.",
        sharePercent: 20,
      },
    ],
    estimatedReachMin: 220000,
    estimatedReachMax: 610000,
  },
  budget: {
    currency: "GBP",
    totalMinor: 300000,
    lines: [
      {
        id: "budget_coffee_social",
        channel: "Paid social",
        amountMinor: 120000,
        rationale:
          "Show the roast-to-order ritual with short demonstration video and carousel ads.",
      },
      {
        id: "budget_coffee_search",
        channel: "Search ads",
        amountMinor: 80000,
        rationale: "Capture subscription and specialty coffee searches across the UK.",
      },
      {
        id: "budget_coffee_creators",
        channel: "Home-barista creators",
        amountMinor: 60000,
        rationale:
          "Seed fictional creators with tasting kits for review posts and discount codes.",
      },
      {
        id: "budget_coffee_email",
        channel: "Email and referral",
        amountMinor: 40000,
        rationale: "Test a referral offer with existing fictional subscribers.",
      },
    ],
  },
  creatives: {
    variants: [
      {
        id: "ad_coffee_freshness",
        angle: "Freshness",
        headline: "Roasted to order",
        primaryText:
          "Moss & Kettle delivers freshly roasted, low-waste coffee to your door. Choose your grind, pause anytime, and enjoy a better morning cup.",
        cta: "Start subscription",
      },
      {
        id: "ad_coffee_sustainability",
        angle: "Sustainability",
        headline: "A lighter coffee habit",
        primaryText:
          "Discover seasonal beans in recyclable packaging with flexible deliveries designed to cut waste at home.",
        cta: "See how it works",
      },
      {
        id: "ad_coffee_gifting",
        angle: "Flexible gifting",
        headline: "Give a better morning",
        primaryText:
          "Share a fictional monthly coffee gift with a friend. They pick their roast and delivery schedule; you look thoughtful.",
        cta: "Send a gift",
      },
    ],
  },
};

const POTTERY_WORKSHOP_DRAFT: CampaignDraft = {
  brief: {
    product: "Barro Studio weekend pottery workshops",
    objective: "Fill weekend beginner pottery workshops at a fictional Lisbon studio",
    market: "Lisbon, Portugal",
    budget: { amountMinor: 120000, currency: "EUR" },
    durationDays: 10,
    keyMessage:
      "Hands-on weekend pottery workshops for curious beginners, with clay, tools, and a finished piece to take home.",
    assumptions: [],
  },
  audience: {
    name: "Lisbon young professionals and weekend creatives",
    summary:
      "Lisbon-area adults looking for relaxed, hands-on weekend plans, creative hobbies, and memorable local experiences.",
    ageMin: 20,
    ageMax: 49,
    locations: ["Lisbon", "Cascais", "Sintra"],
    interests: ["pottery", "creative workshops", "weekend plans", "local experiences"],
    segments: [
      {
        id: "seg_lisbon_professionals",
        name: "Lisbon professionals",
        description:
          "Young professionals seeking a screen-free creative outlet at the weekend.",
        sharePercent: 40,
      },
      {
        id: "seg_visiting_friends",
        name: "Visiting friends",
        description: "Locals planning memorable activities with friends or visitors in town.",
        sharePercent: 35,
      },
      {
        id: "seg_local_gifters",
        name: "Local gifters",
        description: "People looking for an experience gift for a birthday or thank-you.",
        sharePercent: 25,
      },
    ],
    estimatedReachMin: 25000,
    estimatedReachMax: 65000,
  },
  budget: {
    currency: "EUR",
    totalMinor: 120000,
    lines: [
      {
        id: "budget_pottery_social",
        channel: "Local paid social",
        amountMinor: 48000,
        rationale: "Target Lisbon-area beginners with workshop photos and weekend availability.",
      },
      {
        id: "budget_pottery_search",
        channel: "Local search ads",
        amountMinor: 32000,
        rationale: "Show up for beginner pottery class searches in and around Lisbon.",
      },
      {
        id: "budget_pottery_partners",
        channel: "Neighbourhood partners",
        amountMinor: 24000,
        rationale: "Co-promote with fictional cafés and bookshops near the studio.",
      },
      {
        id: "budget_pottery_email",
        channel: "Email and reminders",
        amountMinor: 16000,
        rationale: "Remind interested sign-ups about remaining weekend spots.",
      },
    ],
  },
  creatives: {
    variants: [
      {
        id: "ad_pottery_beginner",
        angle: "Beginner-friendly",
        headline: "Your first bowl starts here",
        primaryText:
          "Join a relaxed weekend pottery workshop in Lisbon. We bring the clay, tools, and guidance — you bring the curiosity.",
        cta: "Book a weekend",
      },
      {
        id: "ad_pottery_reset",
        angle: "Weekend reset",
        headline: "Trade screens for clay",
        primaryText:
          "Spend a hands-on afternoon shaping a piece you can take home. Small groups and all materials included.",
        cta: "See dates",
      },
      {
        id: "ad_pottery_gift",
        angle: "Local gift",
        headline: "Give a creative afternoon",
        primaryText:
          "Treat a friend to a fictional Barro Studio workshop in Lisbon, with clay, glazing, and a finished keepsake included.",
        cta: "Gift a workshop",
      },
    ],
  },
};

export function cloneDraft(draft: CampaignDraft): CampaignDraft {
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

export function createProposal(draft: CampaignDraft): CampaignProposal {
  return { id: "proposal-1", revision: 1, draft: cloneDraft(draft) };
}

export function getCanonicalDraft(scenario: CanonicalScenario): CampaignDraft {
  switch (scenario) {
    case "shoe-launch":
      return cloneDraft(SHOE_LAUNCH_DRAFT);
    case "coffee-subscription":
      return cloneDraft(COFFEE_SUBSCRIPTION_DRAFT);
    case "pottery-workshop-error":
      return cloneDraft(POTTERY_WORKSHOP_DRAFT);
  }
}

/**
 * Documented, deterministic heuristics for free-form prompts (§4.6):
 * - Budget: find a currency marker, then prefer an amount adjacent to that
 *   marker (either side), falling back to a "budget ... N" phrase. `k` means
 *   thousands. Missing budget/currency falls back to €3,000 and records an
 *   assumption.
 * - Duration: first "<number|word> day(s)/week(s)/month(s)" phrase; weeks are
 *   7 days and months are 30 days. Out-of-range or missing durations fall back
 *   to 14 days with an assumption.
 * - Market: earliest explicit country/city keyword; otherwise
 *   "Global (English)" with an assumption.
 */
const CURRENCY_MARKER = /(€|£|\$|\b(?:eur|euros?|gbp|pounds?|usd|dollars?)\b)/i;
const CURRENCY_SYMBOL = "(?:€|£|\\$|\\b(?:eur|gbp|usd|euros?|pounds?|dollars?)\\b)";

function currencyFromMarker(marker: string): CurrencyCode {
  const lower = marker.toLowerCase();
  if (lower === "€" || lower.includes("eur") || lower.includes("euro")) {
    return "EUR";
  }
  if (lower === "£" || lower.includes("gbp") || lower.includes("pound")) {
    return "GBP";
  }
  return "USD";
}

interface ExtractedBudget {
  amountMinor: number;
  currency: CurrencyCode;
  budgetMissing: boolean;
  currencyMissing: boolean;
}

function extractBudget(rawGoal: string): ExtractedBudget {
  const markerMatch = CURRENCY_MARKER.exec(rawGoal);
  const currencyMissing = markerMatch === null;
  const currency = markerMatch ? currencyFromMarker(markerMatch[1] ?? "") : "EUR";

  const amountPatterns = [
    new RegExp(`${CURRENCY_SYMBOL}\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(k\\b)?`, "i"),
    new RegExp(`(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(k\\b)?\\s*${CURRENCY_SYMBOL}`, "i"),
    /\bbudget(?:\s+of)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k\b)?/i,
  ];

  for (const pattern of amountPatterns) {
    const match = pattern.exec(rawGoal);
    const amountText = match?.[1];
    if (!match || !amountText) {
      continue;
    }
    const parsed = parseAmountInputToMinor(amountText);
    if (parsed === null || parsed <= 0) {
      continue;
    }
    const minor = match[2] ? parsed * 1000 : parsed;
    if (Number.isSafeInteger(minor) && minor > 0) {
      return { amountMinor: minor, currency, budgetMissing: false, currencyMissing };
    }
  }

  return { amountMinor: 300000, currency, budgetMissing: true, currencyMissing };
}

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

function extractDuration(rawGoal: string): { durationDays: number; assumption: string | null } {
  const match =
    /\b(\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(day|days|week|weeks|month|months)\b/i.exec(
      rawGoal,
    );
  if (!match) {
    return {
      durationDays: 14,
      assumption: "Duration was not stated, so 14 days is assumed.",
    };
  }

  const countToken = (match[1] ?? "").toLowerCase();
  const count = /^\d+$/.test(countToken)
    ? Number.parseInt(countToken, 10)
    : (WORD_NUMBERS[countToken] ?? 0);
  const unit = (match[2] ?? "").toLowerCase();
  const multiplier = unit.startsWith("week") ? 7 : unit.startsWith("month") ? 30 : 1;
  const total = count * multiplier;

  if (!Number.isInteger(total) || total < 1 || total > 365) {
    return {
      durationDays: 14,
      assumption: "Duration was outside 1–365 days, so 14 days is assumed.",
    };
  }
  return { durationDays: total, assumption: null };
}

const MARKET_CUES: readonly { label: string; pattern: RegExp }[] = [
  {
    label: "United Kingdom",
    pattern: /\b(united kingdom|uk|u\.k\.?|britain|great britain)(?![a-z])/i,
  },
  { label: "Germany", pattern: /\b(germany|deutschland)\b/i },
  {
    label: "United States",
    pattern: /\b(united states|usa|u\.s\.a?\.?|u\.s\.?)(?![a-z])/i,
  },
  { label: "Portugal", pattern: /\bportugal\b/i },
  { label: "Lisbon, Portugal", pattern: /\b(lisbon|lisboa)\b/i },
  { label: "France", pattern: /\b(france|paris)\b/i },
  { label: "Spain", pattern: /\b(spain|madrid|barcelona)\b/i },
  { label: "Italy", pattern: /\b(italy|rome|milan)\b/i },
  { label: "Netherlands", pattern: /\b(netherlands|amsterdam)\b/i },
  { label: "Ireland", pattern: /\b(ireland|dublin)\b/i },
  { label: "Canada", pattern: /\b(canada|toronto|vancouver)\b/i },
  { label: "Australia", pattern: /\b(australia|sydney|melbourne)\b/i },
  { label: "Berlin", pattern: /\bberlin\b/i },
  { label: "London", pattern: /\blondon\b/i },
  { label: "New York", pattern: /\bnew york\b/i },
];

function extractMarket(rawGoal: string): { market: string; assumption: string | null } {
  let best: { label: string; index: number } | null = null;
  for (const cue of MARKET_CUES) {
    const match = cue.pattern.exec(rawGoal);
    if (!match) {
      continue;
    }
    if (best === null || match.index < best.index) {
      best = { label: cue.label, index: match.index };
    }
  }
  if (best) {
    return { market: best.label, assumption: null };
  }
  return {
    market: "Global (English)",
    assumption: "Market was not stated, so Global (English) is assumed.",
  };
}

function truncateText(text: string, max: number, fallback: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const base = cleaned.length === 0 ? fallback : cleaned;
  if (base.length <= max) {
    return base;
  }
  const sliced = base.slice(0, max).trimEnd();
  return sliced.length > 0 ? sliced : fallback.slice(0, max);
}

function extractProduct(rawGoal: string): string {
  const collapsed = rawGoal.replace(/\s+/g, " ").trim();
  const match =
    /\b(?:promote|launch|advertise|market|sell|fill|grow)\s+(?:a|an|the|our|my)?\s*(.+?)(?=\s+(?:in|for|with|over|on|at|to)\b|[.!?]|$)/i.exec(
      collapsed,
    );
  const candidate = match?.[1]?.trim() ?? "";
  return truncateText(candidate.length >= 2 ? candidate : collapsed, 80, "Your offer");
}

function splitMinorTotal(totalMinor: number, percents: readonly number[]): number[] {
  let allocated = 0;
  return percents.map((percent, index) => {
    if (index === percents.length - 1) {
      return totalMinor - allocated;
    }
    const part = Number((BigInt(totalMinor) * BigInt(percent)) / 100n);
    allocated += part;
    return part;
  });
}

export function buildGenericDraft(goal: string): CampaignDraft {
  const rawGoal = goal.replace(/\s+/g, " ").trim();
  const product = extractProduct(rawGoal);
  const budget = extractBudget(rawGoal);
  const duration = extractDuration(rawGoal);
  const marketResult = extractMarket(rawGoal);
  const market = marketResult.market;

  const assumptions: string[] = [];
  if (budget.budgetMissing) {
    assumptions.push(
      `Budget was not stated, so ${formatMoney(budget.amountMinor, budget.currency)} is assumed.`,
    );
  } else if (budget.currencyMissing) {
    assumptions.push("Currency was not stated, so EUR is assumed.");
  }
  if (duration.assumption) {
    assumptions.push(duration.assumption);
  }
  if (marketResult.assumption) {
    assumptions.push(marketResult.assumption);
  }

  const budgetChannels = [
    "Paid social",
    "Search ads",
    "Creator partnerships",
    "Email and referrals",
  ] as const;
  const budgetRationales = [
    "Reach a broad audience with clear creative and interest-based targeting.",
    "Capture people actively searching for relevant products and offers.",
    "Borrow trusted voices through fictional creator collaborations.",
    "Re-engage interested audiences with simple reminders and referrals.",
  ] as const;
  const budgetIds = [
    "budget_generic_social",
    "budget_generic_search",
    "budget_generic_creators",
    "budget_generic_email",
  ] as const;
  const amounts = splitMinorTotal(budget.amountMinor, [40, 30, 20, 10]);

  const objective = truncateText(`Promote ${product} in ${market}`, 120, "Promote your offer");
  const keyMessage = truncateText(
    `Introduce ${product} to ${market} with a clear, benefit-led message.`,
    240,
    "Share a clear, benefit-led message.",
  );
  const audienceSummary = truncateText(
    `Adults in ${market} who are open to ${product} and respond to clear, benefit-led offers.`,
    280,
    "Adults who are open to clear, benefit-led offers.",
  );

  return {
    brief: {
      product,
      objective,
      market,
      budget: { amountMinor: budget.amountMinor, currency: budget.currency },
      durationDays: duration.durationDays,
      keyMessage,
      assumptions: assumptions.slice(0, 5),
    },
    audience: {
      name: "Broad interest audience",
      summary: audienceSummary,
      ageMin: 18,
      ageMax: 54,
      locations: [truncateText(market, 40, "Global (English)")],
      interests: ["new products", "local offers", "weekend plans"],
      segments: [
        {
          id: "seg_generic_core",
          name: "Core audience",
          description: "People actively looking for an offer like this and ready to act soon.",
          sharePercent: 60,
        },
        {
          id: "seg_generic_explorers",
          name: "Broad explorers",
          description:
            "People open to discovering relevant products, services, and local experiences.",
          sharePercent: 40,
        },
      ],
      estimatedReachMin: 40000,
      estimatedReachMax: 120000,
    },
    budget: {
      currency: budget.currency,
      totalMinor: budget.amountMinor,
      lines: budgetChannels.map((channel, index) => ({
        id: budgetIds[index] ?? `budget_generic_${index}`,
        channel,
        amountMinor: amounts[index] ?? 0,
        rationale: budgetRationales[index] ?? "Allocate budget to reach the target audience.",
      })),
    },
    creatives: {
      variants: [
        {
          id: "ad_generic_benefit",
          angle: "Benefit-led",
          headline: truncateText(`Discover ${product}`, 60, "Discover your next option"),
          primaryText: truncateText(
            `Meet ${product} in ${market}. A clear, benefit-led offer that makes the next step easy.`,
            160,
            "A clear, benefit-led offer that makes the next step easy.",
          ),
          cta: "Learn more",
        },
        {
          id: "ad_generic_proof",
          angle: "Social proof",
          headline: truncateText(`${product}: a fresh choice`, 60, "A fresh choice"),
          primaryText: truncateText(
            `See why people in ${market} are paying attention. Simple details, clear value, and a direct way to act.`,
            160,
            "Simple details, clear value, and a direct way to act.",
          ),
          cta: "See details",
        },
        {
          id: "ad_generic_action",
          angle: "Action",
          headline: truncateText(`Ready for ${product}?`, 60, "Ready to get started?"),
          primaryText: truncateText(
            `Take the next step with ${product}. Start today and see what the offer can do for you.`,
            160,
            "Take the next step and see what the offer can do for you.",
          ),
          cta: "Get started",
        },
      ],
    },
  };
}

export function getDraftForScenario(scenario: MockScenario, goal: string): CampaignDraft {
  switch (scenario) {
    case "shoe-launch":
      return cloneDraft(SHOE_LAUNCH_DRAFT);
    case "coffee-subscription":
      return cloneDraft(COFFEE_SUBSCRIPTION_DRAFT);
    case "pottery-workshop-error":
      return cloneDraft(POTTERY_WORKSHOP_DRAFT);
    case "generic":
      return buildGenericDraft(goal);
  }
}
