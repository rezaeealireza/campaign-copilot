"use client";

import { useState } from "react";

import type { AudiencePlan } from "@/lib/agent";
import { formatSharePercent } from "@/lib/campaign/budget";
import { normalizeCommaList, type DraftValidationIssue } from "@/lib/campaign/draft-validation";
import { formatAgeRange, formatReach } from "@/lib/campaign/format";
import { errorsForPath, errorsUnderPath } from "@/lib/campaign/validation-errors";
import { cn } from "@/lib/cn";
import type { AudienceEditChanges } from "@/lib/state/run-machine";

export interface AudienceCardProps {
  audience: AudiencePlan | undefined;
  editing: boolean;
  issues: readonly DraftValidationIssue[];
  onUpdate: (changes: AudienceEditChanges) => void;
  /** Changing this key remounts local raw inputs after Reset to suggested values. */
  resetKey?: number;
}

function joinIds(...ids: Array<string | false | undefined>): string | undefined {
  const value = ids.filter(Boolean).join(" ");
  return value.length > 0 ? value : undefined;
}

function FieldError({ id, messages }: { id: string; messages: readonly string[] }) {
  if (messages.length === 0) {
    return null;
  }
  return (
    <p id={id} className="mt-1.5 text-xs font-medium text-danger">
      {messages.join(" ")}
    </p>
  );
}

