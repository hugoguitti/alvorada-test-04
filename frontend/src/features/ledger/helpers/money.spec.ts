import { describe, expect, it } from "vitest";
import { formatCentsToDollars, parseMoneyToCents } from "./money";

describe("Entering expense amounts", () => {
  it.each([
    ["42", 4200],
    ["1.2", 120],
    ["1,01", 101],
    [" 0.01 ", 1],
    ["90071992547409.91", Number.MAX_SAFE_INTEGER],
  ])("converts %j to %i cents", (input, cents) => {
    expect(parseMoneyToCents(input)).toBe(cents);
  });

  it.each(["", "0", "-1", "1.001", "1e2", "$5.00", "90071992547409.92"])(
    "rejects %j as an expense amount",
    (input) => {
      expect(parseMoneyToCents(input)).toBeNull();
    },
  );
});

describe("Displaying expense amounts and balances", () => {
  it("does not show a positive sign by default", () => {
    expect(formatCentsToDollars(101)).toBe("$1.01");
  });

  it.each([
    { cents: 0, showSign: true, expected: "$0.00" },
    { cents: 1, showSign: false, expected: "$0.01" },
    { cents: 101, showSign: true, expected: "+$1.01" },
    { cents: -101, showSign: false, expected: "−$1.01" },
    { cents: 123456, showSign: false, expected: "$1,234.56" },
    {
      cents: Number.MAX_SAFE_INTEGER,
      showSign: false,
      expected: "$90,071,992,547,409.91",
    },
  ])("formats $cents cents as $expected", ({ cents, showSign, expected }) => {
    expect(formatCentsToDollars(cents, showSign)).toBe(expected);
  });
});
