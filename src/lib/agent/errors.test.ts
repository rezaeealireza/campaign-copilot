import { describe, expect, it } from "vitest";

import {
  abortableSleep,
  createAbortError,
  createAgentError,
  isAbortError,
  throwIfAborted,
} from "./errors";

describe("agent errors", () => {
  it("maps codes to safe defaults and allows safe overrides", () => {
    const timeout = createAgentError("TOOL_TIMEOUT");
    expect(timeout.code).toBe("TOOL_TIMEOUT");
    expect(timeout.retryable).toBe(true);
    expect(timeout.message).toMatch(/timed out/i);

    const auth = createAgentError("AUTH_FAILED");
    expect(auth.retryable).toBe(false);
    expect(auth.message).toMatch(/api key/i);

    const custom = createAgentError("NETWORK_ERROR", {
      message: "Could not reach the endpoint.",
      retryable: false,
    });
    expect(custom).toEqual({
      code: "NETWORK_ERROR",
      message: "Could not reach the endpoint.",
      retryable: false,
    });
  });

  it("resolves a short real abort-aware timer", async () => {
    await expect(abortableSleep(1)).resolves.toBeUndefined();
  });

  it("recognizes AbortError values and aborts throws", () => {
    expect(isAbortError(createAbortError())).toBe(true);
    expect(isAbortError(new Error("nope"))).toBe(false);
    expect(isAbortError(null)).toBe(false);

    const controller = new AbortController();
    expect(() => throwIfAborted(controller.signal)).not.toThrow();
    controller.abort();
    expect(() => throwIfAborted(controller.signal)).toThrowError(
      expect.objectContaining({ name: "AbortError" }),
    );
  });

  it("resolves abortableSleep immediately for zero delay and rejects promptly on abort", async () => {
    await expect(abortableSleep(0)).resolves.toBeUndefined();

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    await expect(abortableSleep(10, alreadyAborted.signal)).rejects.toMatchObject({
      name: "AbortError",
    });

    const controller = new AbortController();
    const pending = abortableSleep(60_000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
