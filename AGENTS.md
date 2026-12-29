# AGENTS.md — Working in Campaign Copilot

Conventions and commands for coding agents and contributors. Read [`SPEC.md`](./SPEC.md) first; it
is the source of truth for behavior, event types, state transitions, and acceptance criteria.

## 1. Non-negotiables

- **Static frontend only.** Next.js App Router with `output: "export"`. No API routes, server
  actions, middleware, SSR runtime, database, or backend. No server code.
- **Demo works offline.** `MockAgent` is the default; it needs no key, network, or backend. The
  optional `OpenAICompatibleAgent` must never be required for the core flow. Show "Demo mode"
  clearly, and label launches as simulated in the UI.
- **Explicit human approval.** Never invoke/emit `launch_campaign` (or anything launch-like) unless
  the state machine has processed an explicit `APPROVE` on a valid, saved proposal. Editing bumps a
  revision and returns to approval; Reject/Stop/errors never launch.
- **Untrusted model output.** All text is rendered as React text. No `dangerouslySetInnerHTML`,
  `innerHTML`, `eval`, `new Function`, or HTML/Markdown rendering of model/provider output. Validate
  all tool arguments and proposals with Zod before touching UI state.
- **API key stays in memory.** Live config/key lives only in React memory; never write it to
  localStorage/sessionStorage/IndexedDB/cookies/URL/history, never log it or raw provider errors,
  and send it only to the configured endpoint. The only persisted value is the theme preference.
- **English UI, fictional data.** No real company names, brands, or logos. Keep copy honest and
  specific about what is simulated.
- **Quality over feature count.** Do not weaken or skip tests to make checks pass; fix the cause
  and add a regression test. Never claim a command/deploy passed unless you ran it and saw output.

## 2. Commands

Package manager: **pnpm** (never commit `package-lock.json` or `yarn.lock`). Node: current LTS
(pinned in `.nvmrc`/`package.json` `engines` when the project is scaffolded in Phase 2).

| Command | Purpose |
| --- | --- |
| `pnpm install --frozen-lockfile` | Install exactly from `pnpm-lock.yaml` (CI). |
| `pnpm dev` | Next dev server at `/` (empty base path, no static export). |
| `pnpm build` | Lint-free production static export into `out/` with basePath `/campaign-copilot`. |
| `pnpm preview` | Serve the built `out/` locally under the configured base path. |
| `pnpm lint` | ESLint, zero warnings tolerated. |
| `pnpm typecheck` | `tsc --noEmit` with strict settings. |
| `pnpm test` | Vitest run (unit + component tests). |
| `pnpm test:watch` | Vitest watch mode. |
| `pnpm test:e2e` | Build the static export, then run Playwright E2E against it. |
| `pnpm verify` | Full local gate: lint → typecheck → unit/component → test:e2e (build + E2E). |

Playwright uses the installed Google Chrome via `channel: "chrome"` (present locally and on
GitHub-hosted runners), so no bundled browser download is required. If Chrome is missing locally,
install Chrome or switch the Playwright project channel deliberately and update this doc.

Environment: `NEXT_PUBLIC_BASE_PATH` is a build-time variable. Unset: dev is empty, production
default is `/campaign-copilot`. CI passes the `actions/configure-pages` `base_path` output; an
explicit empty string builds for root. The Playwright config/`scripts/serve-out.mjs` must exercise
the real base path, not bypass it.

## 3. Repository map

```text
src/app/            layout.tsx, page.tsx, globals.css (App Router entry, metadata, theme script)
src/components/     Presentational/feature components (PascalCase .tsx) + ui primitives
src/hooks/          use-campaign-run.ts (stream runner/focus effects)
src/lib/agent/      types.ts, schemas.ts, errors.ts, mock-agent.ts, mock-fixtures.ts,
                    openai-agent.ts, sse.ts, index.ts (createAgentClient)
src/lib/campaign/   budget.ts (minor units/format), draft-validation.ts, format.ts
src/lib/state/      run-machine.ts, initial-state.ts, selectors.ts
src/lib/theme.ts    theme storage key and pre-paint bootstrap script
src/test/           Vitest setup and shared test factories
e2e/                Playwright specs (*.spec.ts)
scripts/            serve-out.mjs and small build/screenshot helpers
public/             .nojekyll and static assets (if any)
```

Tests live next to code as `*.test.ts(x)` (Vitest) or in `e2e/` (Playwright). The architecture
direction is one-way: `components` → `hooks`/`lib/state`/`lib/campaign` → `lib/agent` types;
`lib/agent` adapters never import React, hooks, components, or state modules. Construct adapters
only through `createAgentClient`; components never call `agent.stream()` directly.

## 4. Coding conventions

