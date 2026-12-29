# Campaign Copilot — Product & Technical Specification

- **Status:** Phase 1 baseline (implemented phase by phase; see §14)
- **Last updated:** 2026-12-28
- **Related:** [`AGENTS.md`](./AGENTS.md) · `README.md` (Phase 6)

## 1. Purpose

Campaign Copilot is a portfolio-quality demo for an AI-first frontend role in ad tech. A user states a
marketing goal in plain language. An agent turns it into a launch-ready campaign — audience, budget
split, and ad copy — while streaming its reply and showing each step as a tool-call card. Before
anything launches, the agent stops and asks the user to **Approve**, **Edit**, or **Reject**.

The demo is judged on four things:

1. **Frontend architecture** — typed agent boundary, pure state machine, small composable UI.
2. **Agent UX** — visible steps, structured editable output, honest status, safe human approval.
3. **Trustworthiness** — model output is untrusted data, tool arguments are validated with Zod, and
   nothing launches without approval.
4. **Craft** — accessible, responsive, tested, static-export friendly.

### Product principles

- **The UI is the deliverable, not a transcript.** Agent output becomes real, editable interface
  components as each step completes.
- **Human approval is a hard gate.** `launch_campaign` cannot run before an explicit approval of the
  current proposal revision.
- **Demo-first.** The default experience needs no key, network, or backend.
- **Honest by default.** The UI is labelled **Demo mode**; mock launches are labelled simulated.
- **Boring primitives.** Native controls, a reducer, Zod, and `fetch` over extra dependencies.

## 2. Decisions locked in Phase 1

| Topic | Decision |
| --- | --- |
| GitHub Pages | Env-driven build. CI sets `NEXT_PUBLIC_BASE_PATH=/${repository name}`; README uses `https://YOUR_USERNAME.github.io/campaign-copilot/` until the owner provides their username. |
| Recoverable error | The **third example prompt** deterministically fails `suggest_audience` once; **Retry** succeeds and finishes the flow. Labelled in the starter UI. |
| Visual direction | **Editorial campaign desk**: warm neutral canvas, ink typography, serif display type, restrained vermilion accent, document-like cards, light and dark themes. |

## 3. Scope

### 3.1 In scope

- Single-page App Router UI, statically exported (`output: "export"`), English only, fictional data.
- Goal intake with three example prompts, streaming agent reply, and four pipeline tool cards:
  `analyze_brief`, `suggest_audience`, `plan_budget`, `draft_creatives`, plus the gated
  `launch_campaign` step.
- Real UI for results: brief summary, editable audience card, editable budget table, three editable
  ad copy variants.
- Approval dock with Approve, Edit, Reject; edit → save (new revision) → approve/reject.
- Stop generation, retry failed step, start over.
- `AgentClient` interface with two adapters: deterministic `MockAgent` (default) and optional
  `OpenAICompatibleAgent` configured in memory.
- Dark/light themes, responsive from 360px, keyboard access, visible focus, live announcements.
- Unit/component tests (Vitest + RTL), Playwright E2E, GitHub Actions CI + Pages deployment, docs.

### 3.2 Out of scope / non-goals

- No backend, API routes, server actions, Edge functions, database, auth, or persistence.
- No real ad-platform integration, spending, or external side effects. "Launch" is always simulated
  and labelled as such.
- No accounts, campaign history, analytics, i18n, image generation, real market data, or ad review.
- No arbitrary agent tools or free-form HTML/Markdown rendering of model output.
- No OpenAI SDK, state library, UI kit, icon package, or animation library. The only runtime
  dependency beyond Next/React is Zod.

## 4. User experience

### 4.1 Visual direction

An editorial "campaign desk": warm paper neutrals, near-black ink, a restrained vermilion accent,
serif display headings, clean sans UI text, monospace metadata labels, hairline rules, numbered
sections, and document-like cards. Dark mode uses deep warm charcoal, not pure black.

- Colors live as semantic CSS custom properties exposed to Tailwind (surfaces, text, border, accent,
  success, warning, danger, focus). Both themes meet WCAG AA contrast (4.5:1 body text, 3:1 large
  text and UI boundaries). Status is never conveyed by color alone (icon + label).
- Fonts: editorial serif for display headings, humanist sans for UI/body, monospace for step labels
  and numbers. Self-hosted via the framework font pipeline if network is available at build time;
  otherwise metric-compatible/system fallbacks. No runtime font CDN requests.
- Motion is limited to a streaming caret, tool-card status transitions, and short enter fades; all
  are disabled under `prefers-reduced-motion: reduce`.
- Theme: light/dark toggle in the header. Initial theme follows stored preference (`localStorage`
  key `cc-theme`, theme only — never agent settings) or `prefers-color-scheme`. The choice applies
  before paint via a small inline script; the toggle exposes `aria-pressed`.

### 4.2 Layout and responsive behavior

- **Header:** masthead "Campaign Copilot", a persistent mode badge ("Demo mode" or "Live model"),
  mode/settings button (enabled only while idle), theme toggle. A skip link precedes it.
- **Idle:** editorial hero with a one-sentence value proposition; goal composer (labelled textarea,
  500-character limit, submit button "Build my campaign"); three example prompt buttons labelled
  with a scenario tag (the third says it demonstrates an error and retry); compact "How it works"
  strip (Analyze → Audience → Budget → Creatives → You approve).
- **Active workspace:** two columns at `lg` (≥1024px): a narrower **Agent activity** column
  (goal recap, streamed narrative, ordered tool-step cards, Stop button) and a wider **Campaign
  workspace** column (brief strip and Audience, Budget, Creative cards). Below `lg`, the columns
  stack in that order. On mobile the tool list stays compact so results are reachable quickly.
- **Artifact cards** appear as soon as their tool succeeds, each with a heading, status-free content,
  and skeletons/labels for unreached stages. Native inputs are shown in edit mode; review mode shows
  readable values.
- **Approval dock:** rendered in `awaiting_approval`, `editing`, `launching`, `rejecting`, and as
  outcome panels for `launched`/`rejected`; sticky to the bottom of the viewport with an opaque
  backdrop, safe bottom padding, and page bottom padding so it never permanently hides content.
  At 360px its buttons wrap without overflow. It is the only place campaign decisions are made.
- **No horizontal page scroll at 360px.** The budget table stays a semantic `<table>` with compact
  widths at 360px; the approval dock, header, and controls wrap.
- **Start over** is available in the activity header/outcome panels whenever a run exists and is not
  in `launching`/`rejecting`; it aborts any active stream, clears run data, and returns to idle with
  the composer prefilled with the previous goal. It also clears the "please approve" state.

