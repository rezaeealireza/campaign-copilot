import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { GoalComposer } from "./goal-composer";

function ControlledComposer({
  initialValue = "",
  onSubmit,
}: {
  initialValue?: string;
  onSubmit: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  return <GoalComposer value={value} onChange={setValue} onSubmit={onSubmit} />;
}

describe("GoalComposer", () => {
  it("renders a labelled composer with a live count and accessible hint", () => {
    render(<ControlledComposer onSubmit={vi.fn()} />);

    const textarea = screen.getByLabelText("Campaign goal");
    expect(textarea).toHaveAttribute("maxLength", "500");
    expect(textarea).toHaveAccessibleDescription(/include what you are promoting/i);
    expect(screen.getByText("0/500")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /build my campaign/i })).toBeEnabled();
  });

  it("rejects empty and whitespace-only submissions in place", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ControlledComposer onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText("Campaign goal");
    await user.click(screen.getByRole("button", { name: /build my campaign/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a goal before building your campaign.",
    );
    expect(textarea).toHaveFocus();
    expect(textarea).toHaveAttribute("aria-invalid", "true");

    await user.type(textarea, "   ");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /build my campaign/i }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("updates the count and submits a valid goal via click or Ctrl+Enter", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ControlledComposer onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText("Campaign goal");
    await user.type(textarea, "Promote a bookshop");
    expect(screen.getByText("18/500")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /build my campaign/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await user.click(textarea);
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("blocks values over 500 characters", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ControlledComposer initialValue={"a".repeat(501)} onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText("Campaign goal");
    expect(screen.getByText("501/500")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /build my campaign/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Keep the goal to 500 characters or fewer.",
    );
    expect(textarea).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("describes the active agent mode honestly", () => {
    const { rerender } = render(
      <GoalComposer value="" onChange={() => {}} onSubmit={() => {}} />,
    );
    expect(
      screen.getByText("Demo mode: scripted responses, simulated launches."),
    ).toBeInTheDocument();

    rerender(<GoalComposer value="" onChange={() => {}} onSubmit={() => {}} mode="live" />);
    expect(
      screen.getByText("Live model: direct browser request, simulated launches."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Demo mode: scripted/i)).not.toBeInTheDocument();
  });
});
