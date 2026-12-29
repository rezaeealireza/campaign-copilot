"use client";

import { useCallback, useState } from "react";

import { AgentActivity } from "@/components/agent-activity";
import { ApprovalDock, shouldShowApprovalDock } from "@/components/approval-dock";
import { CampaignWorkspace } from "@/components/campaign-workspace";
import { ExamplePrompts } from "@/components/example-prompts";
import { GoalComposer } from "@/components/goal-composer";
import { BrandMark, SettingsIcon } from "@/components/icons";
import { ModeDialog } from "@/components/mode-dialog";
import { RunAnnouncer } from "@/components/run-announcer";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useCampaignRun } from "@/hooks/use-campaign-run";
import type {
  AgentClient,
  AgentModeSelection,
  FetchLike,
  SleepFn,
} from "@/lib/agent";
import { cn } from "@/lib/cn";

const OVERVIEW_STEPS = [
  {
    number: "01",
    title: "Analyze",
    copy: "Share a plain-language goal: product, market, budget, and timing.",
  },
  {
    number: "02",
    title: "Audience",
    copy: "Review a focused audience plan with segments and estimated reach.",
  },
  {
    number: "03",
    title: "Budget",
    copy: "Check a channel split that always adds up to the brief budget.",
  },
  {
    number: "04",
    title: "Creatives",
    copy: "Read three distinct ad copy directions, ready to refine.",
  },
  {
    number: "05",
    title: "You approve",
    copy: "Nothing launches until you explicitly approve. Edit or reject first if needed.",
    emphasis: true,
  },
] as const;

export interface CampaignAppProps {
  /** Test seam: fixed client override (a zero-delay or scripted client). */
  client?: AgentClient;
  /** Test seam: zero-delay MockAgent pacing when no fixed client is injected. */
  sleep?: SleepFn;
  /** Test seam: scripted fetch for the live adapter; production uses platform fetch. */
  fetch?: FetchLike;
}

