# Campaign Copilot

An editorial campaign workspace demo: describe a goal in plain language, watch an agent draft the audience, budget, and ad copy as editable cards, then explicitly approve, edit, or reject before a **simulated** launch.

Built as a static-exported Next.js app for GitHub Pages. The default **Demo mode** runs entirely offline in the browser with deterministic scripted responses. An optional **Live model** mode calls a user-supplied OpenAI-compatible endpoint directly from the browser, keeping the API key in memory only.

**Live demo:** https://rezaeealireza.github.io/campaign-copilot/  

![Campaign Copilot idle view](./docs/screenshot.png)

## What it does

- **Brief in, approval-gated campaign out.** A goal streams through four visible tool steps — analyze brief, suggest audience, plan budget, draft creatives — and pauses on a locked `launch_campaign` step.
- **Explicit human approval.** Nothing launches until **Approve campaign** is pressed on a valid, saved proposal. Editing increments the revision and returns to approval. Rejecting, stopping, or errors never launch.
- **Editable artifacts.** Audience fields (name, summary, age range, locations, interests), budget channel names and amounts, and ad headlines, body copy, and CTAs are editable with live validation. Budget lines use integer minor units and must sum exactly to the total.
- **Practical recovery.** A curated error-and-retry demo fails `suggest_audience` once and resumes the same card on retry. Stop generation, start over, discard edits, and reset-to-suggested controls are included.
- **Two modes.** Demo mode is the default and needs no key or network. Live model mode streams from an OpenAI-compatible chat-completions endpoint with forced tool calls and Zod-validated arguments.
- **Simulated launches only.** Every launch is local and labelled as simulated; no ad platform is contacted and no ads are purchased.

![Approval dock over the drafted campaign](./docs/approval.png)

## Quick start

Requirements: Node.js 24 LTS (see `.nvmrc`) and pnpm 10.28.2.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000/ for the dev server (empty base path). For the production static export:

```bash
pnpm build
pnpm preview
```

`pnpm preview` serves `out/` under the configured base path at http://127.0.0.1:4173/campaign-copilot/.

### Commands

| Command | Purpose |
| --- | --- |
| `pnpm install --frozen-lockfile` | Install exact dependency versions from the lockfile. |
| `pnpm dev` | Next.js dev server at `/` with no base path. |
| `pnpm build` | Static export into `out/` (production default base path `/campaign-copilot`). |
| `pnpm preview` | Serve the built `out/` locally under the configured base path. |
| `pnpm lint` | ESLint with zero warnings tolerated. |
| `pnpm typecheck` | Strict TypeScript check (`tsc --noEmit`). |
| `pnpm test` | Vitest unit and component tests. |
| `pnpm test:watch` | Vitest watch mode. |
| `pnpm test:e2e` | Build the static export, then run Playwright E2E with axe scans. |
| `pnpm verify` | Full gate: lint → typecheck → unit/component → build + E2E. |

### Base path configuration

`NEXT_PUBLIC_BASE_PATH` is read at build time:

- **Unset in dev:** empty base path, served at `/`.
- **Unset in a production build:** `/campaign-copilot` (the GitHub Pages project-site default).
- **Explicitly empty (`NEXT_PUBLIC_BASE_PATH=""`):** root deployment.
- **CI:** the workflow passes the `base_path` output from `actions/configure-pages`, so the build works for any repository name or owner.

## Agent modes and security

### Demo mode (default)

- Curated, deterministic fixtures plus a transparent heuristic fallback for free-form goals.
- No API key, backend, or network request is required.
- The three example prompts cover a product launch, a subscription campaign, and a recoverable error-and-retry scenario.
- Delays are injected and abort-aware in production; unit tests use zero-delay timers.

### Live model mode (optional)

Open **Settings** while the workspace is idle, choose **Live model**, and provide:

- **Base URL:** `https://…`, or `http://…` only for `localhost` / `127.0.0.1`; embedded credentials, query strings, and fragments are rejected.
- **Model:** non-empty model identifier.
- **API key:** non-empty key, masked by default with an accessible show/hide toggle.

The adapter sends a direct browser `POST {baseUrl}/chat/completions` request with `stream: true`, four drafting tool definitions, and a forced named `tool_choice` for each pipeline step. SSE content deltas stream as narrative; tool arguments are accumulated, parsed, and validated with Zod plus cross-field rules (budget totals, segment shares, currency consistency) before any UI state changes. After four validated tools it emits `approval_required` and stops — it never requests `launch_campaign`. Approve and reject decisions are enforced locally and deterministically. Narrative is capped at 8,000 characters and tool arguments at 32,000 characters per stream.