### 4.3 Primary flow

1. User types a goal (or activates an example; examples populate the composer and start the run
   immediately) and submits.
2. Agent narrative streams word-by-word. Tool cards move `pending → running → done`; the matching
   artifact card fills in on `done`. Cards render in first-appearance order.
3. After `draft_creatives`, the agent streams a short hand-off, emits `approval_required`, and stops.
   A pending, **locked** `launch_campaign` card appears with "Waiting for approval".
4. Approval dock asks: "Approve, edit, or reject this campaign. Nothing launches until you
   approve." Actions: **Approve campaign**, **Edit proposal**, **Reject**.
5. Approve → `launch_campaign` runs (`running → done`), a confirmation streams, outcome becomes
   **launched** with campaign id and a clear "Simulated launch — no ads were purchased" label.
   Reject → no launch tool runs; outcome becomes **rejected**. Edit → see §4.5.
6. From any outcome the user can start over.

### 4.4 Controls and failure recovery

- **Stop generation:** visible only while drafting/retrying (`running`). It aborts the stream
  immediately and enters `stopped`; running/pending steps become `cancelled`, completed artifacts
  stay visible read-only, no approval dock is offered. Only start over proceeds.
- **Retry failed step:** when a step fails and the error is retryable, the failed card shows the safe
  error message and a **Retry step** button; `step_failed` also shows it prominently. Retry reuses
  the same card/step id, sends prior completed artifacts as context, then continues the remaining
  pipeline. Non-retryable failures offer start over only.
- **Fatal error:** transport/adapter errors without a step context enter `error`, show a plain-text
  explanation (no secrets), and offer start over (goal prefilled).
- **Start over:** described in §4.2. During `launching`/`rejecting` it is disabled because an
  approval decision is being committed.

### 4.5 Editing and approval rules

- `Edit proposal` snapshots the current proposal into an edit buffer, unlocks all artifact fields
  (audience, budget, ad copy), and enters `editing`. The previously approved-ready snapshot is never
  mutated in place.
- **Save changes** validates the whole draft with the same Zod schemas used for agent output. If
  valid it replaces the draft, increments `revision` by 1, marks `edited = true`, clears the buffer,
  and returns to `awaiting_approval`. The dock shows "Revision N — approval required".
- **Discard edits** restores the snapshot and returns to `awaiting_approval` with no revision bump.
- Approve is never available while editing. `Approve campaign` exists only in `awaiting_approval`
  and submits the saved proposal exactly as displayed. `Reject` is available in both
  `awaiting_approval` and `editing` (always rejects the saved proposal, ignoring unsaved edits).
- Invalid edits show field-level messages, `aria-invalid`, and a dock summary; Save is disabled.
- Review mode renders values as text, not disabled inputs. Edit mode focuses the first field.

### 4.6 Examples, mock scenarios, and free-form prompts

Canonical prompts (exact copy in UI and tests):

| # | Label | Prompt | Mock scenario |
| --- | --- | --- | --- |
| 1 | New product launch | "Promote a new running shoe in Germany with a budget of €5,000 over two weeks." | Happy path, curated fixture |
| 2 | Subscription growth | "Launch a sustainable coffee subscription in the UK with £3,000 over one month." | Happy path, curated fixture |
| 3 | Demo: error + retry | "Fill weekend pottery workshops in Lisbon with a budget of €1,200 over the next 10 days." | `suggest_audience` fails once (retryable), then succeeds |
| — | Custom goal | Any other non-empty input up to 500 chars | Heuristic extraction + generic templates |

- **Scenario selection:** `MockAgent` normalizes the goal (trim, collapse whitespace, lowercase,
  normalize curly quotes, strip terminal punctuation) and matches the three canonical prompts.
  Matching is deterministic. All other goals use the generic path, even if they mention similar
  words. All brands, audiences, reach figures, and performance assumptions are fictional.
- **Curated fixture contents:** each produces a complete, coherent draft (brief, audience with
  segments, 4-line budget summing to the stated total in minor units, 3 distinct ad variants).
  The UK example uses GBP; the Lisbon example uses EUR. Ad copy is English.
- **Recoverable error:** for canonical prompt 3, during the first `start` stream only,
  `suggest_audience` emits `tool_pending → tool_running → tool_failed` with
  `{ code: "TOOL_TIMEOUT", message: "The audience insights service timed out. Retry this step to continue.", retryable: true }`
  followed by `run_failed`. `run_failed.failedStep.attempt` is `1`. Retry emits
  `tool_pending → tool_running → tool_succeeded` on the same `stepId` with attempt 2, then continues
  with `plan_budget`, `draft_creatives`, and `approval_required`. Any later retry attempt succeeds.
  Starting over resets the scenario, so the failure happens again on the next start.
- **Generic path:** extracts currency + budget, duration, and market cues with simple documented
  regex/keyword rules in `mock-agent` fixtures; the result is deterministic. Missing values fall
  back to: budget **€3,000**, duration **14 days**, market **"Global (English)"**; each fallback is
  listed in `brief.assumptions`. The budget always sums correctly and three variants are produced.

### 4.7 Agent modes

- **Demo mode (default):** uses `MockAgent`; persistent "Demo mode" badge; helper text states
  responses are scripted and launches are simulated. Works offline after page load.
- **Live model (optional, Phase 5):** opened from an accessible settings dialog while idle. Fields:
  mode radio (Demo / Live), Base URL, Model, API key (password field with show/hide, no
  autocomplete). Requires HTTPS URL (HTTP allowed only for `localhost`/`127.0.0.1`), no embedded
  credentials, query string, or fragment, and non-empty model and key. Inline warning: the key stays in this tab's memory only, is sent directly to the entered
  endpoint, and is never stored by the app; providers must allow browser CORS. Connecting validates
  and stores config in React memory only. Switching to Demo clears live config and key. Reloading
  returns to Demo mode. Mode/settings changes reset the workspace to idle. The single workspace mode
  is also the active `AgentClient`; requests use the same state machine.

### 4.8 Accessibility and interaction quality bar

- Target WCAG 2.2 AA. Semantic landmarks (`header`, `main`, `footer`), one `h1`, ordered headings,
  skip link to `main`, visible 2px focus ring with offset on every interactive control, logical
  tab order, minimum 24×24px targets (primary actions ~44px high).
- Tool steps are an ordered list; each card has an icon, text status, and `aria-busy` while running.
  Decorative icons are `aria-hidden`.