### TypeScript and React

- Strict mode plus `noUncheckedIndexedAccess`; no `any`, no unexplained non-null assertions, no type
  casts that hide unvalidated data. Use `import type` for types.
- Runtime boundaries use Zod (agent events/results, SSE JSON, proposals, edit validation). Keep
  types and schemas in sync; prefer `z.infer` or compile-time checks. Export schemas/types from the
  agent module, not ad hoc duplicates in components.
- Discriminated unions for events, requests, statuses, and editor actions; exhaustive `switch` with
  a `never` check in reducers. Keep `run-machine.ts` pure (no timers, fetch, DOM, or logging).
- Function components with explicit prop interfaces. Derive UI state; do not duplicate reducer
  state. Effects only for side effects (stream iteration, focus, theme, timers/announcers).
- State updates are immutable. Never mutate proposals in place; clone `draft` into `editBuffer` on
  Edit and replace on Save.
- IDs/keys: stable `stepId`s (`analyze_brief`, …, `launch_campaign`), proposal `revision`, and
  deterministic fixtures. Do not use array indexes as keys for reorderable/streaming content.
- Naming: PascalCase component files/exports; kebab-case for non-component modules; hooks
  `use-*.ts` exporting `useX`; test files `*.test.ts(x)` next to source; Playwright `e2e/*.spec.ts`.

### Styling and UI

- Tailwind utilities plus semantic CSS custom properties for colors/surfaces/focus/status in light
  and dark themes. No hard-coded hex colors scattered through components; no dark-mode-only contrast
  regressions (verify AA: 4.5:1 body, 3:1 large/UI).
- Editorial direction: warm paper/ink, vermilion accent, serif display headings, clean sans UI,
  monospace labels. Use the shared primitives (`Button`, `Badge`, icon components) before adding new
  patterns; avoid bespoke one-off buttons.
- Native semantic elements first (`button`, `textarea`, `table`, `dialog` where practical). Every
  control is keyboard operable with a visible 2px focus ring. Status uses icon + label + color.
  Inputs have labels, hints/errors wired with `aria-describedby`/`aria-invalid`.
- Interactive targets ≥ 24×24px (primary actions ~44px tall). Layouts must work at 360px with no
  horizontal page scroll. Budget table stays a semantic `<table>`.
- Motion is subtle and disabled for `prefers-reduced-motion: reduce`. Do not animate layout in a
  way that obscures focus or streaming text.
- Copy: concise, specific, active voice; explain what happened and what to do next. Label simulated
  results and Demo mode visibly. Never render untrusted text as HTML.

### Budget and numeric rules

- Money is integer **minor units** (`*Minor`, e.g. 500000 = €5,000.00). Never use floating-point
  arithmetic for sums, comparisons, or edit parsing. Parse user input as decimal strings into minor
  units; format only for display via `Intl.NumberFormat`.
- Budget lines must sum exactly to `totalMinor`; segments' `sharePercent` must sum to 100. Edit
  validation uses the same Zod schemas and cross-field refinements as agent results. Share % is
  derived in the budget table; allocated/remaining/over states are explicit.
- Character limits: goal 500; audience name 80, summary 280, lists 10 locations / 12 interests;
  budget channel 60; headline 60, primaryText 160, cta 24. Show live counts for ad fields.

### Agent adapters and security

- Both adapters implement the single `AgentClient` contract in `SPEC.md` §6. Every stream starts
  with `run_started` and ends with exactly one terminal event (`approval_required`, `run_completed`,
  `run_failed`) unless aborted. Keep events typed; never add ad hoc event strings.
- `MockAgent` must stay deterministic: no randomness, clock reads, or locale-dependent sorting in
  content/IDs. Inject delays via `sleep` (default abort-aware timers; tests use zero-delay). Abort
  checks run before/after delays and chunks. Retry reuses the failed `stepId`; approve validates the
  proposal; reject never emits launch events.
- `OpenAICompatibleAgent`: direct `fetch` + SSE parsing; no SDK. Force tools in pipeline order;
  validate JSON and Zod/cross-field rules before emitting `tool_succeeded`; cap narrative (8,000
  chars) and tool arguments (32,000 chars); map failures to safe `AgentError` codes/messages. Never
  include keys, auth headers, raw provider bodies, or request bodies in errors or logs. Decision
  streams are local and deterministic; approval is enforced by the client/state machine.
- Launch is simulated in both adapters (`simulated: true`). Do not add external calls on launch.
- Never persist or log live configuration. Wipe key/config when switching to Demo. Key input is
  `type="password"`, `autoComplete="off"`, with an accessible show/hide toggle.