**Important limits and warnings shown in the UI:**

- The API key lives only in React memory for the current tab. It is never written to storage, cookies, URLs, history, or logs, and a reload returns to Demo mode. Switching to Demo mode clears the key and live configuration.
- Requests go directly from the browser to the configured endpoint, so providers must allow browser CORS, SSE streaming, and function tool calling with named `tool_choice`.
- Errors are mapped to safe, plain-text categories (`AUTH_FAILED`, `RATE_LIMITED`, `NETWORK_ERROR`, `INVALID_TOOL_ARGUMENTS`, and others) without raw provider bodies, headers, or secrets.
- Launches remain simulated in both modes.

### Trust boundaries

- All model/provider output is untrusted text rendered as React text nodes. The app contains no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or Markdown/HTML rendering of model output.
- Tool arguments and final proposals pass Zod schemas before touching state.
- The only persisted preference is the theme (`localStorage` key `cc-theme`).
- There is no backend, API routes, server actions, database, analytics, or runtime third-party request in Demo mode.
- All companies, brands, audiences, and results are fictional.

## Architecture

```text
src/app/            layout, page, global CSS, static theme bootstrap
src/components/     presentation and feature components + UI primitives
src/hooks/          use-campaign-run.ts (stream runner and focus effects)
src/lib/agent/      event/request types, Zod schemas, errors, MockAgent,
                    OpenAICompatibleAgent, SSE parser, createAgentClient
src/lib/campaign/   integer minor-unit budget helpers, draft validation, formatting
src/lib/state/      pure run reducer, initial state, selectors
src/lib/theme.ts    theme storage key and pre-paint bootstrap script
src/lib/cn.ts       small class-name helper
src/test/           Vitest setup, factories, live SSE fixtures
e2e/                Playwright specs and helpers
scripts/            static preview server
public/             .nojekyll and static assets
docs/               README screenshots
```

Dependencies flow one way: `components` → `hooks` / `lib/state` / `lib/campaign` → `lib/agent`. Agent adapters never import React, hooks, components, or state modules, and components never call an adapter directly.

- **State:** `src/lib/state/run-machine.ts` is a pure discriminator reducer with exhaustive switches and stale-run guards. `use-campaign-run` owns the `AbortController`, async iteration, and focus effects.
- **Adapters:** both `MockAgent` and `OpenAICompatibleAgent` implement the same typed `AgentClient` stream contract (`run_started` followed by exactly one terminal event unless aborted). Construct adapters only through `createAgentClient`.
- **Money:** all amounts are integer minor units; parsing, sums, comparisons, and validation use integers, and display formatting uses `Intl.NumberFormat`.
- **Rendering:** Next.js App Router with `output: "export"`, `images.unoptimized: true`, and `trailingSlash: true`. The build emits static files only.

## Accessibility and responsive behavior

- Targets WCAG 2.2 AA with semantic landmarks, a skip link to `main`, one `h1`, ordered headings, visible 2px focus rings, and 24×24px minimum targets (primary actions are taller).
- Tool steps are an ordered list with icon + text + color status and `aria-busy` while running. Streamed narrative is not a live region; a throttled hidden announcer mirrors completed sentences, and a separate polite status channel announces concise step/run changes.
- Focus moves on state transitions only: to the activity heading on submit, dock heading on approval, first field on edit, retry button on failure, outcome heading on terminal outcomes, and composer on start over. It does not move on streaming deltas.
- The mode dialog traps focus, closes on Escape, and restores focus to the trigger.
- The approval dock is a labelled region, scrolls inside the viewport when tall, and never obscures content or focused controls; the page reserves matching bottom clearance and scroll padding.
- `prefers-reduced-motion` removes non-essential transitions. Layouts reflow at 360, 768, 1024, and 1440px without horizontal page scroll.
- Automated Playwright + axe scans assert zero violations on idle, mode dialog, approval, and launched views in light and dark themes.

## Testing

- **Vitest (unit):** Zod schemas, budget math and parsing, MockAgent determinism/sequences/abort, pure reducer transitions and guards, OpenAI adapter via injected SSE `fetch` (successful tool calls, invalid output, auth/rate/network errors, abort, local decisions, sanitized errors), SSE parser edge cases.
- **Vitest (component + jsdom):** composer validation and examples, streaming narrative and announcers, tool cards, artifacts and edit validation, approval/rejection, retry/stop/start over, mode dialog validation and memory-only key, literal rendering of model text.
- **Playwright E2E (built static export under base path):** happy path through approval and simulated launch; error example → retry → approve; edit/save revision → reject; stop → start over; keyboard navigation and focus at key transitions; mode dialog focus trap, validation, key visibility, memory-only config and reload reset; responsive layouts and dock clearance at 360/768/1024/1440; light/dark theme scans with axe.

