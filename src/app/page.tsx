import { BrandMark } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";

const STEPS = [
  {
    number: "01",
    title: "Brief",
    copy: "State the goal in plain language: product, market, budget, and timing.",
  },
  {
    number: "02",
    title: "Audience",
    copy: "Get a focused audience plan you can read, question, and edit.",
  },
  {
    number: "03",
    title: "Budget",
    copy: "Split spend across channels in a table that always adds up.",
  },
  {
    number: "04",
    title: "Creative",
    copy: "Review three distinct ad copy directions, each ready to refine.",
  },
  {
    number: "05",
    title: "Your call",
    copy: "Nothing launches until you approve. Edit first if something feels off.",
    emphasis: true,
  },
] as const;

export default function HomePage() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:border focus:border-ink focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink"
      >
        Skip to main content
      </a>

      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <header className="border-b border-rule bg-canvas/90">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-18 sm:gap-4 sm:px-8">
            <a
              href="./"
              className="flex min-w-0 items-center gap-2.5 rounded-sm text-ink no-underline sm:gap-3"
              aria-label="Campaign Copilot home"
            >
              <BrandMark className="size-7 shrink-0 sm:size-8" />
              <span className="font-display text-base font-semibold tracking-[-0.02em] whitespace-nowrap sm:text-xl">
                Campaign Copilot
              </span>
            </a>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-rule bg-surface px-2.5 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap text-ink-muted uppercase sm:h-8 sm:gap-2 sm:px-3 sm:text-[11px] sm:tracking-[0.14em]">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                Demo mode
              </span>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          <section className="hero-wash border-b border-rule">
            <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-16 lg:py-24">
              <div>
                <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-accent">
                  AI campaign workspace · Demo
                </p>
                <h1 className="mt-5 max-w-[13ch] font-display text-[2.9rem] leading-[0.98] font-semibold tracking-[-0.035em] text-balance text-ink sm:text-6xl lg:text-7xl">
                  From a plain goal to a{" "}
                  <em className="font-light text-accent italic">launch-ready</em> campaign.
                </h1>
                <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
                  Describe what you want to promote. Campaign Copilot drafts the audience, budget
                  split, and ad copy as editable cards — then stops and waits for your approval
                  before anything launches.
                </p>

                <dl className="mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t border-rule pt-6">
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                      Setup
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-ink">No key. No backend.</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                      Control
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-ink">Edit, approve, or reject.</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                      Launch
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-ink">Simulated in demo mode.</dd>
                  </div>
                </dl>
              </div>

              <aside
                aria-label="Workspace status"
                className="rule-shadow border border-rule-strong bg-surface p-6 sm:p-7"
              >
                <div className="flex items-center justify-between gap-4 border-b border-rule pb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
                  <span>Workspace</span>
                  <span>Shell · Phase 2</span>
                </div>
                <h2 className="mt-6 font-display text-3xl leading-tight font-medium tracking-[-0.02em] text-ink">
                  The desk is being set up.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                  This first build confirms the static export, editorial theme, and GitHub Pages
                  pipeline. The brief composer, streaming agent, and editable campaign cards arrive
                  in the next phases.
                </p>
                <div className="mt-7 space-y-3 border-t border-rule pt-5 text-sm">
                  <p className="flex items-start gap-3 text-ink-muted">
                    <span
                      aria-hidden="true"
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-accent"
                    />
                    <span>Streamed agent reply and tool-call steps</span>
                  </p>
                  <p className="flex items-start gap-3 text-ink-muted">
                    <span
                      aria-hidden="true"
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-accent"
                    />
                    <span>Editable audience, budget, and ad copy cards</span>
                  </p>
                  <p className="flex items-start gap-3 font-medium text-ink">
                    <span
                      aria-hidden="true"
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-accent"
                    />
                    <span>An approval gate that never gets skipped</span>
                  </p>
                </div>
              </aside>
            </div>
          </section>

          <section aria-labelledby="how-it-works" className="bg-canvas">
            <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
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

              <ol className="mt-10 grid gap-px overflow-hidden border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-5">
                {STEPS.map((step) => (
                  <li
                    key={step.number}
                    className={`flex flex-col gap-4 p-5 sm:p-6 ${
                      "emphasis" in step && step.emphasis
                        ? "bg-surface-muted"
                        : "bg-surface"
                    }`}
                  >
                    <span className="font-mono text-xs tracking-[0.16em] text-accent">
                      {step.number}
                    </span>
                    <div>
                      <h3 className="font-display text-2xl leading-none font-medium tracking-[-0.02em] text-ink">
                        {step.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-ink-muted">{step.copy}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </main>

        <footer className="border-t border-rule bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-6 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p>
              Campaign Copilot is a portfolio demo. All brands, audiences, and results are
              fictional; launches are simulated.
            </p>
            <p className="font-mono tracking-[0.08em] uppercase">Built with Next.js · TypeScript</p>
          </div>
        </footer>
      </div>
    </>
  );
}
