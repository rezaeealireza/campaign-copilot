import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { EXAMPLE_PROMPTS } from "@/lib/agent";

import { ExamplePrompts } from "./example-prompts";

describe("ExamplePrompts", () => {
  it("renders exactly three canonical prompts and tags the error-and-retry demo", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<ExamplePrompts onSelect={onSelect} />);

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveTextContent("New product launch");
    expect(buttons[0]).toHaveTextContent(
      "Promote a new running shoe in Germany with a budget of €5,000 over two weeks.",
    );
    expect(buttons[1]).toHaveTextContent("Subscription growth");
    expect(buttons[2]).toHaveTextContent("Demo: error + retry");
    expect(buttons[2]).toHaveTextContent("Error + retry demo");
    expect(buttons[2]).toHaveTextContent(
      "Fill weekend pottery workshops in Lisbon with a budget of €1,200 over the next 10 days.",
    );

    await user.click(buttons[2]!);
    expect(onSelect).toHaveBeenCalledWith(
      EXAMPLE_PROMPTS[2].prompt,
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("labels prompts as optional live examples without Demo or error claims", () => {
    render(<ExamplePrompts onSelect={vi.fn()} mode="live" />);

    expect(screen.getByText("Optional prompts for your live model")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveTextContent("New product launch");
    expect(buttons[2]).toHaveTextContent("Weekend workshops");
    expect(buttons[2]).not.toHaveTextContent(/demo|error/i);
    expect(screen.getAllByText("Example prompt")).toHaveLength(3);
    expect(screen.queryByText("Error + retry demo")).not.toBeInTheDocument();
  });
});