Playwright uses the locally installed Google Chrome (`channel: "chrome"`) rather than downloading a browser. Tests never use real API keys or network access.

## CI and deployment

`.github/workflows/deploy.yml` runs on `push` to `main`, pull requests, and manual dispatch:

- **Verify job:** checkout, pnpm + Node from `.nvmrc` with cache, `pnpm install --frozen-lockfile`, lint, typecheck, unit/component tests, `configure-pages`, build with the Pages base path, then Playwright E2E against that export. `verify` runs with read-only `contents` permission, no persisted checkout credentials, and a job timeout.
- **Deploy job:** runs only on `push` to `main`, depends on `verify`, and has `pages: write` + `id-token: write` in the `github-pages` environment. It uploads `out/` (including `.nojekyll`) and deploys with the official Pages actions. Failed or cancelled verification never deploys.
- **One-time owner setup:** in GitHub, open **Settings → Pages → Build and deployment** and set **Source = GitHub Actions**, then push `main`. No secrets are required.
- **Workflow actions:** `actions/checkout@v7`, `pnpm/action-setup@v6`, `actions/setup-node@v7`, `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5`.

For a root deployment instead of a project site, build with `NEXT_PUBLIC_BASE_PATH=""` and adjust the workflow/base URL accordingly.

## Trade-offs and known limits

- **Simulated launches only.** There is no backend or ad-platform integration; "launched" is a validated, approval-gated local confirmation.
- **Direct browser calls for live mode.** No server proxy keeps the app static, but the key is visible to the current browser tab and sent to the user-chosen endpoint. Some providers will not work if they block browser CORS, SSE, or named tool choice.
- **Stateless adapter requests.** Retry and decision context is rebuilt from the supplied proposal and completed artifacts instead of server-side sessions.
- **In-memory workspace.** Reload clears runs, edits, and live configuration; only the theme preference persists.
- **Hand-written SSE and tool schemas.** Avoids an SDK or generated clients, at the cost of supporting only the chat-completions streaming subset described above.
- **Curated Demo fixtures.** Free-form Demo prompts use transparent heuristics and defaults, not semantic understanding.
- **No real brands or logos.** Fixtures and examples are fictional.

## How I worked with AI
I used DeepSeek V4.1 and worked in phases: spec first, then setup,
agent logic, UI, live model adapter and tests. I reviewed each phase
before committing. I wanted to test out the new model by DeepSeek so I can use it in my vibe-coding flow.

### What I asked for

- A **static-only** Next.js app with no backend, API routes, or secret requirements. Demo mode had to work offline, live API keys had to stay in React memory only, model output had to be treated as untrusted text validated with Zod, and no launch could happen without an explicit human **Approve** action.
- Work **phase by phase**, run the real checks at every gate, never weaken tests to get a green result, and meet the accessibility/responsive bar: WCAG AA, keyboard and focus management, axe scans, and no horizontal overflow at 360px.

### Where the agent got it wrong

- The first fixed approval dock looked right visually but missed accessibility and edge-state details. Axe flagged content outside landmarks on the approval, editing, and launched views, and at 360px the tallest dock states (invalid editing and launched) could overlap the page because the reserved bottom space was too small for the dock's actual height.

### How I caught and fixed it

- I caught it with automated axe scans and Playwright responsive checks covering dock clearance at 360/768/1024/1440 in both themes. I fixed it by making the dock a labelled `region`, capping its height with internal scrolling, increasing the page's bottom padding and `scroll-padding-bottom`, making background content `inert` behind the mode dialog, and improving placeholder contrast.
- I added those checks as regression tests and re-ran `pnpm verify`: 25 Vitest files / 212 tests and 12 Playwright E2E tests passed, along with lint, typecheck, and the static build.

### What I decided myself

- I chose a **static GitHub Pages deployment with Demo mode as the default** and deterministic fixtures, plus an optional browser-direct live adapter, instead of adding a backend or proxy. That keeps the demo runnable offline without secrets, at the cost of requiring provider CORS support for live mode.
- I kept the launch step **simulated-only and strictly approval-gated**: editing creates a new revision, rejecting, stopping, or errors never launch, and the UI always labels simulated results honestly. I also kept dependencies minimal beyond Next.js, React, and Zod, and used Playwright with axe and the installed Chrome instead of bundling browsers.
