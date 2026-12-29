"use client";

import type { ReactNode } from "react";

import { CheckIcon, EditIcon, SpinnerIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { validateCampaignDraft } from "@/lib/campaign/draft-validation";
import { formatCurrency, formatDuration, formatMoney } from "@/lib/campaign/format";
import type { RunState, RunStatus } from "@/lib/state/run-machine";

export interface ApprovalDockProps {
  state: RunState;
  onApprove: () => void;
  onEdit: () => void;
  onReject: () => void;
  onSave: () => void;
  onDiscard: () => void;
  onStartOver: () => void;
}

export function shouldShowApprovalDock(status: RunStatus): boolean {
  return (
    status === "awaiting_approval" ||
    status === "editing" ||
    status === "launching" ||
    status === "rejecting" ||
    status === "launched" ||
    status === "rejected"
  );
}

export function ApprovalDock({
  state,
  onApprove,
  onEdit,
  onReject,
  onSave,
  onDiscard,
  onStartOver,
}: ApprovalDockProps) {
  if (!shouldShowApprovalDock(state.status)) {
    return null;
  }

  const revision = state.proposal?.revision ?? 1;
  let content: ReactNode = null;

  switch (state.status) {
    case "awaiting_approval": {
      content = (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">Decision required</Badge>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              Revision {revision} — approval required{state.edited ? " · edited" : ""}
            </span>
          </div>
          <h2
            id="approval-dock-heading"
            tabIndex={-1}
            className="mt-2 font-display text-xl font-semibold tracking-[-0.015em] text-ink focus:outline-none sm:text-2xl"
          >
            Approve, edit, or reject this campaign.
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Nothing launches until you approve.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Button variant="primary" onClick={onApprove}>
              <CheckIcon className="size-4" />
              Approve campaign
            </Button>
            <Button variant="secondary" onClick={onEdit}>
              <EditIcon className="size-4" />
              Edit proposal
            </Button>
            <Button variant="danger" onClick={onReject}>
              Reject
            </Button>
          </div>
        </div>
      );
      break;
    }

    case "editing": {
      const validation =
        state.editBuffer !== null
          ? validateCampaignDraft(state.editBuffer)
          : { valid: false as const, issues: [] };
      const issueMessages = validation.valid ? [] : validation.issues.map((issue) => issue.message);

      content = (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">Editing</Badge>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              Editing revision {revision} — saved snapshot unchanged
            </span>
          </div>
          <h2
            id="approval-dock-heading"
            tabIndex={-1}
            className="mt-2 font-display text-xl font-semibold tracking-[-0.015em] text-ink focus:outline-none sm:text-2xl"
          >
            Save changes to return to approval.
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Nothing launches while you edit. Reject discards these changes and rejects the saved
            proposal.
          </p>

          {!validation.valid ? (
            <div
              role="status"
              className="mt-2.5 rounded-sm border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              <p className="font-semibold">
                {issueMessages.length} validation{" "}
                {issueMessages.length === 1 ? "issue" : "issues"} blocking save:
              </p>
              <ul className="mt-1 max-h-24 list-disc space-y-0.5 overflow-y-auto pl-4 leading-relaxed">
                {issueMessages.map((message, index) => (
                  <li key={`${message}-${index}`}>{message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Button variant="primary" onClick={onSave} disabled={!validation.valid}>
              Save changes
            </Button>
            <Button variant="secondary" onClick={onDiscard}>
              Discard edits
            </Button>
            <Button variant="danger" onClick={onReject}>
              Reject
            </Button>
          </div>
        </div>
      );
      break;
    }

    case "launching":
      content = (
        <div aria-busy="true">
          <div className="flex items-center gap-2">
            <SpinnerIcon className="size-4 animate-spin text-accent" />
            <Badge tone="accent">Launching</Badge>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              Approved revision {revision}
            </span>
          </div>
          <h2 className="mt-2 font-display text-xl font-semibold tracking-[-0.015em] text-ink sm:text-2xl">
            Launching approved campaign…
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Confirming the simulated launch. This takes a moment and cannot be cancelled.
          </p>
        </div>
      );
      break;

    case "rejecting":
      content = (
        <div aria-busy="true">
          <div className="flex items-center gap-2">
            <SpinnerIcon className="size-4 animate-spin text-accent" />
            <Badge tone="neutral">Rejecting</Badge>
          </div>
          <h2 className="mt-2 font-display text-xl font-semibold tracking-[-0.015em] text-ink sm:text-2xl">
            Rejecting campaign…
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Nothing will be launched.</p>
        </div>
      );
      break;

    case "launched": {
      const result = state.launchResult;
      const savedDraft = state.proposal?.draft ?? null;
      content = (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">
              <CheckIcon className="size-3" />
              Simulated launch
            </Badge>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              Approved revision {revision}
              {state.edited ? " · edited" : ""}
            </span>
          </div>
          <h2
            id="outcome-heading"
            tabIndex={-1}
            className="mt-2 font-display text-xl font-semibold tracking-[-0.015em] text-ink focus:outline-none sm:text-2xl"
          >
            Campaign launched — simulated.
          </h2>
          <p className="mt-1 text-sm font-medium text-ink">
            Simulated launch — no ads were purchased and no ad platform was contacted.
          </p>
          {result ? (
            <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1.5 text-xs">
              <div>
                <dt className="inline text-ink-subtle">Campaign: </dt>
                <dd className="inline font-semibold text-ink">{result.name}</dd>
              </div>
              <div>
                <dt className="inline text-ink-subtle">ID: </dt>
                <dd className="inline font-mono text-ink">{result.campaignId}</dd>
              </div>
              <div>
                <dt className="inline text-ink-subtle">Market: </dt>
                <dd className="inline font-medium text-ink">{result.market}</dd>
              </div>
              <div>
                <dt className="inline text-ink-subtle">Budget: </dt>
                <dd className="inline font-medium tabular-nums text-ink">
                  {formatCurrency(result.totalMinor, result.currency)}
                </dd>
              </div>
              <div>
                <dt className="inline text-ink-subtle">Duration: </dt>
                <dd className="inline font-medium text-ink">
                  {formatDuration(result.durationDays)}
                </dd>
              </div>
              <div>
                <dt className="inline text-ink-subtle">Ad variants: </dt>
                <dd className="inline font-medium text-ink">{result.variantCount}</dd>
              </div>
            </dl>
          ) : null}
          {savedDraft ? (
            <div
              data-testid="saved-draft-summary"
              className="mt-2.5 space-y-0.5 text-xs leading-relaxed text-ink-muted"
            >
              <p>
                <span className="font-medium text-ink">Saved audience:</span>{" "}
                {savedDraft.audience.name}
                {savedDraft.audience.locations.length > 0
                  ? ` · ${savedDraft.audience.locations.join(", ")}`
                  : ""}
              </p>
              <p>
                <span className="font-medium text-ink">Budget split:</span>{" "}
                {savedDraft.budget.lines
                  .map(
                    (line) =>
                      `${line.channel} ${formatMoney(line.amountMinor, savedDraft.budget.currency)}`,
                  )
                  .join(" · ")}
              </p>
              <p>
                <span className="font-medium text-ink">Ad headlines:</span>{" "}
                {savedDraft.creatives.variants
                  .map((variant) => `“${variant.headline}”`)
                  .join(" · ")}
              </p>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" onClick={onStartOver}>
              Start over
            </Button>
          </div>
        </div>
      );
      break;
    }

    case "rejected":
      content = (
        <div>
          <Badge tone="neutral">Rejected</Badge>
          <h2
            id="outcome-heading"
            tabIndex={-1}
            className="mt-2 font-display text-xl font-semibold tracking-[-0.015em] text-ink focus:outline-none sm:text-2xl"
          >
            Campaign rejected.
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Nothing was launched. No ads were purchased. Saved revision {revision} was not
            launched.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" onClick={onStartOver}>
              Start over
            </Button>
          </div>
        </div>
      );
      break;

    case "idle":
    case "running":
    case "stopped":
    case "step_failed":
    case "error":
      break;
  }

  return (
    <div
      role="region"
      aria-label="Campaign decision"
      data-testid="approval-dock"
      className="dock-shadow fixed inset-x-0 bottom-0 z-40 max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain border-t-2 border-rule-strong bg-surface pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-8">{content}</div>
    </div>
  );
}