- **Streamed text announcements:** visible narrative streams word-by-word but is not itself a live
  region. A persistent visually hidden `aria-live="polite"` announcer mirrors completed sentences
  (throttled to at most one update per ~600 ms) and flushes the remainder when a message ends.
  A separate polite `role="status"` channel announces concise step/run changes ("Analyzing brief —
  running", "Audience failed", "Approval required"). No duplicate announcement of the same event.
- **Focus management:** submitting moves focus to the activity status heading; approval moves focus
  to the dock heading (`tabIndex={-1}`) and announces it; Edit focuses the first field; errors focus
  the retry button (or error heading if not retryable); terminal outcomes focus the outcome heading;
  start over focuses the composer. Focus never moves on every streamed delta.
- Forms use real `<label>`s, `aria-describedby` for hints/errors, `aria-invalid`, and error summaries
  where needed. Icon-only buttons (theme, show/hide key) have accessible names. Dialogs trap focus,
  close on Escape, and restore focus.
- `prefers-reduced-motion` removes non-essential transitions. Sticky dock does not obscure focused
  controls (`scroll-padding-bottom`/`scroll-margin`). At 200% zoom and 360px width content reflows
  without horizontal page scrolling.
- Copy is concise, active, and honest about what is simulated. Empty, loading, and error states
  always say what happened and what the user can do next.

## 5. Domain model

All monetary values are stored as **integer minor units** (cents/pence) to avoid floating-point
errors; formatting uses `Intl.NumberFormat`. Zod schemas in `src/lib/agent/schemas.ts` are the single
source of truth for runtime validation; TypeScript types are inferred or checked against them.
Every string is trimmed and rendered only as React text.

```ts
export type CurrencyCode = 'EUR' | 'GBP' | 'USD';
export type ToolName =
  | 'analyze_brief' | 'suggest_audience' | 'plan_budget' | 'draft_creatives' | 'launch_campaign';

export interface BriefAnalysis {
  product: string;                 // 2–120 chars
  objective: string;               // 2–120
  market: string;                  // 2–80
  budget: { amountMinor: number; currency: CurrencyCode }; // amountMinor: positive int
  durationDays: number;            // int 1–365
  keyMessage: string;              // 5–240
  assumptions: string[];           // 0–5 items, each 3–200
}

export interface AudienceSegment {
  id: string; name: string; description: string; sharePercent: number; // 1–100; sum = 100
}
export interface AudiencePlan {
  name: string;                    // 2–80
  summary: string;                 // 10–280
  ageMin: number;                  // int 13–99
  ageMax: number;                  // int 13–99, ageMin <= ageMax
  locations: string[];             // 1–10 items, each 2–40
  interests: string[];             // 1–12 items, each 2–40
  segments: AudienceSegment[];     // 1–5 items, unique ids, sharePercent sums to 100
  estimatedReachMin: number;       // positive int <= estimatedReachMax
  estimatedReachMax: number;
}

export interface BudgetLine {
  id: string; channel: string;     // channel 2–60
  amountMinor: number;             // int >= 0
  rationale: string;               // 5–200
}
export interface BudgetPlan {
  currency: CurrencyCode;
  totalMinor: number;              // positive int
  lines: BudgetLine[];             // 2–8 items, unique ids, sum(amountMinor) === totalMinor
}

export interface AdVariant {
  id: string; angle: string;       // 2–60
  headline: string;                // 1–60
  primaryText: string;             // 1–160
  cta: string;                     // 1–24
}
export interface CreativeSet {
  variants: AdVariant[];           // exactly 3, unique ids
}

export interface CampaignDraft {
  brief: BriefAnalysis; audience: AudiencePlan; budget: BudgetPlan; creatives: CreativeSet;
}

export interface LaunchConfirmation {
  campaignId: string;              // e.g. "cmp_demo_001"
  name: string;
  status: 'launched';
  market: string;
  currency: CurrencyCode;
  totalMinor: number;
  durationDays: number;
  variantCount: number;
  simulated: true;
}

export interface CampaignProposal {
  id: string;                      // e.g. "proposal-1"
  revision: number;                // int >= 1; incremented only on Save changes
  draft: CampaignDraft;
}
```

**Edit validation.** Audience fields editable: name, summary, ageMin/ageMax, locations and
interests (comma-separated lists parsed with trimming, empty items removed, duplicates removed
case-insensitively). Segments and reach are read-only. Budget: channel text and amount are editable;
share % is derived (one decimal, `Intl.NumberFormat` percent) and read-only. Table footer shows
`Allocated`, `Total`, and `Remaining`/`Over by`; Save is blocked until amounts sum exactly to
`totalMinor` and every channel is valid. Creatives: headline (60), primaryText (160), and cta (24)
are editable with live character counts; angle and variant count are fixed. A "Reset to suggested
values" action restores the edit buffer from the proposal snapshot (while editing).

## 6. Agent layer

### 6.1 Interface

```ts
export interface AgentStreamOptions { signal?: AbortSignal; }

export interface AgentClient {
  readonly kind: 'mock' | 'openai-compatible';
  stream(request: AgentRequest, options?: AgentStreamOptions): AsyncIterable<AgentEvent>;
}

export type AgentRequest =
  | { type: 'start'; goal: string }
  | { type: 'retry_step'; goal: string; failedStep: FailedStep; completedDraft: PartialCampaignDraft }
  | { type: 'approve'; goal: string; proposal: CampaignProposal; edited: boolean }
  | { type: 'reject'; goal: string; proposal: CampaignProposal; edited: boolean };

export interface FailedStep { stepId: string; tool: ToolName; attempt: number; error: AgentError; }
export interface PartialCampaignDraft {
  brief?: BriefAnalysis; audience?: AudiencePlan; budget?: BudgetPlan; creatives?: CreativeSet;
}

export type AgentErrorCode =
  | 'TOOL_TIMEOUT' | 'TOOL_FAILED' | 'INVALID_TOOL_ARGUMENTS' | 'MODEL_OUTPUT_INVALID'
  | 'AUTH_FAILED' | 'RATE_LIMITED' | 'NETWORK_ERROR' | 'BAD_REQUEST' | 'UNKNOWN';

export interface AgentError {
  code: AgentErrorCode;
  message: string;   // safe, plain-text, user-facing; never raw provider bodies or secrets
  retryable: boolean;
}
```

The interface is stateless per call: the UI owns the run and passes the context needed for retry or
a decision. Adapters must not perform side effects for `start` or `retry_step` beyond simulated work,
and a launch may only be produced in response to an `approve` request.

### 6.2 Events

```ts
export interface ToolResultMap {
  analyze_brief: BriefAnalysis;
  suggest_audience: AudiencePlan;
  plan_budget: BudgetPlan;
  draft_creatives: CreativeSet;
  launch_campaign: LaunchConfirmation;
}

type ToolSucceededEvent = {
  [K in ToolName]: {
    type: 'tool_succeeded'; stepId: string; tool: K;
    summary: string; result: ToolResultMap[K];
  };
}[ToolName];

export type AgentEvent =
  | { type: 'run_started'; goal: string }
  | { type: 'text_delta'; delta: string }
  | { type: 'tool_pending'; stepId: string; tool: ToolName }
  | { type: 'tool_running'; stepId: string; tool: ToolName }
  | ToolSucceededEvent
  | { type: 'tool_failed'; stepId: string; tool: ToolName; error: AgentError; attempt: number }
  | { type: 'approval_required'; proposal: CampaignProposal }
  | { type: 'run_completed'; outcome: 'launched' | 'rejected' }
  | { type: 'run_failed'; error: AgentError; failedStep: FailedStep | null };
```

| Event | Meaning |
| --- | --- |
| `run_started` | First event of every stream call (start, retry, approve, reject). |
| `text_delta` | Plain-text narrative fragment. Appended to the active assistant message. May contain newlines; never HTML. |
| `tool_pending` | A step card exists and is queued. Re-emitting an existing `stepId` resets that card (used by retry). |
| `tool_running` | Step execution began. `launch_campaign` uses the fixed `stepId` `"launch_campaign"`. |
| `tool_succeeded` | Validated typed result plus a short human summary. The artifact/confirmation is now available. |
| `tool_failed` | Step failed; safe error plus attempt number. |
| `approval_required` | Terminal (pause) event for drafting/retry streams. Contains the complete validated proposal. |
| `run_completed` | Terminal event for decision streams: `launched` or `rejected`. |
| `run_failed` | Terminal error event. `failedStep` is present for tool/validation failures, `null` for fatal errors. |

**Stream contracts**

- Every stream starts with `run_started`. Exactly one terminal event ends a non-aborted stream:
  `approval_required`, `run_completed`, or `run_failed`. An aborted stream may simply stop; the UI
  discards any late events.
- `start` (happy path): `run_started` → narrative + four steps, each
  `tool_pending → tool_running → tool_succeeded` → hand-off narrative → `approval_required`.
  `launch_campaign` is **not** emitted during drafting; the UI renders its locked pending card from
  `approval_required`.
- `start` (failure path): ends with `tool_failed` → `run_failed { error, failedStep }`. Prior
  completed steps remain done.
- `retry_step`: begins with `tool_pending` for `failedStep.stepId` (same step id/tool), completes
  it, then continues the remaining pipeline and ends with `approval_required` (or another
  `tool_failed → run_failed`). It must not re-emit already completed steps. After retrying
  `suggest_audience`, the next events are for `plan_budget` and `draft_creatives`.
- `approve`: `run_started` → `tool_running` (`launch_campaign`) → `tool_succeeded` (validated
  `LaunchConfirmation`) → confirmation narrative → `run_completed { outcome: "launched" }`.
- `reject`: `run_started` → short narrative → `run_completed { outcome: "rejected" }`; no
  `launch_campaign` events and no launch confirmation.
- All tool results are validated with their Zod schema inside the adapter before emission. Invalid
  output is never emitted as `tool_succeeded`; it becomes `tool_failed` with code
  `INVALID_TOOL_ARGUMENTS` or `MODEL_OUTPUT_INVALID` followed by `run_failed`.

### 6.3 MockAgent (default)

- Deterministic: no randomness and no clock reads in content, IDs, or ordering. `stepId` values are
  fixed: `analyze_brief`, `suggest_audience`, `plan_budget`, `draft_creatives`, `launch_campaign`.
  Same request and same scenario always produce the same non-timing events. Delays are injected
  (`MockAgentOptions.sleep?: (ms: number, signal?: AbortSignal) => Promise<void>`); tests pass a
  zero-delay resolver, production uses an abort-aware timer.
- Realistic default timing: narrative chunks of 2–4 words every ~25–40 ms; each step has
  `tool_pending` → ~250 ms → `tool_running` → ~650–900 ms → `tool_succeeded`. Drafting takes roughly
  6–9 seconds; launch takes ~900 ms. Abort checks happen before/after every delay and every chunk;
  an aborted sleep rejects/returns promptly with `AbortError`, ending the generator.
- Scenarios: the three canonical fixtures and the generic heuristic path from §4.6. The error
  scenario fails `suggest_audience` once per fresh `start` stream (tool attempt 1, retryable); a
  `retry_step` request completes the same step on attempt 2 and continues. Approve validates the
  supplied proposal/draft shape and emits
  `LaunchConfirmation` with `campaignId: "cmp_demo_001"`, `simulated: true`, using the proposal's
  (possibly edited) market, budget, duration, and campaign name. Reject never launches.
- Safe errors: user-facing mock error messages are plain text from the scenario/fixtures.

### 6.4 OpenAICompatibleAgent (optional, Phase 5)

- Configured only in memory: `{ baseUrl, model, apiKey }`. Requests go directly from the browser to
  `POST {baseUrl}/chat/completions` (normalize trailing slashes) with `Authorization: Bearer <key>`,
  `Content-Type: application/json`, `stream: true`, `messages`, `tools`, and a forced tool call for
  the next pipeline step (`tool_choice: { type: "function", function: { name } }`). No server proxy.
- Each of the four drafting steps is an OpenAI function tool whose parameters JSON schema mirrors
  the corresponding Zod schema (`analyze_brief` → `BriefAnalysis`, `suggest_audience` →
  `AudiencePlan`, `plan_budget` → `BudgetPlan`, `draft_creatives` → `CreativeSet`). The adapter
  forces the next expected tool, streams narrative `delta.content` as `text_delta`, accumulates
  `delta.tool_calls` argument fragments, parses JSON, and validates arguments with Zod plus
  cross-field rules (currency/total consistency with the brief, budget sums, segment shares) before
  emitting `tool_pending → tool_running → tool_succeeded`. Prior validated results are fed back as
  tool messages (and summarized in the system prompt) for subsequent rounds. After four validated
  results it stops and emits `approval_required` — never `launch_campaign`.
- Retry resumes at `failedStep.tool` using `completedDraft` as context (same `stepId`), then
  finishes remaining tools. Invalid JSON, wrong tool name, missing fields, or failed cross-field
  checks produce a safe `INVALID_TOOL_ARGUMENTS` failure (`retryable: true`) and never partially
  update the UI. Max 4 tool rounds per stream; cap streamed narrative length (8,000 chars) and tool
  argument length (32,000 chars) to avoid unbounded memory.
- SSE parsing: `fetch` + `ReadableStream` reader + `TextDecoder({ stream: true })`, buffering partial
  lines, handling `data: [DONE]`, multiple `data:` lines, and JSON parse errors. Network/CORS
  failures → `NETWORK_ERROR` (`retryable: true`, message mentions CORS as a possible cause);
  401/403 → `AUTH_FAILED`, 429 → `RATE_LIMITED`, other non-2xx → `BAD_REQUEST`/`UNKNOWN`, all with
  safe non-sensitive messages. AbortSignal cancels the fetch/reader.
- Required limits: base URL must be `https:` (or `http:` on localhost/127.0.0.1), no embedded
  credentials, query string, or fragment; API key/model non-empty. Document that providers must support SSE streaming, function
  tool calling with named `tool_choice`, and browser CORS. Approval decisions (`approve`/`reject`)
  are enforced locally and deterministically by the adapter — it does not ask the model to decide
  whether to launch. Launch remains simulated and labelled.
- Tests use an injected `fetch` with scripted SSE streams; no real keys or network are used in CI.

### 6.5 Security and trust boundaries

- **Model and provider output is untrusted.** Render it only as React text nodes. No
  `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or Markdown/HTML rendering. URLs
  from model output are never turned into links. Tool names must be allow-listed; tool arguments
  and final `approval_required` drafts are Zod-validated.
- **API key handling.** The key lives only in React state/refs and request headers for the current
  tab. Never store it in localStorage/sessionStorage/IndexedDB/cookies/URL/history; never log it
  (no `console.log` of config, headers, request bodies, or raw provider errors); never send it
  anywhere except the configured base URL; never include it in analytics (none exist) or error UI.
  Reload, switching to Demo, or clearing the field removes it from memory as soon as references are
  dropped. No key is needed or accepted for Demo mode.
- **Approval invariant.** Only an explicit `Approve campaign` action on a valid, saved proposal
  sends `{ type: "approve" }`. `Edit proposal` invalidates readiness via revisioning; `Reject`,
  Stop, and errors never emit launch events. `launch_campaign` is simulated; no external network
  call is made by either adapter on launch.
- No analytics, trackers, remote images, or runtime third-party requests in Demo mode. External
  links, if any, use `rel="noopener noreferrer"` and are static documentation links.
- Client-side limits: goal ≤ 500 characters; narrative and tool-argument caps in §6.4; strict
  TypeScript and schema parsing at every boundary.

## 7. Client state machine

Implemented as a pure reducer in `src/lib/state/run-machine.ts`; a hook (`use-campaign-run.ts`)
owns the `AbortController`, async iteration, and focus side effects. Components dispatch actions and
render derived state; they contain no stream logic.

### 7.1 State shape

```ts
type RunStatus =
  | 'idle' | 'running' | 'step_failed' | 'awaiting_approval' | 'editing'
  | 'launching' | 'rejecting' | 'launched' | 'rejected' | 'stopped' | 'error';

type ToolStepStatus = 'pending' | 'running' | 'done' | 'error' | 'cancelled';

interface ToolStep {
  stepId: string; tool: ToolName; status: ToolStepStatus;
  summary?: string; error?: AgentError; attempt?: number;
}

interface NarrativeMessage { id: string; role: 'agent' | 'system'; text: string; streaming: boolean; }

interface RunState {
  status: RunStatus;
  goalInput: string;                 // composer value (idle), 0–500 chars
  goal: string | null;               // submitted goal
  activeRequest: AgentRequest['type'] | null;
  messages: NarrativeMessage[];
  steps: ToolStep[];                 // first-appearance order
  draft: PartialCampaignDraft;       // brief/audience/budget/creatives as they complete
  proposal: CampaignProposal | null; // saved proposal awaiting decision
  editBuffer: CampaignDraft | null;  // non-null only while editing
  edited: boolean;                   // true after at least one saved edit
  failedStep: FailedStep | null;
  error: AgentError | null;
  launchResult: LaunchConfirmation | null;
}
```

- `activeRequest` drives labels: `start`/`retry_step` → drafting, `approve` → launching, `reject` →
  rejecting. `steps` never contains duplicate `stepId`s; a repeated `tool_pending` resets the card.
- On `approval_required`, the reducer validates the proposal, stores it, and upserts a
  `launch_campaign` step as `pending` (locked, "Waiting for approval") if absent.
- On `reject` completion the `launch_campaign` step becomes `cancelled` ("Not launched"). On Stop,
  every `pending`/`running` step becomes `cancelled`. On launch success it becomes `done`.
- Draft artifacts are filled only from validated `tool_succeeded` results. `summary` strings are
  plain text. Reset to initial state on start over, preserving `goalInput = previous goal`.

### 7.2 States

| Status | Meaning | Available user actions |
| --- | --- | --- |
| `idle` | No run; composer and examples shown. | Edit goal, submit, run example, open settings, toggle theme. |
| `running` | A `start` or `retry_step` stream is active. Stop visible. | Stop, Start over (disables settings/examples). |
| `step_failed` | Tool/validation failure paused the pipeline. | Retry step (if `error.retryable`), Start over. |
| `awaiting_approval` | Draft complete; `launch_campaign` locked; proposal revision N saved. | Approve campaign, Edit proposal, Reject, Start over. |
| `editing` | Edit buffer unlocked; saved proposal unchanged. | Edit fields, Save changes (if valid), Discard edits, Reject, Start over. |
| `launching` | Approved proposal is running `launch_campaign`. | None (Start over disabled); Stop hidden. |
| `rejecting` | Reject decision is being acknowledged. | None (Start over disabled). |
| `launched` | Launch confirmed (simulated) with `LaunchConfirmation`. | Start over. |
| `rejected` | Rejected; nothing launched. | Start over. |
| `stopped` | Generation aborted by user; partial work retained read-only. | Start over. |
| `error` | Fatal non-step error; no retry step. | Start over. |

### 7.3 Transitions

| Current | Action / event | Guard | Next | Effects |
| --- | --- | --- | --- | --- |
| `idle` | `SET_GOAL_INPUT` | ≤ 500 chars | `idle` | Update composer. |
| `idle` | `SUBMIT_GOAL` / `RUN_EXAMPLE` | trimmed goal 1–500 chars | `running` | Reset run fields; set `goal`, `activeRequest="start"`; start `start` stream. |
| `running` | `TEXT_DELTA` | active stream | `running` | Append to active agent message (create one lazily). |
| `running` | `TOOL_PENDING` / `TOOL_RUNNING` | active stream | `running` | Upsert step status. |
| `running` | `TOOL_SUCCEEDED` | active stream, result valid | `running` | Step `done`; update matching draft artifact (or `launchResult`). |
| `running` | `TOOL_FAILED` | active stream | `running` | Step `error`; record safe error (terminal `run_failed` follows). |
| `running` | `APPROVAL_REQUIRED` | draft complete & valid | `awaiting_approval` | Store proposal, `activeRequest=null`; add locked `launch_campaign` pending step; focus dock; announce. |
| `running` | `RUN_FAILED` | `failedStep !== null` | `step_failed` | Record `failedStep`/`error`; ensure matching step is `error`; focus Retry. |
| `running` | `RUN_FAILED` | `failedStep === null` | `error` | Record `error`; cancel unfinished steps; focus error heading. |
| `running` | `STOP_GENERATION` | active stream | `stopped` | Abort stream; cancel pending/running steps; invalidate stale events; focus stopped heading. |
| `step_failed` | `RETRY_STEP` | `failedStep.error.retryable` | `running` | Clear error; set `activeRequest="retry_step"`; stream `retry_step` with failed step + `completedDraft`. |
| `awaiting_approval` | `EDIT_PROPOSAL` | proposal exists | `editing` | Deep-copy proposal draft to `editBuffer`; focus first field. |
| `editing` | `UPDATE_EDITOR` | valid field path | `editing` | Update `editBuffer` immutably; validation is derived. |
| `editing` | `RESET_EDITS` | buffer exists | `editing` | `editBuffer = clone(proposal.draft)`. |
| `editing` | `DISCARD_EDITS` | buffer exists | `awaiting_approval` | Drop buffer; proposal unchanged; focus dock heading. |
| `editing` | `SAVE_EDITS` | full draft valid | `awaiting_approval` | `proposal = { ...proposal, revision: revision + 1, draft: editBuffer }`; `edited=true`; drop buffer; focus dock heading. |
| `awaiting_approval` | `APPROVE` | valid saved proposal | `launching` | `activeRequest="approve"`; stream `approve` with saved proposal + `edited`. |
| `awaiting_approval` / `editing` | `REJECT` | proposal exists | `rejecting` | Drop buffer; `activeRequest="reject"`; stream `reject` with saved proposal + `edited`. |
| `launching` | `TOOL_RUNNING` / `TOOL_SUCCEEDED` | launch step | `launching` | Update `launch_campaign` card; store `launchResult`. |
| `launching` | `RUN_COMPLETED { outcome: "launched" }` | `launchResult` present | `launched` | Clear active request; focus outcome heading. |
| `rejecting` | `RUN_COMPLETED { outcome: "rejected" }` | — | `rejected` | Cancel `launch_campaign` step; clear active request; focus outcome heading. |
| `launching` / `rejecting` | `RUN_FAILED` / stream throw | — | `error` | Safe error; outcome never shown as success. |
| any non-idle except `launching` / `rejecting` | `START_OVER` | — | `idle` | Abort any active stream; reset run fields; `goalInput = goal ?? goalInput`; focus composer. |

Any other action/event is ignored (and covered by reducer tests). `launching`/`rejecting` reject
`STOP_GENERATION`, `EDIT_PROPOSAL`, `APPROVE`, `REJECT`, and `START_OVER`.

### 7.4 Stream runner rules

- A single `runStream(request)` helper in the hook creates an `AbortController`, stores it in a ref,
  and increments a monotonically increasing `streamToken`. Every dispatched stream event is tagged
  with that token; the reducer/runner ignores events when the token is stale, when the request was
  aborted, or when the state no longer accepts that request. This prevents late events after Stop or
  Start over from mutating state.
- Stop and Start over call `controller.abort()`. A stopped generator's `AbortError` is swallowed;
  it never enters `error`. Adapters must stop promptly on abort.
- The runner iterates with `for await`, dispatches mapped actions, and on normal exhaustion without a
  terminal event enters `error` ("The agent stopped unexpectedly"). Thrown non-abort errors map to a
  safe `UNKNOWN` error. Cleanup clears the controller ref and active token.
- Focus management is driven by state transitions (e.g. a `useEffect` keyed on status/request
  sequence), never by raw `text_delta` events.
- `launching`/`rejecting` are short local decision streams; they are not cancellable and their
  failure path is Start over via `error`.

## 8. Architecture

```text
src/
  app/                 layout.tsx, page.tsx, globals.css (App Router, static export)
  components/          GoalComposer, ExamplePrompts, AgentActivity, NarrativeStream, ToolCard,
                       AudienceCard, BudgetTable, CreativeCard, BriefStrip, ApprovalDock,
                       ModeDialog, ThemeToggle, ui primitives (Button, Badge, Icon, ...)
  hooks/               use-campaign-run.ts, use-theme.ts
  lib/
    agent/             types.ts, schemas.ts, errors.ts, mock-agent.ts, mock-fixtures.ts,
                       openai-agent.ts, sse.ts, index.ts
    campaign/          budget.ts (minor-unit math/formatting), draft-validation.ts, format.ts
    state/             run-machine.ts, initial-state.ts, selectors.ts
e2e/                   Playwright specs
scripts/serve-out.mjs  Static preview server honoring NEXT_PUBLIC_BASE_PATH
```

- **Data flow:** UI event → hook action → pure reducer → components; agent adapters produce
  `AgentEvent`s only; adapters never import React or state modules. `createAgentClient(modeConfig)`
  is the only place adapters are constructed. Components never call `stream()` directly.
- **Types:** TypeScript `strict` plus `noUncheckedIndexedAccess`; no `any`; explicit discriminated
  unions for events, requests, statuses, and editor field actions. Zod schemas validate agent
  boundaries and edits; compile-time types are inferred from or checked against schemas.
- **Styling:** Tailwind CSS with semantic design tokens as CSS variables for both themes; small
  `cn` class-join helper (no `clsx` dependency); inline SVG icon components (no icon package).
- **Dependencies:** runtime — Next.js, React, React DOM, Zod. Dev — TypeScript, Tailwind CSS,
  ESLint, Vitest, jsdom, React Testing Library, user-event, jest-dom, Playwright, and
  `@axe-core/playwright` (automated WCAG checks in E2E). Anything else must be justified in README.
  No OpenAI SDK (direct fetch keeps bundle small and key handling auditable), no state library
  (reducer is pure and testable), no UI kit (custom editorial design + accessibility control).

## 9. Testing strategy

- **Unit (Vitest, node env):** Zod boundary schemas; budget parsing/formatting/minor-unit math and
  sum rules; MockAgent canonical fixtures (event order, determinism, timing injection, three
  variants, budget sums), generic extraction defaults, error-then-retry, approve/reject/no-launch,
  abort; state reducer for every transition/guard/staleness rule; OpenAI adapter with fake `fetch`
  SSE streams (happy tool calls, multi-chunk tool arguments, invalid JSON/schema, wrong tool,
  401/429/network/CORS, abort, approve/reject local, key never in errors).
- **Component (Vitest + RTL + jsdom):** composer validation and examples; streamed narrative and
  announcer behavior; tool card pending/running/done/error/cancelled; artifact cards update; edit
  mode validation (budget sum, character limits, comma lists); approve disabled during editing;
  reject; retry; stop; start over; mode dialog validation and memory-only key; model text rendered
  literally (e.g. `<img onerror>` appears as text, never as HTML). Mock `MockAgent` with zero-delay
  sleep or deterministic scripted clients.
- **E2E (Playwright on Chromium via Google Chrome `channel: "chrome"`, built static export served under basePath):** happy path through
  approve; error example → retry → approve; edit/save revision → reject; stop → start over; keyboard
  navigation and focus movement at key transitions; dark/light theme; 360px no horizontal overflow;
  automated axe scan for critical/serious issues on idle, approval, and launched views.
- **Rules:** tests assert behavior, not implementation details; no weakened assertions or arbitrary
  timeouts (Playwright uses web-first assertions); every bug fix adds a regression test. CI runs
  lint → typecheck → unit/component tests → build → E2E; deploy only if all pass.
- **Commands:** see [`AGENTS.md`](./AGENTS.md) (`pnpm verify` is the full local gate).

## 10. Acceptance criteria

Each criterion is demonstrable in the UI and/or covered by an automated test.

### Intake, modes, and examples

- **AC-01** On first load the app shows the editorial idle view in Demo mode, a persistent "Demo
  mode" badge, a labelled goal composer, and exactly three example prompts (the third tagged as an
  error-and-retry demo). No network request is needed for Demo mode.
- **AC-02** Submitting a non-empty goal (≤ 500 chars) starts a run; empty/whitespace-only input is
  rejected with an accessible message and focus stays in the composer. Input over 500 chars cannot
  be submitted.
- **AC-03** Activating an example starts that canonical prompt immediately and produces its fixture
  scenario (see AC-12).
- **AC-04** The mode/settings button is enabled only while idle. The mode dialog validates Base URL
  (HTTPS, or HTTP on localhost), Model, and API key; shows the in-memory/CORS warning; switching to
  Demo clears key and live configuration; reload always returns to Demo mode.

### Streaming and tool cards

- **AC-05** `analyze_brief`, `suggest_audience`, `plan_budget`, and `draft_creatives` each appear as
  ordered tool-call cards in pipeline order. Cards visibly and programmatically distinguish
  `pending`, `running`, `done`, `error`, and `cancelled` with icon + text label, never color alone.
- **AC-06** Narrative text streams incrementally; a polite `aria-live` announcer mirrors completed
  sentences (throttled) and finishes cleanly. Model/provider text is rendered literally (never HTML).
- **AC-07** Each completed tool fills its artifact UI: brief strip, audience card, budget table, and
  three ad variants. Unreached stages show clear empty/loading labels rather than fake data.
- **AC-08** After drafting, the agent pauses: a pending, locked `launch_campaign` card is shown and
  the approval dock presents Approve, Edit, and Reject. The stream has ended; no launch has run.

### Editable artifacts

- **AC-09** Audience card review/edit: name, summary, age range, locations, interests editable;
  comma lists normalize; invalid fields show inline errors and block saving; segments/reach remain
  visible.
- **AC-10** Budget table is a semantic, keyboard-operable table. Channel and amount are editable;
  share is derived; allocated/total/remaining update live; Save is blocked when allocated ≠ total
  (exact minor units) or channels are invalid. Review mode shows formatted currency.
- **AC-11** Three distinct ad variants render with angle, headline, body, CTA, and live character
  counts while editing; each enforces 60/160/24 limits; no brand or logo from a real company appears.
- **AC-12** Fixtures: prompt 1 yields €5,000 over 14 days in Germany; prompt 2 yields £3,000 over
  30 days in the UK; prompt 3 yields €1,200 over 10 days in Lisbon; every complete draft passes all
  Zod/cross-field checks and budget lines sum exactly to the total. Generic goals produce a valid
  draft with documented fallbacks recorded in `brief.assumptions`.

### Approval safety

- **AC-13** Only `Approve campaign` in `awaiting_approval` starts `launch_campaign`. Approve is not
  rendered in `editing`, and no keyboard/URL/programmatic path launches without it.
- **AC-14** `Edit proposal` enters editing without mutating the saved proposal; `Save changes` is
  disabled while invalid; a valid save increments `revision`, marks `edited`, returns to
  `awaiting_approval`, and requires approval again. `Discard edits` and `Reset to suggested values`
  restore the expected snapshot.
- **AC-15** Approving streams launch `running → done` and an outcome panel showing campaign id,
  simulated-launch disclosure, and summary of the saved (possibly edited) draft. No network launch
  occurs.
- **AC-16** Rejecting from review or edit sends `reject`, never emits launch events, marks launch
  "Not launched", and shows a "nothing was launched" outcome.
- **AC-17** After a failure, stop, rejection, or in any non-idle, non-decision state, nothing can be
  approved or launched without first returning through the normal gate.

### Recovery and control

- **AC-18** Stop generation is available while `running`, aborts promptly, marks unfinished steps
  `cancelled`, discards late events, and enters `stopped` with Start over as the way forward.
- **AC-19** Example 3's `suggest_audience` fails once with a clear recoverable error card; Retry step
  reuses the same card, succeeds, and continues with budget, creatives, and approval. Start over
  causes the failure to occur again.
- **AC-20** Non-retryable/fatal errors show a plain-text explanation with no secrets and offer Start
  over. Start over is available wherever specified, aborts active work, resets run data, and returns
  to idle with the previous goal prefilled and focused.
- **AC-21** Duplicate/double clicks on Start, Approve, Reject, Retry, or Save cannot start two
  concurrent streams or double-apply a transition.

### Agent layer and security

- **AC-22** `AgentClient` is the only boundary the UI uses to talk to agents; both adapters return
  the same typed `AgentEvent` stream, start with `run_started`, and end with exactly one terminal
  event (unless aborted).
- **AC-23** `MockAgent` is deterministic (identical non-timing events for identical requests with a
  fixed injected sleep), uses realistic abort-aware delays by default, and needs no key/network.
- **AC-24** `OpenAICompatibleAgent` streams via SSE, calls the four function tools in order,
  validates tool arguments with Zod, rejects malformed/wrong-tool output safely, supports retry and
  local approve/reject, and surfaces sanitized errors (`AUTH_FAILED`, `RATE_LIMITED`,
  `NETWORK_ERROR`, `INVALID_TOOL_ARGUMENTS`, etc.).
- **AC-25** API key never appears in localStorage, sessionStorage, cookies, IndexedDB, URLs,
  `console.*` calls, DOM text (except the masked input value), or error messages. Tool arguments and
  final proposals are always schema-validated before UI state.
- **AC-26** No `dangerouslySetInnerHTML`, HTML injection sink, `eval`, or dynamic code execution
  exists in application source; an HTML/script payload returned as text renders as literal text.

### Accessibility, responsiveness, quality, deployment

- **AC-27** Axe scans report zero critical/serious violations on idle, approval, and launched views
  in both themes; all interactive controls are keyboard reachable with visible focus; focus moves
  per §4.8 without moving during streaming deltas.
- **AC-28** Layouts at 360px, 768px, 1024px, and 1440px have no horizontal page scroll, clipped
  controls, or overlapping sticky dock; light and dark themes both pass contrast checks.
- **AC-29** `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` pass
  locally and in CI. Build emits a static `out/` directory with no server runtime.
- **AC-30** GitHub Actions workflow runs the full verification suite, and its deploy job runs only
  on `main` after verification succeeds, using current official Pages actions. README documents
  the live link (`https://YOUR_USERNAME.github.io/campaign-copilot/` until owner supplied),
  screenshot, setup, architecture, trade-offs, known limits, and an empty "How I worked with AI"
  section. No secrets or generated build/test artifacts are committed.

## 11. Deployment (GitHub Pages)

- `next.config.ts` uses `output: "export"`, `images.unoptimized: true`, `trailingSlash: true`.
  `basePath` and `assetPrefix` are derived from `NEXT_PUBLIC_BASE_PATH`; production default is
  `/campaign-copilot`, CI sets `/${repository name}`, and explicit empty string yields root (local
  dev / local static preview). Phase 2 verifies in built HTML that assets resolve under the Pages
  subpath with no missing or double-prefixed URLs. `public/.nojekyll` is included so `_next/` is
  served by Pages.
- Live URL (target): `https://YOUR_USERNAME.github.io/campaign-copilot/` — README uses this
  placeholder until the repository owner supplies their GitHub username. Env-driven config means
  the workflow works for any owner/repo name without code changes.
- Workflow (`.github/workflows/deploy.yml`): triggers `push` to `main`, `pull_request`, and
  `workflow_dispatch`; minimal permissions; concurrency group cancels stale runs. **Verify job**
  (all pushes/PRs): checkout, install pnpm + Node LTS, `pnpm install --frozen-lockfile`, lint, type
  check, unit/component tests, production build with the Pages base path, Playwright E2E using the
  preinstalled Google Chrome (`channel: "chrome"`). **Deploy job:** `needs: verify`, only `push` on
  `main`, `github-pages` environment, `pages: write` + `id-token: write`, uploads `out/` and
  deploys via official Pages actions. No deploy on failed or cancelled verification. Action
  versions were checked against current official docs in Phase 2 and pinned there
  (`checkout@v7`, `pnpm/action-setup@v6`, `setup-node@v7`, `configure-pages@v6`,
  `upload-pages-artifact@v5`, `deploy-pages@v5`).
- One-time repository setup (owner): Settings → Pages → Build and deployment → Source =
  **GitHub Actions**; then push `main`. No secrets are required. The optional live adapter needs no
  CI configuration; users enter their own endpoint/key at runtime.

## 12. Trade-offs and known limits

- **Simulated launch only.** There is no backend or ad-platform credentials; "launched" means a
  validated, approval-gated simulated result. This is a deliberate demo boundary.
- **Direct browser calls for the live adapter.** No server proxy means the key is never stored by
  us, but it is visible to the browser tab and sent to the user-chosen endpoint; providers must allow
  CORS and streaming tool calls. Some OpenAI-compatible providers will not work.
- **Stateless adapter requests.** Retry/decision context is rebuilt from passed proposals/artifacts
  instead of server-side sessions, keeping the app static and the reducer simple.
- **In-memory only.** Reloading clears runs, edits, and live config. Theme preference is the only
  persisted value.
- **Hand-written SSE parsing and tool schemas.** Avoids the OpenAI SDK and generated schemas, at
  the cost of supporting only the chat-completions streaming subset used here.
- **MockAgent fixtures are curated.** Free-form prompts use transparent heuristics and defaults,
  not semantic understanding.

## 13. Delivery phases

| Phase | Deliverable | Exit checks |
| --- | --- | --- |
| 1 | Blocking questions, `SPEC.md`, `AGENTS.md` only | Docs reviewed; no application files yet. |
| 2 | Next.js + TypeScript strict + Tailwind + pnpm scaffold, static export/Pages config, empty editorial page, CI workflow, tooling config | `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; inspect exported HTML for basePath/asset URLs. Actual Pages deploy requires the owner to create the remote and enable Pages (reported honestly). |
| 3 | Schemas, event/request types, pure reducer, `MockAgent` + fixtures, OpenAI adapter interfaces/errors as needed, unit tests | `pnpm lint`, `pnpm typecheck`, `pnpm test`. |
| 4 | Full idle/run/artifact/edit/approval/outcome UI + hook, component tests | Above + `pnpm build`; component tests for all flows. |
| 5 | `OpenAICompatibleAgent`, SSE parser, mode dialog, validation/warnings, tests | Above + adapter tests with fake SSE. |
| 6 | Accessibility/contrast/responsive polish, Playwright + axe E2E, screenshot, README with empty "How I worked with AI" section, CI hardening | `pnpm verify` (lint, typecheck, unit/component, build, E2E) and final report. |

After each phase: run that phase's checks, summarize changes and what to test manually, suggest a
commit message, and wait for approval before the next phase. Never claim a check or deployment ran
unless its output was observed. If a test fails, fix the cause rather than weakening the test.

## 14. Open items

- GitHub username/owner for the final README live URL (placeholder `YOUR_USERNAME` until supplied;
  all build/deploy configuration is env-driven and does not depend on it).
- Everything else needed for implementation is specified above; any change to behavior updates this
  document and its acceptance criteria in the same change.

