import type { AgentError, AgentErrorCode } from "./schemas";

const DEFAULT_ERRORS: Record<AgentErrorCode, { message: string; retryable: boolean }> = {
  TOOL_TIMEOUT: {
    message: "The step timed out. Retry to try again.",
    retryable: true,
  },
  TOOL_FAILED: {
    message: "The step could not be completed. Retry to try again.",
    retryable: true,
  },
  INVALID_TOOL_ARGUMENTS: {
    message: "The model returned invalid tool data. Retry to try again.",
    retryable: true,
  },
  MODEL_OUTPUT_INVALID: {
    message: "The model returned an invalid response. Start over to try again.",
    retryable: false,
  },
  AUTH_FAILED: {
    message: "The API key was rejected. Check the key and live model settings.",
    retryable: false,
  },
  RATE_LIMITED: {
    message: "The model provider is rate limiting requests. Wait a moment and retry.",
    retryable: true,
  },
  NETWORK_ERROR: {
    message:
      "Could not reach the model endpoint. Check your network and the provider's CORS settings, then retry.",
    retryable: true,
  },
  BAD_REQUEST: {
    message: "The endpoint rejected the request. Check the live model settings.",
    retryable: false,
  },
  UNKNOWN: {
    message: "Something went wrong. Start over to try again.",
    retryable: false,
  },
};

/** Build a safe, user-facing error without leaking provider or key details. */
export function createAgentError(
  code: AgentErrorCode,
  overrides: Partial<Pick<AgentError, "message" | "retryable">> = {},
): AgentError {
  const defaults = DEFAULT_ERRORS[code];
  return {
    code,
    message: overrides.message ?? defaults.message,
    retryable: overrides.retryable ?? defaults.retryable,
  };
}

export function createAbortError(): Error {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/** Throw a recognizable AbortError when the signal has already been aborted. */
export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

/** Abort-aware timer used by MockAgent's default pacing. */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