export function CampaignApp({ client, sleep, fetch }: CampaignAppProps) {
  const run = useCampaignRun({ client, sleep, fetch });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const applyModeSelection = run.applyModeSelection;
  const applySettings = useCallback(
    (selection: AgentModeSelection) => {
      applyModeSelection(selection);
      setSettingsOpen(false);
    },
    [applyModeSelection],
  );

  const isIdle = run.state.status === "idle";
  const isLive = run.mode === "live";
  const showDock = shouldShowApprovalDock(run.state.status);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:border focus:border-ink focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink"
      >
        Skip to main content
      </a>

      <div
        inert={settingsOpen ? true : undefined}
        className={cn(
          "flex min-h-dvh flex-col overflow-x-clip",
          showDock && "pb-[34rem] sm:pb-[24rem]",
        )}
      >
        <header className="border-b border-rule bg-canvas/90">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:h-18 sm:gap-4 sm:px-8">
            <a
              href="./"
              className="flex min-w-0 items-center gap-2 rounded-sm text-ink no-underline sm:gap-3"
              aria-label="Campaign Copilot home"
            >
              <BrandMark className="size-7 shrink-0 sm:size-8" />
              <span className="font-display text-sm font-semibold tracking-[-0.02em] whitespace-nowrap sm:text-xl">
                Campaign Copilot
              </span>
            </a>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              <span
                data-testid="mode-badge"
                className="inline-flex h-7 items-center gap-1 rounded-full border border-rule bg-surface px-2 font-mono text-[9px] tracking-[0.08em] whitespace-nowrap text-ink-muted uppercase sm:h-8 sm:gap-2 sm:px-3 sm:text-[11px] sm:tracking-[0.14em]"
              >
                <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                {isLive ? "Live model" : "Demo mode"}
              </span>
              <Button
                variant="ghost"
                size="small"
                onClick={() => setSettingsOpen(true)}
                disabled={!isIdle}
                aria-label="Agent mode settings"
                title={
                  isIdle
                    ? "Agent mode settings"
                    : "Agent mode cannot be changed during a run"
                }
                className="size-9 min-h-9 shrink-0 px-0 sm:w-auto sm:px-2.5"
              >
                <SettingsIcon className="size-4" />
                <span className="hidden sm:inline">Settings</span>
              </Button>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          <RunAnnouncer
            messages={run.state.messages}
            status={run.state.status}
            steps={run.state.steps}
          />

          {isIdle ? (
            <>
              <section className="hero-wash border-b border-rule">
                <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-10 sm:px-8 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-14 lg:py-20">
                  <div>
                    <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-accent">
                      AI campaign workspace · {isLive ? "Live model" : "Demo"}
                    </p>
                    <h1 className="mt-5 max-w-[13ch] font-display text-[2.65rem] leading-[0.98] font-semibold tracking-[-0.035em] text-balance text-ink sm:text-6xl lg:text-7xl">
                      From a plain goal to a{" "}
                      <em className="font-light text-accent italic">launch-ready</em> campaign.
                    </h1>
                    <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
                      Describe what you want to promote. Campaign Copilot drafts the audience,
                      budget split, and ad copy as editable cards — then stops and waits for your
                      approval before anything launches.
                    </p>

                    <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-4 border-t border-rule pt-6">
                      <div>
                        <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                          Setup
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-ink">
                          {isLive ? "In-memory key. No backend." : "No key. No backend."}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                          Control
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-ink">
                          Edit, approve, or reject.
                        </dd>
                      </div>
                      <div>
                        <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                          Launch
                        </dt>
                        <dd className="mt-1 text-sm font-medium text-ink">
                          {isLive ? "Simulated in both modes." : "Simulated in Demo mode."}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="min-w-0">
                    <GoalComposer
                      value={run.state.goalInput}
                      onChange={run.setGoalInput}
                      onSubmit={() => {
                        run.submitGoal();
                      }}
                      mode={run.mode}
                    />
                    <ExamplePrompts onSelect={run.runExample} mode={run.mode} />
                  </div>
                </div>
              </section>

              <section aria-labelledby="how-it-works" className="bg-canvas">
                <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
                  <div className="max-w-2xl">
                    <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-accent">
                      The run of play
                    </p>
                    <h2
                      id="how-it-works"
                      className="mt-3 font-display text-3xl leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-4xl"
                    >
                      Five steps. The final decision stays yours.
                    </h2>
                  </div>

                  <ol className="mt-9 grid gap-px overflow-hidden border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-5">
                    {OVERVIEW_STEPS.map((step) => (
                      <li
                        key={step.number}
                        className={cn(
                          "flex flex-col gap-4 p-5 sm:p-6",
                          "emphasis" in step && step.emphasis
                            ? "bg-surface-muted"
                            : "bg-surface",
                        )}
                      >
                        <span className="font-mono text-xs tracking-[0.16em] text-accent">
                          {step.number}
                        </span>
                        <div>
                          <h3 className="font-display text-2xl leading-none font-medium tracking-[-0.02em] text-ink">
                            {step.title}
                          </h3>
                          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                            {step.copy}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            </>
          ) : (
            <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
              <h1 className="sr-only">Campaign workspace</h1>
              <div className="grid gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:items-start">
                <AgentActivity
                  state={run.state}
                  onStop={run.stopGeneration}
                  onRetry={run.retryStep}
                  onStartOver={run.startOver}
                />
                <CampaignWorkspace
                  state={run.state}
                  onUpdateEditor={run.updateEditor}
                  onResetEdits={run.resetEdits}
                />
              </div>
            </div>
          )}
        </main>

        <footer className="border-t border-rule bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-6 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p>
              Campaign Copilot is a portfolio demo. All brands, audiences, and results are
              fictional; launches are simulated.
            </p>
            <p className="font-mono tracking-[0.08em] uppercase">
              {isLive ? "Live model · Simulated launches" : "Demo mode · No backend"}
            </p>
          </div>
        </footer>
      </div>

      <ModeDialog
        open={settingsOpen}
        currentMode={run.mode}
        currentLiveConfig={run.liveConfig}
        onClose={closeSettings}
        onApply={applySettings}
      />

      {!isIdle ? (
        <ApprovalDock
          state={run.state}
          onApprove={run.approve}
          onEdit={run.editProposal}
          onReject={run.reject}
          onSave={run.saveEdits}
          onDiscard={run.discardEdits}
          onStartOver={run.startOver}
        />
      ) : null}
    </>
  );
}
