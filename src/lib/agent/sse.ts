import { createAbortError, throwIfAborted } from "./errors";

export interface SseReadOptions {
  signal?: AbortSignal;
}

/** Safe protocol error thrown for malformed SSE/JSON payloads. */
export class SseParseError extends Error {
  constructor(message = "The server sent a malformed streaming response.") {
    super(message);
    this.name = "SseParseError";
  }
}

/**
 * Read Server-Sent Events from a web ReadableStream.
 *
 * Handles partial lines/UTF-8 chunks, CRLF and LF newlines, comments,
 * multiple `data:` lines per event, an EOF flush, and `data: [DONE]`.
 * Yields the joined data payload for each complete event.
 */
export async function* readSseData(
  stream: ReadableStream<Uint8Array>,
  options: SseReadOptions = {},
): AsyncGenerator<string, void, void> {
  const { signal } = options;
  throwIfAborted(signal);

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let dataLines: string[] = [];
  let streamDone = false;
  let doneSeen = false;

  const onAbort = () => {
    void reader.cancel().catch(() => {
      // Cancellation can reject if the stream already closed; the abort check
      // after the pending read still surfaces the AbortError.
    });
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  function consumeLine(line: string): { done: boolean; payload: string | null } {
    if (line.endsWith("\r")) {
      return consumeLine(line.slice(0, -1));
    }
    if (line === "") {
      if (dataLines.length === 0) {
        return { done: false, payload: null };
      }
      const payload = dataLines.join("\n");
      dataLines = [];
      if (payload.trim() === "[DONE]") {
        return { done: true, payload: null };
      }
      return { done: false, payload };
    }
    if (line.startsWith("data:")) {
      let value = line.slice(5);
      if (value.startsWith(" ")) {
        value = value.slice(1);
      }
      dataLines.push(value);
    }
    // Other SSE fields (`event:`, `id:`, `retry:`) and comments are ignored;
    // OpenAI-compatible streams send JSON in `data:` lines.
    return { done: false, payload: null };
  }

  try {
    while (!doneSeen) {
      throwIfAborted(signal);
      const read = await reader.read();
      throwIfAborted(signal);
      if (read.done) {
        streamDone = true;
        break;
      }
      buffer += decoder.decode(read.value, { stream: true });

      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex >= 0) {
        const rawLine = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        const processed = consumeLine(rawLine);
        if (processed.done) {
          doneSeen = true;
          break;
        }
        if (processed.payload !== null) {
          yield processed.payload;
          throwIfAborted(signal);
        }
        newlineIndex = buffer.indexOf("\n");
      }
    }

    if (!doneSeen) {
      buffer += decoder.decode();
      if (buffer.length > 0) {
        const processed = consumeLine(buffer);
        buffer = "";
        if (processed.done) {
          doneSeen = true;
        } else if (processed.payload !== null) {
          yield processed.payload;
        }
      }
      if (!doneSeen && dataLines.length > 0) {
        const payload = dataLines.join("\n");
        dataLines = [];
        if (payload.trim() !== "[DONE]") {
          yield payload;
        }
      }
    }
  } catch (error) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    throw error;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    if (!streamDone) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancellation failures while cleaning up an aborted/finished stream.
      }
    }
    reader.releaseLock();
  }
}

/** Parse each SSE data payload as JSON with a safe parse error. */
export async function* parseSseJson(
  stream: ReadableStream<Uint8Array>,
  options: SseReadOptions = {},
): AsyncGenerator<unknown, void, void> {
  for await (const data of readSseData(stream, options)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      throw new SseParseError("The server sent malformed JSON in the stream.");
    }
    yield parsed;
  }
}
