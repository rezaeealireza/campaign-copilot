"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { TOOL_SHORT_LABELS, TOOL_TITLES } from "@/lib/campaign/format";
import type { NarrativeMessage, RunStatus, ToolStep, ToolStepStatus } from "@/lib/state/run-machine";

const NARRATIVE_THROTTLE_MS = 600;

interface AnnouncedSegment {
  id: number;
  text: string;
}

/** Extract completed sentences; flush the full text once streaming ends. */
export function getAnnounceableText(messages: readonly NarrativeMessage[]): {
  text: string;
  streaming: boolean;
} {
  const visible = messages.filter((message) => message.text.length > 0);
  if (visible.length === 0) {
    return { text: "", streaming: false };
  }
  const last = visible[visible.length - 1];
  const streaming = last?.streaming === true;
  const joined = visible.map((message) => message.text).join(" ").trim();
  if (!joined) {
    return { text: "", streaming };
  }
  if (!streaming) {
    return { text: joined, streaming: false };
  }

  const boundary = /[.!?](?:["')\]]*)(?=\s|$)/g;
  let end = -1;
  let match: RegExpExecArray | null = boundary.exec(joined);
  while (match !== null) {
    end = match.index + match[0].length;
    match = boundary.exec(joined);
  }
  return {
    text: end > 0 ? joined.slice(0, end).trim() : "",
    streaming: true,
  };
}

export interface RunAnnouncerProps {
  messages: readonly NarrativeMessage[];
  status: RunStatus;
  steps: readonly ToolStep[];
}

/**
 * Two persistent visually hidden polite channels:
 * 1. Narrative sentences, updated at most once per ~600ms and flushed on message end.
 * 2. Concise step/run status changes, deduplicated per transition.
 */
export function RunAnnouncer({ messages, status, steps }: RunAnnouncerProps) {
  const [segments, setSegments] = useState<AnnouncedSegment[]>([]);
  const [statusMessage, setStatusMessage] = useState("");
  const announcedRef = useRef("");
  const pendingRef = useRef("");
  const lastUpdateRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segmentIdRef = useRef(0);
  const previousStatusRef = useRef<RunStatus>(status);
  const previousStepsRef = useRef<Map<string, ToolStepStatus>>(new Map());
  const lastStatusMessageRef = useRef("");

  const commitPending = useCallback(() => {
    const pending = pendingRef.current;
    if (pending === announcedRef.current) {
      return;
    }
    const delta = pending.slice(announcedRef.current.length);
    announcedRef.current = pending;
    lastUpdateRef.current = Date.now();
    if (delta.length > 0) {
      segmentIdRef.current += 1;
      const id = segmentIdRef.current;
      setSegments((previous) => [...previous, { id, text: delta }]);
    }
  }, []);

  useEffect(() => {
    const { text: target, streaming } = getAnnounceableText(messages);
    const current = announcedRef.current;
    if (target === current) {
      return;
    }

    if (!target.startsWith(current)) {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      announcedRef.current = "";
      pendingRef.current = target;
      lastUpdateRef.current = 0;
      setSegments([]);
      if (target.length === 0) {
        return;
      }
    }

    pendingRef.current = target;

    if (!streaming) {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      commitPending();
      return;
    }

    if (timerRef.current !== null) {
      return;
    }

    const elapsed = Date.now() - lastUpdateRef.current;
    if (elapsed >= NARRATIVE_THROTTLE_MS) {
      commitPending();
      return;
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      commitPending();
    }, NARRATIVE_THROTTLE_MS - elapsed);
  }, [commitPending, messages]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const previousStatus = previousStatusRef.current;
    const previousSteps = previousStepsRef.current;
    const nextSteps = new Map(steps.map((step) => [step.stepId, step.status]));

    let message: string | null = null;

    if (status !== previousStatus) {
      switch (status) {
        case "awaiting_approval":
          message = "Approval required.";
          break;
        case "editing":
          message = "Editing proposal.";
          break;
        case "launched":
          message = "Campaign launched (simulated).";
          break;
        case "rejected":
          message = "Campaign rejected. Nothing was launched.";
          break;
        case "stopped":
          message = "Generation stopped.";
          break;
        case "rejecting":
          message = "Rejecting campaign.";
          break;
        case "error":
          message = "The run failed.";
          break;
        case "idle":
          message = "";
          break;
        case "running":
        case "step_failed":
        case "launching":
          break;
      }
    }

    if (message === null) {
      for (const step of steps) {
        if (previousSteps.get(step.stepId) === step.status) {
          continue;
        }
        if (step.status === "running") {
          message = `${TOOL_TITLES[step.tool]} — running`;
        } else if (step.status === "error") {
          message = `${TOOL_SHORT_LABELS[step.tool]} failed`;
        } else if (step.status === "cancelled") {
          message = `${TOOL_SHORT_LABELS[step.tool]} cancelled`;
        }
      }
    }

    previousStatusRef.current = status;
    previousStepsRef.current = nextSteps;

    if (message === null) {
      return;
    }
    if (message === lastStatusMessageRef.current) {
      return;
    }
    lastStatusMessageRef.current = message;
    setStatusMessage(message);
  }, [status, steps]);

  return (
    <div className="sr-only">
      <div aria-live="polite" aria-atomic="false" data-testid="narrative-announcer">
        {segments.map((segment) => (
          <span key={segment.id}>{segment.text} </span>
        ))}
      </div>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="run-status-announcer"
      >
        {statusMessage}
      </div>
    </div>
  );
}
