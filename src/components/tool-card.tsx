"use client";

import type { ComponentType, SVGProps } from "react";

import {
  AlertIcon,
  CancelIcon,
  CheckIcon,
  ClockIcon,
  LockIcon,
  RetryIcon,
  SpinnerIcon,
} from "@/components/icons";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TOOL_TITLES } from "@/lib/campaign/format";
import type { ToolStep, ToolStepStatus } from "@/lib/state/run-machine";

type StatusIcon = ComponentType<SVGProps<SVGSVGElement>>;

const STATUS_META: Record<
  ToolStepStatus,
  { label: string; tone: BadgeTone; Icon: StatusIcon; iconClass: string }
> = {
  pending: { label: "Pending", tone: "neutral", Icon: ClockIcon, iconClass: "text-ink-subtle" },
  running: { label: "Running", tone: "accent", Icon: SpinnerIcon, iconClass: "animate-spin text-accent" },
  done: { label: "Done", tone: "success", Icon: CheckIcon, iconClass: "text-success" },
  error: { label: "Failed", tone: "danger", Icon: AlertIcon, iconClass: "text-danger" },
  cancelled: { label: "Cancelled", tone: "neutral", Icon: CancelIcon, iconClass: "text-ink-subtle" },
};

export interface ToolCardProps {
  step: ToolStep;
  onRetry?: () => void;
}

export function ToolCard({ step, onRetry }: ToolCardProps) {
  const meta = STATUS_META[step.status];
  const StatusIcon = meta.Icon;
  const isLockedLaunch = step.tool === "launch_campaign" && step.status === "pending";

  let summary: string | null = null;
  if (step.status === "cancelled") {
    if (step.summary === "Not launched") {
      summary = "Not launched";
    } else if (step.tool === "launch_campaign") {
      summary = "Not launched";
    } else {
      summary = "Stopped before completion.";
    }
  } else if (step.status === "pending") {
    summary = isLockedLaunch ? "Waiting for approval" : "Queued";
  } else if (step.status === "running") {
    summary = step.summary ?? "Working on this step…";
  } else if (step.status === "done") {
    summary = step.summary ?? null;
  }

  const canRetry =
    step.status === "error" && step.error?.retryable === true && onRetry !== undefined;

  return (
    <li
      aria-busy={step.status === "running"}
      className="rounded-sm border border-rule bg-surface px-3.5 py-3"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-rule bg-canvas"
          aria-hidden="true"
        >
          {isLockedLaunch ? (
            <LockIcon className="size-3.5 text-ink-subtle" />
          ) : (
            <StatusIcon className={`size-3.5 ${meta.iconClass}`} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <h3 className="text-sm font-semibold text-ink">{TOOL_TITLES[step.tool]}</h3>
            <Badge tone={meta.tone}>
              <StatusIcon className={`size-3 ${meta.iconClass}`} />
              {meta.label}
            </Badge>
          </div>

          {summary ? <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{summary}</p> : null}

          {step.status === "error" && step.error ? (
            <p className="mt-1.5 text-xs leading-relaxed font-medium text-danger">
              {step.error.message}
            </p>
          ) : null}

          {step.status === "error" && step.attempt ? (
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
              Attempt {step.attempt}
            </p>
          ) : null}

          {canRetry ? (
            <Button
              size="small"
              variant="secondary"
              className="mt-2"
              onClick={onRetry}
            >
              <RetryIcon className="size-3.5" />
              Retry step
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