function SegmentAndReachDetails({ audience }: { audience: AudiencePlan }) {
  return (
    <div className="mt-5 border-t border-rule pt-4">
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
            Age range
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink">
            {formatAgeRange(audience.ageMin, audience.ageMax)}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
            Estimated reach
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink">
            {formatReach(audience.estimatedReachMin, audience.estimatedReachMax)}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
            Segments
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink">{audience.segments.length}</dd>
        </div>
      </dl>

      <ul className="mt-4 space-y-2.5">
        {audience.segments.map((segment) => (
          <li
            key={segment.id}
            className="rounded-sm border border-rule bg-canvas px-3 py-2.5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-ink">{segment.name}</p>
              <span className="font-mono text-[11px] font-medium text-accent">
                {formatSharePercent(segment.sharePercent)}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{segment.description}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-ink-subtle">
        Segments and reach are fixed calculations from the agent&apos;s plan.
      </p>
    </div>
  );
}

interface AudienceEditorProps {
  audience: AudiencePlan;
  issues: readonly DraftValidationIssue[];
  onUpdate: (changes: AudienceEditChanges) => void;
}

function AudienceEditor({ audience, issues, onUpdate }: AudienceEditorProps) {
  const [ageMinText, setAgeMinText] = useState(
    audience.ageMin === 0 ? "" : String(audience.ageMin),
  );
  const [ageMaxText, setAgeMaxText] = useState(
    audience.ageMax === 0 ? "" : String(audience.ageMax),
  );
  const [locationsText, setLocationsText] = useState(audience.locations.join(", "));
  const [interestsText, setInterestsText] = useState(audience.interests.join(", "));

  const nameErrors = errorsForPath(issues, "audience.name");
  const summaryErrors = errorsForPath(issues, "audience.summary");
  const ageMinErrors = errorsForPath(issues, "audience.ageMin");
  const ageMaxErrors = errorsForPath(issues, "audience.ageMax");
  const locationsErrors = errorsUnderPath(issues, "audience.locations");
  const interestsErrors = errorsUnderPath(issues, "audience.interests");

  function handleAgeChange(raw: string, target: "ageMin" | "ageMax") {
    const trimmed = raw.trim();
    const parsed = trimmed === "" ? 0 : Number(trimmed);
    const value = Number.isInteger(parsed) ? parsed : 0;
    if (target === "ageMin") {
      setAgeMinText(raw);
      onUpdate({ ageMin: value });
    } else {
      setAgeMaxText(raw);
      onUpdate({ ageMax: value });
    }
  }

  return (
    <div className="mt-4">
      <div className="grid gap-4">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="audience-name-input" className="text-xs font-semibold text-ink">
              Audience name
            </label>
            <span className="font-mono text-[10px] text-ink-subtle">
              {audience.name.length}/80
            </span>
          </div>
          <input
            id="audience-name-input"
            type="text"
            value={audience.name}
            maxLength={80}
            aria-invalid={nameErrors.length > 0 || undefined}
            aria-describedby={joinIds(
              "audience-name-count",
              nameErrors.length > 0 && "audience-name-error",
            )}
            onChange={(event) => onUpdate({ name: event.target.value })}
            className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-canvas px-3 py-2 text-sm text-ink aria-invalid:border-danger"
          />
          <span id="audience-name-count" className="sr-only">
            {audience.name.length} of 80 characters
          </span>
          <FieldError id="audience-name-error" messages={nameErrors} />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="audience-summary-input" className="text-xs font-semibold text-ink">
              Summary
            </label>
            <span className="font-mono text-[10px] text-ink-subtle">
              {audience.summary.length}/280
            </span>
          </div>
          <textarea
            id="audience-summary-input"
            rows={3}
            value={audience.summary}
            maxLength={280}
            aria-invalid={summaryErrors.length > 0 || undefined}
            aria-describedby={joinIds(
              "audience-summary-count",
              summaryErrors.length > 0 && "audience-summary-error",
            )}
            onChange={(event) => onUpdate({ summary: event.target.value })}
            className="mt-1.5 w-full resize-y rounded-sm border border-rule-strong bg-canvas px-3 py-2 text-sm leading-relaxed text-ink aria-invalid:border-danger"
          />
          <span id="audience-summary-count" className="sr-only">
            {audience.summary.length} of 280 characters
          </span>
          <FieldError id="audience-summary-error" messages={summaryErrors} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="audience-age-min-input" className="text-xs font-semibold text-ink">
              Age min
            </label>
            <input
              id="audience-age-min-input"
              type="number"
              inputMode="numeric"
              min={13}
              max={99}
              step={1}
              value={ageMinText}
              aria-invalid={ageMinErrors.length > 0 || undefined}
              aria-describedby={ageMinErrors.length > 0 ? "audience-age-min-error" : undefined}
              onChange={(event) => handleAgeChange(event.target.value, "ageMin")}
              className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-canvas px-3 py-2 text-sm text-ink aria-invalid:border-danger"
            />
            <FieldError id="audience-age-min-error" messages={ageMinErrors} />
          </div>
          <div>
            <label htmlFor="audience-age-max-input" className="text-xs font-semibold text-ink">
              Age max
            </label>
            <input
              id="audience-age-max-input"
              type="number"
              inputMode="numeric"
              min={13}
              max={99}
              step={1}
              value={ageMaxText}
              aria-invalid={ageMaxErrors.length > 0 || undefined}
              aria-describedby={ageMaxErrors.length > 0 ? "audience-age-max-error" : undefined}
              onChange={(event) => handleAgeChange(event.target.value, "ageMax")}
              className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-canvas px-3 py-2 text-sm text-ink aria-invalid:border-danger"
            />
            <FieldError id="audience-age-max-error" messages={ageMaxErrors} />
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="audience-locations-input" className="text-xs font-semibold text-ink">
              Locations
            </label>
            <span className="font-mono text-[10px] text-ink-subtle">
              {audience.locations.length}/10
            </span>
          </div>
          <p id="audience-locations-hint" className="mt-0.5 text-[11px] text-ink-subtle">
            Comma-separated, up to 10 locations. Duplicates and extra spaces are removed on save.
          </p>
          <input
            id="audience-locations-input"
            type="text"
            value={locationsText}
            aria-invalid={locationsErrors.length > 0 || undefined}
            aria-describedby={joinIds(
              "audience-locations-hint",
              locationsErrors.length > 0 && "audience-locations-error",
            )}
            onChange={(event) => {
              const raw = event.target.value;
              const normalized = normalizeCommaList(raw);
              setLocationsText(raw);
              onUpdate({ locations: normalized });
            }}
            className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-canvas px-3 py-2 text-sm text-ink aria-invalid:border-danger"
          />
          <FieldError id="audience-locations-error" messages={locationsErrors} />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="audience-interests-input" className="text-xs font-semibold text-ink">
              Interests
            </label>
            <span className="font-mono text-[10px] text-ink-subtle">
              {audience.interests.length}/12
            </span>
          </div>
          <p id="audience-interests-hint" className="mt-0.5 text-[11px] text-ink-subtle">
            Comma-separated, up to 12 interests. Duplicates and extra spaces are removed on save.
          </p>
          <input
            id="audience-interests-input"
            type="text"
            value={interestsText}
            aria-invalid={interestsErrors.length > 0 || undefined}
            aria-describedby={joinIds(
              "audience-interests-hint",
              interestsErrors.length > 0 && "audience-interests-error",
            )}
            onChange={(event) => {
              const raw = event.target.value;
              const normalized = normalizeCommaList(raw);
              setInterestsText(raw);
              onUpdate({ interests: normalized });
            }}
            className="mt-1.5 min-h-11 w-full rounded-sm border border-rule-strong bg-canvas px-3 py-2 text-sm text-ink aria-invalid:border-danger"
          />
          <FieldError id="audience-interests-error" messages={interestsErrors} />
        </div>
      </div>

      <SegmentAndReachDetails audience={audience} />
    </div>
  );
}

export function AudienceCard({
  audience,
  editing,
  issues,
  onUpdate,
  resetKey = 0,
}: AudienceCardProps) {
  const segmentErrors = errorsForPath(issues, "audience.segments");

  return (
    <section
      aria-labelledby="audience-heading"
      className={cn(
        "border bg-surface p-4 sm:p-5",
        editing ? "border-accent/50" : "border-rule",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3
          id="audience-heading"
          className="font-display text-xl font-semibold tracking-[-0.015em] text-ink"
        >
          <span className="mr-2 font-mono text-xs font-medium text-accent">02</span>
          Audience
        </h3>
        {editing ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
            Editing
          </span>
        ) : null}
      </div>

      {!audience ? (
        <div className="mt-4 space-y-2" aria-busy="true">
          <p className="text-sm text-ink-muted">
            Waiting for audience research. The audience plan, segments, and estimated reach will
            appear here.
          </p>
          <div aria-hidden="true" className="space-y-2">
            <div className="h-3 w-3/4 rounded-sm bg-surface-muted" />
            <div className="h-3 w-1/2 rounded-sm bg-surface-muted" />
          </div>
        </div>
      ) : editing ? (
        <>
          <AudienceEditor key={resetKey} audience={audience} issues={issues} onUpdate={onUpdate} />
          {segmentErrors.length > 0 ? (
            <p className="mt-3 text-xs font-medium text-danger">{segmentErrors.join(" ")}</p>
          ) : null}
        </>
      ) : (
        <div className="mt-4">
          <p className="text-base font-semibold text-ink">{audience.name}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{audience.summary}</p>

          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Age range
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {formatAgeRange(audience.ageMin, audience.ageMax)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Estimated reach
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {formatReach(audience.estimatedReachMin, audience.estimatedReachMax)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
                Locations
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {audience.locations.join(", ")}
              </dd>
            </div>
          </dl>

          <div className="mt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
              Interests
            </p>
            <p className="mt-1 text-sm text-ink">{audience.interests.join(" · ")}</p>
          </div>

          <div className="mt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle">
              Segments
            </p>
            <ul className="mt-2 space-y-2.5">
              {audience.segments.map((segment) => (
                <li
                  key={segment.id}
                  className="rounded-sm border border-rule bg-canvas px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">{segment.name}</p>
                    <span className="font-mono text-[11px] font-medium text-accent">
                      {formatSharePercent(segment.sharePercent)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {segment.description}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
