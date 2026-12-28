import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { createAgentError, getCanonicalDraft } from "@/lib/agent";
import { runReducer } from "@/lib/state/run-machine";
import {
  applyEvents,
  startRun,
  stepFailedState,
} from "@/test/state-factories";

import { RunStatusPanel } from "./run-status-panel";

describe("RunStatusPanel", () => {
  it("renders nothing while no recovery panel is needed", () => {
    const { container } = render(
      <RunStatusPanel state={startRun()} onRetry={vi.fn()} onStartOver={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a prominent retry action for a retryable failed step", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onStartOver = vi.fn();
    const state = stepFailedState(getCanonicalDraft("pottery-workshop-error"));
    render(
      <RunStatusPanel state={state} onRetry={onRetry} onStartOver={onStartOver} />,
    );

    expect(
      screen.getByRole("heading", { name: /suggesting audience could not finish/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Attempt 1 · retryable/)).toBeInTheDocument();
    expect(screen.getAllByText(/audience insights service timed out/i).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /retry step/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(onStartOver).toHaveBeenCalledTimes(1);
  });

  it("offers only Start over on a non-retryable step failure", () => {
    const base = stepFailedState(getCanonicalDraft("pottery-workshop-error"));
    const error = {
      code: "MODEL_OUTPUT_INVALID" as const,
      message: "The audience plan could not be validated.",
      retryable: false,
    };
    const state = {
      ...base,
      error,
      failedStep: {
        stepId: "suggest_audience",
        tool: "suggest_audience" as const,
        attempt: 1,
        error,
      },
    };
    render(
      <RunStatusPanel state={state} onRetry={vi.fn()} onStartOver={vi.fn()} />,
    );

    expect(screen.getByText("The audience plan could not be validated.")).toBeInTheDocument();
    expect(screen.getByText(/Attempt 1 · start over required/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start over" })).toBeInTheDocument();
  });

  it("shows a safe fatal error with Start over", () => {
    const state = applyEvents(startRun(), 1, [
      {
        type: "run_failed",
        error: createAgentError("UNKNOWN", {
          message: "The agent stream was interrupted. Start over to try again.",
          retryable: false,
        }),
        failedStep: null,
      },
    ]);
    render(
      <RunStatusPanel state={state} onRetry={vi.fn()} onStartOver={vi.fn()} />,
    );

    expect(
      screen.getByRole("heading", { name: /the run could not finish/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The agent stream was interrupted. Start over to try again."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start over" })).toBeInTheDocument();
  });

  it("shows the read-only stopped outcome with Start over only", async () => {
    const user = userEvent.setup();
    const onStartOver = vi.fn();
    const state = runReducer(startRun(), { type: "STOP_GENERATION" });
    render(
      <RunStatusPanel state={state} onRetry={vi.fn()} onStartOver={onStartOver} />,
    );

    expect(screen.getByRole("heading", { name: /generation stopped/i })).toBeInTheDocument();
    expect(screen.getByText(/read-only preview/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry step/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve campaign/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(onStartOver).toHaveBeenCalledTimes(1);
  });
});
