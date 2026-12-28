import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { getCanonicalDraft } from "@/lib/agent";

import { BudgetTable } from "./budget-table";

describe("BudgetTable", () => {
  it("renders a semantic review table with formatted currency, derived shares, and totals", () => {
    const budget = getCanonicalDraft("shoe-launch").budget;
    render(
      <BudgetTable
        budget={budget}
        editing={false}
        issues={[]}
        onUpdateLine={vi.fn()}
      />,
    );

    const table = screen.getByRole("table");
    expect(table.tagName).toBe("TABLE");
    expect(screen.getByRole("columnheader", { name: "Channel" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Allocation" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Share" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Paid social/ })).toHaveTextContent("€1,900.00");
    expect(screen.getByRole("row", { name: /Paid social/ })).toHaveTextContent("38.0%");
    expect(screen.getAllByText("€5,000.00")).toHaveLength(2);
    expect(screen.getByText("Balanced")).toBeInTheDocument();
    expect(screen.getByText("€0.00")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows a pending placeholder when no budget exists", () => {
    render(
      <BudgetTable
        budget={undefined}
        editing={false}
        issues={[]}
        onUpdateLine={vi.fn()}
      />,
    );
    expect(screen.getByText(/waiting for budget planning/i)).toBeInTheDocument();
  });

  it("parses amount strings into minor units and updates live totals while editing", async () => {
    const user = userEvent.setup();
    const budget = getCanonicalDraft("shoe-launch").budget;
    const onUpdateLine = vi.fn();
    render(
      <BudgetTable
        budget={budget}
        editing
        issues={[]}
        onUpdateLine={onUpdateLine}
      />,
    );

    const firstLine = budget.lines[0]!;
    const secondLine = budget.lines[1]!;
    const firstAmount = screen.getByLabelText("Amount for budget line 1");
    await user.clear(firstAmount);
    expect(onUpdateLine).toHaveBeenLastCalledWith(firstLine.id, { amountMinor: -1 });
    expect(firstAmount).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Enter an amount.")).toBeInTheDocument();
    expect(screen.getByText("Fix invalid amounts before saving.")).toBeInTheDocument();

    await user.type(firstAmount, "1200.5");
    expect(onUpdateLine).toHaveBeenLastCalledWith(firstLine.id, {
      amountMinor: 120050,
    });
    expect(firstAmount).not.toHaveAttribute("aria-invalid");

    const secondAmount = screen.getByLabelText("Amount for budget line 2");
    await user.clear(secondAmount);
    await user.type(secondAmount, "abc");
    expect(secondAmount).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Enter an amount like 1200.00.")).toBeInTheDocument();
    expect(onUpdateLine).toHaveBeenLastCalledWith(secondLine.id, { amountMinor: -1 });
  });

  it("reports over-budget and unallocated states explicitly", async () => {
    const user = userEvent.setup();
    const budget = getCanonicalDraft("shoe-launch").budget;
    render(
      <BudgetTable
        budget={budget}
        editing
        issues={[]}
        onUpdateLine={vi.fn()}
      />,
    );

    const firstAmount = screen.getByLabelText("Amount for budget line 1");
    await user.clear(firstAmount);
    await user.type(firstAmount, "2000.00");
    expect(screen.getByText("Over budget")).toBeInTheDocument();
    expect(screen.getByText("€5,100.00")).toBeInTheDocument();
    expect(screen.getByText("€100.00")).toBeInTheDocument();
    expect(
      screen.getByText(/Allocated lines must equal the total budget exactly/),
    ).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Paid social/ })).toHaveTextContent("40.0%");

    await user.clear(firstAmount);
    await user.type(firstAmount, "1000.00");
    expect(screen.getByText("Unallocated")).toBeInTheDocument();
    expect(screen.getByText("€4,100.00")).toBeInTheDocument();
    expect(screen.getByText("€900.00")).toBeInTheDocument();
  });

  it("validates channel length and resets raw input values on resetKey change", async () => {
    const user = userEvent.setup();
    const draft = getCanonicalDraft("shoe-launch");
    const shortChannelDraft = {
      ...draft.budget,
      lines: draft.budget.lines.map((line, index) =>
        index === 0 ? { ...line, channel: "X" } : line,
      ),
    };
    const { rerender } = render(
      <BudgetTable
        budget={shortChannelDraft}
        editing
        issues={[{ path: "budget.lines.0.channel", message: "Too short" }]}
        onUpdateLine={vi.fn()}
        resetKey={0}
      />,
    );

    const channel = screen.getByLabelText("Channel for budget line 1");
    expect(channel).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Enter a channel name of 2–60 characters.")).toBeInTheDocument();

    const amount = screen.getByLabelText("Amount for budget line 1");
    await user.clear(amount);
    await user.type(amount, "42");
    expect(amount).toHaveValue("42");

    rerender(
      <BudgetTable
        budget={getCanonicalDraft("shoe-launch").budget}
        editing
        issues={[]}
        onUpdateLine={vi.fn()}
        resetKey={1}
      />,
    );
    expect(screen.getByLabelText("Amount for budget line 1")).toHaveValue("1900.00");
  });
});
