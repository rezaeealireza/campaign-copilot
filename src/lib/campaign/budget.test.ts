import { describe, expect, it } from "vitest";

import {
  budgetSharePercent,
  calculateBudgetTotals,
  formatBudgetShare,
  formatMoney,
  formatSharePercent,
  minorToAmountInput,
  parseAmountInputToMinor,
  sumMinor,
} from "./budget";

describe("parseAmountInputToMinor", () => {
  it("parses whole, grouped, and fractional decimal strings into minor units", () => {
    expect(parseAmountInputToMinor("0")).toBe(0);
    expect(parseAmountInputToMinor("12")).toBe(1200);
    expect(parseAmountInputToMinor("12.5")).toBe(1250);
    expect(parseAmountInputToMinor("12.50")).toBe(1250);
    expect(parseAmountInputToMinor("1,200.00")).toBe(120000);
    expect(parseAmountInputToMinor(" 1,234,567.89 ")).toBe(123456789);
  });

  it("avoids floating-point drift on values like 0.1 and 0.2", () => {
    const first = parseAmountInputToMinor("0.10");
    const second = parseAmountInputToMinor("0.20");
    expect(first).toBe(10);
    expect(second).toBe(20);
    expect(sumMinor([first ?? -1, second ?? -1])).toBe(30);
  });

  it.each([
    "",
    "   ",
    "-5",
    "+5",
    "5.",
    ".50",
    "12.345",
    "1,23",
    "12,34",
    "1 200",
    "12abc",
    "1e3",
    "€12",
    "12.",
    "0x10",
  ])("rejects invalid input %j", (raw) => {
    expect(parseAmountInputToMinor(raw)).toBeNull();
  });

  it("rejects values beyond safe integer minor units", () => {
    expect(parseAmountInputToMinor("90071992547409.92")).toBeNull();
  });
});

describe("minor formatting helpers", () => {
  it("formats editable decimal input from integer minor units", () => {
    expect(minorToAmountInput(0)).toBe("0.00");
    expect(minorToAmountInput(1250)).toBe("12.50");
    expect(minorToAmountInput(500000)).toBe("5000.00");
  });

  it("formats money with Intl.NumberFormat for each supported currency", () => {
    expect(formatMoney(500000, "EUR")).toContain("5,000.00");
    expect(formatMoney(500000, "EUR")).toContain("€");
    expect(formatMoney(300000, "GBP")).toContain("£");
    expect(formatMoney(120000, "USD")).toContain("$");
  });

  it("formats derived shares to one decimal percent", () => {
    expect(formatSharePercent(45)).toBe("45.0%");
    expect(formatSharePercent(12.34)).toBe("12.3%");
    expect(budgetSharePercent(190000, 500000)).toBe(38);
    expect(formatBudgetShare(125000, 500000)).toBe("25.0%");
    expect(formatBudgetShare(100, 0)).toBe("0.0%");
  });
});

describe("calculateBudgetTotals", () => {
  it("reports balanced, remaining, and over states in minor units", () => {
    expect(calculateBudgetTotals([{ amountMinor: 190000 }, { amountMinor: 60000 }], 250000)).toEqual({
      allocatedMinor: 250000,
      remainingMinor: 0,
      overByMinor: 0,
      isBalanced: true,
    });
    expect(calculateBudgetTotals([{ amountMinor: 100 }], 250)).toEqual({
      allocatedMinor: 100,
      remainingMinor: 150,
      overByMinor: 0,
      isBalanced: false,
    });
    expect(calculateBudgetTotals([{ amountMinor: 300 }], 250)).toEqual({
      allocatedMinor: 300,
      remainingMinor: 0,
      overByMinor: 50,
      isBalanced: false,
    });
  });
});
