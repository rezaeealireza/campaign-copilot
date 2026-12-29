"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { CloseIcon, EyeIcon, EyeOffIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  validateLiveConfig,
  type AgentMode,
  type AgentModeSelection,
  type LiveModelConfig,
  type LiveModelConfigErrors,
} from "@/lib/agent";
import { cn } from "@/lib/cn";

export interface ModeDialogProps {
  open: boolean;
  currentMode: AgentMode;
  currentLiveConfig: LiveModelConfig | null;
  onClose: () => void;
  onApply: (selection: AgentModeSelection) => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const INPUT_CLASS =
  "mt-1.5 w-full rounded-sm border border-rule-strong bg-canvas px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle/75 aria-invalid:border-danger";

function ModeDialogContent({
  currentMode,
  currentLiveConfig,
  onClose,
  onApply,
}: Omit<ModeDialogProps, "open">) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const baseUrlRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLInputElement>(null);
  const apiKeyRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<AgentMode>(currentMode);
  const [baseUrl, setBaseUrl] = useState(currentLiveConfig?.baseUrl ?? "");
  const [model, setModel] = useState(currentLiveConfig?.model ?? "");
  const [apiKey, setApiKey] = useState(currentLiveConfig?.apiKey ?? "");
  const [showKey, setShowKey] = useState(false);
  const [errors, setErrors] = useState<LiveModelConfigErrors>({});
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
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
  }, []);

  function clearError(field: keyof LiveModelConfigErrors) {
    setErrors((previous) => {
      if (previous[field] === undefined) {
        return previous;
      }
      const next = { ...previous };
      delete next[field];
      return next;
    });
  }

  function handleModeChange(nextMode: AgentMode) {
    setMode(nextMode);
    setErrors({});
    if (nextMode === "demo") {
      setBaseUrl("");
      setModel("");
      setApiKey("");
      setShowKey(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "demo") {
      setErrors({});
      setBaseUrl("");
      setModel("");
      setApiKey("");
      setShowKey(false);
      onApply({ mode: "demo" });
      return;
    }

    const validation = validateLiveConfig({ baseUrl, model, apiKey });
    if (!validation.ok) {
      setErrors(validation.errors);
      if (validation.errors.baseUrl) {
        baseUrlRef.current?.focus();
      } else if (validation.errors.model) {
        modelRef.current?.focus();
      } else if (validation.errors.apiKey) {
        apiKeyRef.current?.focus();
      }
      return;
    }

    setErrors({});
    onApply({ mode: "live", config: validation.config });
  }

  const hasErrors = Boolean(errors.baseUrl || errors.model || errors.apiKey);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mode-dialog-title"
        aria-describedby="mode-dialog-description"
        className="rule-shadow my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto border border-rule-strong bg-surface p-5 sm:p-6"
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

        <p
          id="mode-dialog-description"
          className="mt-4 text-sm leading-relaxed text-ink-muted"
        >
          Choose between scripted Demo mode and your own OpenAI-compatible endpoint. Launches stay
          simulated in both modes and nothing is stored after you reload.
        </p>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          <fieldset>
            <legend className="text-sm font-medium text-ink">Mode</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-sm border p-3 transition-colors",
                  mode === "demo"
                    ? "border-accent bg-surface-muted"
                    : "border-rule bg-canvas hover:border-rule-strong",
                )}
              >
                <input
                  type="radio"
                  name="agent-mode"
                  value="demo"
                  checked={mode === "demo"}
                  onChange={() => handleModeChange("demo")}
                  aria-labelledby="mode-demo-label"
                  aria-describedby="mode-demo-description"
                  className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="min-w-0">
                  <span id="mode-demo-label" className="block text-sm font-semibold text-ink">
                    Demo mode
                  </span>
                  <span
                    id="mode-demo-description"
                    className="mt-0.5 block text-xs leading-relaxed text-ink-muted"
                  >
                    Scripted responses. Works offline; launches are simulated.
                  </span>
                </span>
              </label>

              <label
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-sm border p-3 transition-colors",
                  mode === "live"
                    ? "border-accent bg-surface-muted"
                    : "border-rule bg-canvas hover:border-rule-strong",
                )}
              >
                <input
                  type="radio"
                  name="agent-mode"
                  value="live"
                  checked={mode === "live"}
                  onChange={() => handleModeChange("live")}
                  aria-labelledby="mode-live-label"
                  aria-describedby="mode-live-description"
                  className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                />
                <span className="min-w-0">
                  <span id="mode-live-label" className="block text-sm font-semibold text-ink">
                    Live model
                  </span>
                  <span
                    id="mode-live-description"
                    className="mt-0.5 block text-xs leading-relaxed text-ink-muted"
                  >
                    Call your own OpenAI-compatible endpoint directly from this tab.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          {mode === "demo" ? (
            <div className="rounded-sm border border-rule bg-canvas px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
              <p>
                Demo mode uses scripted responses and works without an API key or network
                connection. Every launch is simulated — no ads are purchased and no ad platform is
                contacted.
              </p>
              <p className="mt-2">
                Switching to Demo mode clears any live configuration and API key from memory.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {hasErrors ? (
                <div
                  role="alert"
                  className="border-l-4 border-danger bg-danger-soft px-3 py-2.5 text-xs font-medium text-danger"
                >
                  Check the highlighted fields before connecting.
                </div>
              ) : null}

              <div>
                <label htmlFor="live-base-url" className="block text-sm font-medium text-ink">
                  Base URL
                </label>
                <p id="live-base-url-hint" className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Use HTTPS, or HTTP only for localhost or 127.0.0.1. No embedded credentials,
                  query string, or fragment. Trailing slashes are removed before /chat/completions
                  is appended.
                </p>
                <input
                  ref={baseUrlRef}
                  id="live-base-url"
                  name="baseUrl"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={baseUrl}
                  onChange={(event) => {
                    setBaseUrl(event.target.value);
                    clearError("baseUrl");
                  }}
                  aria-invalid={errors.baseUrl ? true : undefined}
                  aria-describedby={
                    errors.baseUrl
                      ? "live-base-url-hint live-base-url-error"
                      : "live-base-url-hint"
                  }
                  placeholder="https://api.example.com/v1"
                  className={INPUT_CLASS}
                />
                {errors.baseUrl ? (
                  <p id="live-base-url-error" className="mt-1.5 text-xs font-medium text-danger">
                    {errors.baseUrl}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="live-model" className="block text-sm font-medium text-ink">
                  Model
                </label>
                <input
                  ref={modelRef}
                  id="live-model"
                  name="model"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={model}
                  onChange={(event) => {
                    setModel(event.target.value);
                    clearError("model");
                  }}
                  aria-invalid={errors.model ? true : undefined}
                  aria-describedby={errors.model ? "live-model-error" : undefined}
                  placeholder="your-model-name"
                  className={INPUT_CLASS}
                />
                {errors.model ? (
                  <p id="live-model-error" className="mt-1.5 text-xs font-medium text-danger">
                    {errors.model}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="live-api-key" className="block text-sm font-medium text-ink">
                  API key
                </label>
                <p id="live-api-key-hint" className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Kept in this tab&apos;s memory only. It is never saved to storage.
                </p>
                <div className="relative">
                  <input
                    ref={apiKeyRef}
                    id="live-api-key"
                    name="apiKey"
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={apiKey}
                    onChange={(event) => {
                      setApiKey(event.target.value);
                      clearError("apiKey");
                    }}
                    aria-invalid={errors.apiKey ? true : undefined}
                    aria-describedby={
                      errors.apiKey
                        ? "live-api-key-hint live-api-key-error"
                        : "live-api-key-hint"
                    }
                    className={cn(INPUT_CLASS, "pr-12")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((previous) => !previous)}
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                    aria-pressed={showKey}
                    aria-controls="live-api-key"
                    className="absolute top-1/2 right-1.5 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-sm text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                  >
                    {showKey ? (
                      <EyeOffIcon className="size-4" />
                    ) : (
                      <EyeIcon className="size-4" />
                    )}
                  </button>
                </div>
                {errors.apiKey ? (
                  <p id="live-api-key-error" className="mt-1.5 text-xs font-medium text-danger">
                    {errors.apiKey}
                  </p>
                ) : null}
              </div>

              <div className="rounded-sm border border-warning/35 bg-warning-soft px-3.5 py-3 text-xs leading-relaxed text-ink">
                <p className="font-medium">In-memory key and direct browser request</p>
                <p className="mt-1">
                  The API key stays in this tab&apos;s memory only and is sent directly to the
                  endpoint you enter. It is never stored by this app. Reloading returns to Demo
                  mode, and switching to Demo mode clears the key and live configuration.
                </p>
                <p className="mt-1.5">
                  Your provider must allow browser CORS, SSE streaming, and function tool calling
                  with a named tool_choice. There is no server proxy.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {mode === "live" ? "Connect live model" : "Use Demo mode"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ModeDialog({ open, ...props }: ModeDialogProps) {
  if (!open) {
    return null;
  }
  return <ModeDialogContent {...props} />;
}