- Keep the status/focus/live-region behavior in SPEC §4.8 intact: visual streaming text is not a
  live region; the visually hidden polite announcer mirrors completed sentences (throttled) and a
  separate polite `role="status"` channel announces step/run changes. Focus moves only on state
  transitions (submit, approval, edit, error, outcome, start over).

### Testing conventions

- Vitest covers schemas, budget helpers, MockAgent sequences/determinism/abort, reducer transitions
  and guards, OpenAI adapter via injected fake `fetch` SSE, and components via RTL + user-event.
  Use `MockAgent` with zero-delay sleep or small scripted `AgentClient`s in component tests; avoid
  real timers/sleeps. Restore mocks and clean up storage between tests.
- Playwright tests run against the built static export served under the configured basePath, not
  `next dev`. Use web-first assertions and role/label selectors; never fixed sleeps. Keep tests
  independent (fresh `page`) and cover the full happy, error+retry, edit+reject, stop+start-over,
  keyboard/focus, theme, 360px overflow, and axe (critical/serious = 0) paths.
- Regression rule: reproduce with a failing test, fix the cause, keep the test. Do not loosen
  assertions, skip tests, or add arbitrary waits to get green. Unit/component tests must not depend
  on network access. No real API keys in tests or CI.

### Git and documentation

- Conventional, scoped commit subjects, e.g. `docs: define spec and agent guide`,
  `feat(agent): add typed events, state machine and mock agent`. Keep commits focused by phase.
- Never commit `.next/`, `out/`, `playwright-report/`, `test-results/`, `coverage/`, `.env*` with
  secrets, or any key. Commit `pnpm-lock.yaml`. Do not rewrite or force-push shared history.
- Update `SPEC.md` (including acceptance criteria) when behavior intentionally changes; update
  `README.md` for user-facing setup/architecture/limits changes; keep this file's commands accurate.
  Leave the README "How I worked with AI" section empty for the repository owner.
- Backticks in Markdown must be balanced; verify docs render cleanly before committing.

## 5. Dependencies and tooling policy

- Runtime dependencies stay minimal: Next.js, React, React DOM, Zod (plus Tailwind as build tooling).
  No OpenAI SDK, state library, UI kit, icon library, animation library, or date library. Justify any
  addition in README trade-offs and prefer platform APIs.
- Planned dev dependencies: TypeScript, Tailwind CSS (+ PostCSS/CLI as required by the current
  version), ESLint + Next config, Vitest, jsdom, React Testing Library, `@testing-library/user-event`,
  `@testing-library/jest-dom`, `@playwright/test`, and `@axe-core/playwright` (automated WCAG scans).
  Add `@vitejs/plugin-react` only if Vitest JSX transforms require it.
- Before scaffolding or upgrading, check current official documentation for Next.js static export /
  GitHub Pages guidance, Tailwind setup, and GitHub Pages action versions. Pin versions in
  `package.json`/lockfile and record the action major versions used in the workflow.
- Use `.nvmrc` and `package.json#engines` with the Node LTS major used in CI; declare
  `"packageManager": "pnpm@<version>"`.

## 6. CI and GitHub Pages

- `.github/workflows/deploy.yml`: verify job on `push` to `main`, `pull_request`, and
  `workflow_dispatch`; deploy job only on `push` to `main`, `needs: verify`, environment
  `github-pages`, permissions `pages: write` and `id-token: write`. Top-level permissions should be
  minimal (`contents: read`); use a concurrency group to cancel superseded runs.
- Build env in CI: `NEXT_PUBLIC_BASE_PATH` comes from `actions/configure-pages` (`base_path`
  output); E2E runs after `pnpm build` against that same export. Playwright uses `channel: "chrome"`
  instead of downloading browsers.
- `.nojekyll` must be present in `out/` (via `public/.nojekyll`). Do not add secrets to the workflow.
- The actual deployment cannot be claimed until the repository has a GitHub remote, the workflow is
  pushed to `main`, and Pages is set to "GitHub Actions". Report that distinction honestly.

## 7. Pairing workflow and definition of done

- Work in the phases defined in SPEC §13: (1) questions + docs, (2) scaffold + first static page,
  (3) types/state machine/MockAgent + unit tests, (4) full UI + component tests, (5) optional live
  adapter, (6) accessibility/responsive polish + E2E + README + CI hardening.
- At the end of each phase: run the phase checks and report exact results, summarize changes, list
  what the owner should test manually, suggest a conventional commit message, then **wait for
  approval** before continuing. Do not batch phases.
- Definition of done for any change: behavior matches SPEC; new logic has tests; lint, typecheck,
  unit/component tests, build, and affected E2E pass; docs updated if behavior/commands changed;
  no new dependency without justification; no secrets or generated artifacts staged. If a check
  could not run, say so and why.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
