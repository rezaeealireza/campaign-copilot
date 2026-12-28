import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { Button } from "@/components/ui/button";

import { ModeDialog } from "./mode-dialog";

function ModeDialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open agent settings</Button>
      <ModeDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

describe("ModeDialog", () => {
  it("renders nothing while closed", () => {
    render(<ModeDialog open={false} onClose={() => {}} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens with focus on the close button, traps Tab, and restores focus on Escape", async () => {
    const user = userEvent.setup();
    render(<ModeDialogHarness />);

    const trigger = screen.getByRole("button", { name: "Open agent settings" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Agent mode" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(/Demo mode uses scripted responses/i);
    expect(screen.getAllByText("Demo mode").length).toBeGreaterThan(0);

    const closeIconButton = screen.getByRole("button", { name: "Close agent mode dialog" });
    const footerCloseButton = screen.getByRole("button", { name: "Close" });
    expect(closeIconButton).toHaveFocus();

    await user.tab();
    expect(footerCloseButton).toHaveFocus();
    await user.tab();
    expect(closeIconButton).toHaveFocus();
    await user.tab({ shift: true });
    expect(footerCloseButton).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes from the footer button and restores focus", async () => {
    const user = userEvent.setup();
    render(<ModeDialogHarness />);

    const trigger = screen.getByRole("button", { name: "Open agent settings" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
