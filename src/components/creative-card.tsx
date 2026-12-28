"use client";

import type { AdVariant, CreativeSet } from "@/lib/agent";
import type { DraftValidationIssue } from "@/lib/campaign/draft-validation";
import { errorsForPath } from "@/lib/campaign/validation-errors";
import { cn } from "@/lib/cn";

export interface CreativeCardProps {
  creatives: CreativeSet | undefined;
  editing: boolean;
  issues: readonly DraftValidationIssue[];
  onUpdate: (
    variantId: string,
    changes: Partial<Pick<AdVariant, "headline" | "primaryText" | "cta">>,
  ) => void;
}

function joinIds(...ids: Array<string | false | undefined>): string | undefined {
  const value = ids.filter(Boolean).join(" ");
  return value.length > 0 ? value : undefined;
}

export function CreativeCard({ creatives, editing, issues, onUpdate }: CreativeCardProps) {
  return (
    <section
      aria-labelledby="creative-heading"
      className={cn(
        "border bg-surface p-4 sm:p-5",
        editing ? "border-accent/50" : "border-rule",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3
          id="creative-heading"
          className="font-display text-xl font-semibold tracking-[-0.015em] text-ink"
        >
          <span className="mr-2 font-mono text-xs font-medium text-accent">04</span>
          Ad copy
        </h3>
        {editing ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
            Editing
          </span>
        ) : null}
      </div>

      {!creatives ? (
        <div className="mt-4 space-y-2" aria-busy="true">
          <p className="text-sm text-ink-muted">
            Waiting for creative drafting. Three distinct ad variants will appear here.
          </p>
          <div aria-hidden="true" className="space-y-2">
            <div className="h-3 w-2/3 rounded-sm bg-surface-muted" />
            <div className="h-3 w-1/2 rounded-sm bg-surface-muted" />
          </div>
        </div>
      ) : (
        <ol className="mt-4 space-y-3">
          {creatives.variants.map((variant, index) => {
            const labelNumber = index + 1;
            const headlineErrors = errorsForPath(
              issues,
              `creatives.variants.${index}.headline`,
            );
            const primaryTextErrors = errorsForPath(
              issues,
              `creatives.variants.${index}.primaryText`,
            );
            const ctaErrors = errorsForPath(issues, `creatives.variants.${index}.cta`);

            if (!editing) {
              return (
                <li
                  key={variant.id}
                  className="rounded-sm border border-rule bg-canvas p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                      Variant {labelNumber}
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-accent">
                      {variant.angle}
                    </span>
                  </div>
                  <p className="mt-2 font-display text-xl font-semibold leading-snug tracking-[-0.01em] text-ink">
                    {variant.headline}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                    {variant.primaryText}
                  </p>
                  <p className="mt-3 inline-flex rounded-sm border border-accent/35 bg-surface px-2.5 py-1 text-xs font-semibold text-accent">
                    {variant.cta}
                  </p>
                </li>
              );
            }

            return (
              <li key={variant.id}>
                <fieldset className="rounded-sm border border-rule bg-canvas p-4">
                  <legend className="px-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                    Variant {labelNumber} · {variant.angle}
                  </legend>

                  <div className="mt-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <label
                        htmlFor={`creative-headline-${variant.id}`}
                        className="text-xs font-semibold text-ink"
                      >
                        Headline
                      </label>
                      <span
                        id={`creative-headline-count-${variant.id}`}
                        className={cn(
                          "font-mono text-[10px]",
                          variant.headline.length > 60 ? "text-danger" : "text-ink-subtle",
                        )}
                      >
                        {variant.headline.length}/60
                      </span>
                    </div>
                    <input
                      id={`creative-headline-${variant.id}`}
                      type="text"
                      value={variant.headline}
                      maxLength={60}
                      aria-invalid={headlineErrors.length > 0 || undefined}
                      aria-describedby={joinIds(
                        `creative-headline-count-${variant.id}`,
                        headlineErrors.length > 0 &&
                          `creative-headline-error-${variant.id}`,
                      )}
                      onChange={(event) =>
                        onUpdate(variant.id, { headline: event.target.value })
                      }
                      className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-surface px-3 py-2 text-sm text-ink aria-invalid:border-danger"
                    />
                    {headlineErrors.length > 0 ? (
                      <p
                        id={`creative-headline-error-${variant.id}`}
                        className="mt-1.5 text-xs font-medium text-danger"
                      >
                        {headlineErrors.join(" ")}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <label
                        htmlFor={`creative-primary-${variant.id}`}
                        className="text-xs font-semibold text-ink"
                      >
                        Primary text
                      </label>
                      <span
                        id={`creative-primary-count-${variant.id}`}
                        className={cn(
                          "font-mono text-[10px]",
                          variant.primaryText.length > 160
                            ? "text-danger"
                            : "text-ink-subtle",
                        )}
                      >
                        {variant.primaryText.length}/160
                      </span>
                    </div>
                    <textarea
                      id={`creative-primary-${variant.id}`}
                      rows={3}
                      value={variant.primaryText}
                      maxLength={160}
                      aria-invalid={primaryTextErrors.length > 0 || undefined}
                      aria-describedby={joinIds(
                        `creative-primary-count-${variant.id}`,
                        primaryTextErrors.length > 0 &&
                          `creative-primary-error-${variant.id}`,
                      )}
                      onChange={(event) =>
                        onUpdate(variant.id, { primaryText: event.target.value })
                      }
                      className="mt-1.5 w-full resize-y rounded-sm border border-rule-strong bg-surface px-3 py-2 text-sm leading-relaxed text-ink aria-invalid:border-danger"
                    />
                    {primaryTextErrors.length > 0 ? (
                      <p
                        id={`creative-primary-error-${variant.id}`}
                        className="mt-1.5 text-xs font-medium text-danger"
                      >
                        {primaryTextErrors.join(" ")}
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-3 max-w-[14rem]">
                    <div className="flex items-baseline justify-between gap-3">
                      <label
                        htmlFor={`creative-cta-${variant.id}`}
                        className="text-xs font-semibold text-ink"
                      >
                        Call to action
                      </label>
                      <span
                        id={`creative-cta-count-${variant.id}`}
                        className={cn(
                          "font-mono text-[10px]",
                          variant.cta.length > 24 ? "text-danger" : "text-ink-subtle",
                        )}
                      >
                        {variant.cta.length}/24
                      </span>
                    </div>
                    <input
                      id={`creative-cta-${variant.id}`}
                      type="text"
                      value={variant.cta}
                      maxLength={24}
                      aria-invalid={ctaErrors.length > 0 || undefined}
                      aria-describedby={joinIds(
                        `creative-cta-count-${variant.id}`,
                        ctaErrors.length > 0 && `creative-cta-error-${variant.id}`,
                      )}
                      onChange={(event) =>
                        onUpdate(variant.id, { cta: event.target.value })
                      }
                      className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-surface px-3 py-2 text-sm text-ink aria-invalid:border-danger"
                    />
                    {ctaErrors.length > 0 ? (
                      <p
                        id={`creative-cta-error-${variant.id}`}
                        className="mt-1.5 text-xs font-medium text-danger"
                      >
                        {ctaErrors.join(" ")}
                      </p>
                    ) : null}
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
