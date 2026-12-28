import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ToolStep } from "@/lib/state/run-machine";

import { ToolCard } from "./tool-card";

function renderStep(step: ToolStep, onRetry?: () => void) {
  return render(
    <ol>
      <ToolCard step={step} onRetry={onRetry} />
    </ol>,
  );
}

describe("ToolCard", () => {
  it.each([
    ["pending", "Pending"],
    ["running", "Running"],
    ["done", "Done"],
    ["error", "Failed"],
    ["cancelled", "Cancelled"],
  ] as const)("renders %s with an icon and text status", (status, label) => {
    renderStep({
      stepId: "analyze_brief",
      tool: "analyze_brief",
      status,
      summary: status === "done" ? "Brief analyzed." : undefined,
      error:
        status === "error"
          ? { code: "TOOL_FAILED", message: "Could not read the brief.", retryable: false }
          : undefined,
    });

    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent(label);
    expect(screen.getByRole("heading", { name: "Analyzing brief" })).toBeInTheDocument();
    expect(item.querySelector("svg")).not.toBeNull();
    if (status === "running") {
      expect(item).toHaveAttribute("aria-busy", "true");
    } else {
      expect(item).toHaveAttribute("aria-busy", "false");
    }
  });

  it("shows the locked launch card waiting for approval", () => {
    renderStep({
      stepId: "launch_campaign",
      tool: "launch_campaign",
      status: "pending",
      summary: "Waiting for approval",
    });
    expect(screen.getByText("Waiting for approval")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
  });

  it("offers retry on a retryable error and hides it when not retryable", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = renderStep(
      {
        stepId: "suggest_audience",
        tool: "suggest_audience",
        status: "error",
        attempt: 1,
        error: {
          code: "TOOL_TIMEOUT",
          message: "The audience insights service timed out.",
          retryable: true,
        },
      },
      onRetry,
    );

    expect(screen.getByText("The audience insights service timed out.")).toBeInTheDocument();
    expect(screen.getByText("Attempt 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry step" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <ol>
        <ToolCard
          step={{
            stepId: "suggest_audience",
            tool: "suggest_audience",
            status: "error",
            error: {
              code: "MODEL_OUTPUT_INVALID",
              message: "Invalid audience.",
              retryable: false,
            },
          }}
          onRetry={onRetry}
        />
      </ol>,
    );
    expect(screen.queryByRole("button", { name: "Retry step" })).not.toBeInTheDocument();
  });

  it("labels cancelled steps clearly, including a rejected launch", () => {
    const { rerender } = renderStep({
      stepId: "plan_budget",
      tool: "plan_budget",
      status: "cancelled",
      summary: "Working…",
    });
    expect(screen.getByText("Stopped before completion.")).toBeInTheDocument();

    rerender(
      <ol>
        <ToolCard
          step={{
            stepId: "launch_campaign",
            tool: "launch_campaign",
            status: "cancelled",
            summary: "Not launched",
          }}
        />
      </ol>,
    );
    expect(screen.getByText("Not launched")).toBeInTheDocument();
  });
});
