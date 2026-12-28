"use client";

import { useEffect, useRef } from "react";

import { CloseIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface ModeDialogProps {
  open: boolean;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ModeDialog({ open, onClose }: ModeDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previouslyFocused = document.activeElement;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const container = dialogRef.current;
      if (!container) {
        return;
      }
      const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mode-dialog-title"
        aria-describedby="mode-dialog-description"
        className="rule-shadow w-full max-w-md border border-rule-strong bg-surface p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-accent">
              Workspace configuration
            </p>
            <h2
              id="mode-dialog-title"
              className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-ink"
            >
              Agent mode
            </h2>
          </div>
          <Button
            ref={closeButtonRef}
            variant="ghost"
            size="small"
            onClick={onClose}
            aria-label="Close agent mode dialog"
            className="size-9 shrink-0 px-0"
          >
            <CloseIcon className="size-4" />
          </Button>
        </div>

        <div id="mode-dialog-description" className="mt-4 space-y-3 text-sm leading-relaxed text-ink-muted">
          <div className="flex items-center gap-2">
            <Badge tone="accent">Demo mode</Badge>
            <span className="text-xs text-ink-subtle">Active</span>
          </div>
          <p>
            Demo mode uses scripted responses and works without an API key or network connection.
            Every launch is simulated — no ads are purchased and no ad platform is contacted.
          </p>
          <p className="rounded-sm border border-rule bg-canvas px-3 py-2.5 text-xs">
            Only Demo mode is available in this build. Reloading always returns to Demo mode;
            the theme preference is the only stored setting.
          </p>
        </div>

        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
