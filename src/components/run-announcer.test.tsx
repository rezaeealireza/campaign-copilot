import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { NarrativeMessage, ToolStep } from "@/lib/state/run-machine";

import { RunAnnouncer, getAnnounceableText } from "./run-announcer";

describe("getAnnounceableText", () => {
  it("returns only completed sentences while a message is streaming", () => {
    expect(
      getAnnounceableText([
        { id: "m1", role: "agent", text: "First sentence. Second partial", streaming: true },
      ]),
    ).toEqual({ text: "First sentence.", streaming: true });

    expect(
      getAnnounceableText([
        { id: "m1", role: "agent", text: "No punctuation yet", streaming: true },
      ]),
    ).toEqual({ text: "", streaming: true });
  });

  it("flushes the full text when the message ends", () => {
    expect(
      getAnnounceableText([
        { id: "m1", role: "agent", text: "First sentence. Second partial", streaming: false },
      ]),
    ).toEqual({ text: "First sentence. Second partial", streaming: false });
  });
});

describe("RunAnnouncer narrative channel", () => {
  it("throttles completed-sentence updates and flushes the remainder when streaming ends", () => {
    vi.useFakeTimers();
    try {
      const message = (text: string, streaming: boolean): NarrativeMessage[] => [
        { id: "m1", role: "agent", text, streaming },
      ];
      const { rerender } = render(
        <RunAnnouncer
          messages={message("First sentence. Part", true)}
          status="running"
          steps={[]}
        />,
      );
      const announcer = screen.getByTestId("narrative-announcer");
      expect(announcer).toHaveAttribute("aria-live", "polite");
      expect(announcer).toHaveTextContent("First sentence.");
      expect(announcer).not.toHaveTextContent("Part");

      act(() => {
        vi.advanceTimersByTime(100);
      });
      rerender(
        <RunAnnouncer
          messages={message("First sentence. Second sentence. Part", true)}
          status="running"
          steps={[]}
        />,
      );
      expect(announcer).not.toHaveTextContent("Second sentence.");

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(announcer).toHaveTextContent("Second sentence.");

      rerender(
        <RunAnnouncer
          messages={message("First sentence. Second sentence. Third sentence", true)}
          status="running"
          steps={[]}
        />,
      );
      expect(announcer).not.toHaveTextContent("Third sentence.");

      rerender(
        <RunAnnouncer
          messages={message("First sentence. Second sentence. Third sentence", false)}
          status="running"
          steps={[]}
        />,
      );
      expect(announcer).toHaveTextContent("Third sentence");
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears announced text when a run resets", () => {
    const first: NarrativeMessage[] = [
      { id: "m1", role: "agent", text: "Finished sentence.", streaming: false },
    ];
    const { rerender } = render(
      <RunAnnouncer messages={first} status="idle" steps={[]} />,
    );
    const announcer = screen.getByTestId("narrative-announcer");
    expect(announcer).toHaveTextContent("Finished sentence.");

    rerender(<RunAnnouncer messages={[]} status="idle" steps={[]} />);
    expect(announcer).toHaveTextContent("");
  });
});

describe("RunAnnouncer status channel", () => {
  it("announces concise step and run transitions without repeating the same message", () => {
    const { rerender } = render(<RunAnnouncer messages={[]} status="running" steps={[]} />);
    const status = screen.getByTestId("run-status-announcer");
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveAttribute("aria-live", "polite");

    const runningStep: ToolStep[] = [
      { stepId: "analyze_brief", tool: "analyze_brief", status: "running" },
    ];
    rerender(<RunAnnouncer messages={[]} status="running" steps={runningStep} />);
    expect(status).toHaveTextContent("Analyzing brief — running");

    const failedStep: ToolStep[] = [
      {
        stepId: "suggest_audience",
        tool: "suggest_audience",
        status: "error",
        error: {
          code: "TOOL_TIMEOUT",
          message: "Timed out.",
          retryable: true,
        },
      },
    ];
    rerender(<RunAnnouncer messages={[]} status="step_failed" steps={failedStep} />);
    expect(status).toHaveTextContent("Audience failed");

    const approvalSteps: ToolStep[] = [
      ...failedStep,
      {
        stepId: "launch_campaign",
        tool: "launch_campaign",
        status: "pending",
        summary: "Waiting for approval",
      },
    ];
    rerender(
      <RunAnnouncer messages={[]} status="awaiting_approval" steps={approvalSteps} />,
    );
    expect(status).toHaveTextContent("Approval required.");
  });
});
