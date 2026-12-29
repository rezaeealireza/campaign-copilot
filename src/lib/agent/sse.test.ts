import { describe, expect, it, vi } from "vitest";

import { makeByteStream } from "@/test/live-fixtures";

import { parseSseJson, readSseData, SseParseError } from "./sse";

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const values: T[] = [];
  for await (const value of iterable) {
    values.push(value);
  }
  return values;
}

function streamFromText(text: string, chunkSize = text.length): ReadableStream<Uint8Array> {
  return makeByteStream(text, { chunkSize });
}

describe("readSseData", () => {
  it("reads multiple events, ignores comments and non-data fields, and stops at [DONE]", async () => {
    const text = [
      ": keep-alive comment\n",
      "event: message\n",
      "id: 1\n",
      'data: {"choices":[{"delta":{"content":"Hello"}}]}\n',
      "\n",
      "data:{\"choices\":[]}\n",
      "\n",
      "data: [DONE]\n",
      "\n",
      'data: {"ignored":true}\n',
      "\n",
    ].join("");

    const payloads = await collect(readSseData(streamFromText(text)));
    expect(payloads).toEqual([
      '{"choices":[{"delta":{"content":"Hello"}}]}',
      '{"choices":[]}',
    ]);
  });

  it("buffers partial lines across chunks without dropping content", async () => {
    const text =
      'data: {"choices":[{"delta":{"content":"Café ☕ — 東京"}}]}\n\ndata: {"choices":[]}\n\n';
    const payloads = await collect(readSseData(streamFromText(text, 1)));
    expect(payloads).toEqual([
      '{"choices":[{"delta":{"content":"Café ☕ — 東京"}}]}',
      '{"choices":[]}',
    ]);
  });

  it("joins multiple data lines within one event using newlines and handles CRLF", async () => {
    const text = 'data: {"choices":\r\ndata: []}\r\n\r\n';
    const payloads = await collect(readSseData(streamFromText(text, 3)));
    expect(payloads).toEqual(['{"choices":\n[]}']);
  });

  it("flushes a final event at EOF without a blank line", async () => {
    const withPayload = await collect(readSseData(streamFromText('data: {"last":true}')));
    expect(withPayload).toEqual(['{"last":true}']);

    const withDone = await collect(readSseData(streamFromText("data: [DONE]")));
    expect(withDone).toEqual([]);
  });
});

describe("parseSseJson", () => {
  it("yields parsed JSON values in order", async () => {
    const text = 'data: {"a":1}\n\ndata: [1,2]\n\ndata: [DONE]\n\n';
    const values = await collect(parseSseJson(streamFromText(text, 2)));
    expect(values).toEqual([{ a: 1 }, [1, 2]]);
  });

  it("throws a safe SseParseError for malformed JSON", async () => {
    const stream = streamFromText('data: {"broken":\n\n');
    await expect(collect(parseSseJson(stream))).rejects.toBeInstanceOf(SseParseError);
    await expect(collect(parseSseJson(streamFromText('data: {"broken":\n\n')))).rejects.toThrow(
      "The server sent malformed JSON in the stream.",
    );
  });
});

describe("SSE abort handling", () => {
  it("throws AbortError before reading an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const onCancel = vi.fn();
    const stream = makeByteStream('data: {"a":1}\n\n', { onCancel });
    await expect(
      collect(readSseData(stream, { signal: controller.signal })),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels a pending reader promptly when aborted", async () => {
    const controller = new AbortController();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(new TextEncoder().encode('data: {"first":true}\n\n'));
        // Intentionally keep the stream open so the consumer waits on read().
      },
      cancel() {
        cancelled = true;
      },
    });

    const received: string[] = [];
    const consumption = (async () => {
      for await (const payload of readSseData(stream, { signal: controller.signal })) {
        received.push(payload);
        controller.abort();
      }
    })();

    await expect(consumption).rejects.toMatchObject({ name: "AbortError" });
    expect(received).toEqual(['{"first":true}']);
    expect(cancelled).toBe(true);
  });
});
