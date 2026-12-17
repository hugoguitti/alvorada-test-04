// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createExpense,
  getLedger,
  reverseExpense,
  type Ledger,
} from "./api/ledger-api";
import { LedgerBoard } from "./ledger-board";

vi.mock("./api/ledger-api", () => ({
  createExpense: vi.fn(),
  getLedger: vi.fn(),
  reverseExpense: vi.fn(),
}));

const createExpenseMock = vi.mocked(createExpense);
const getLedgerMock = vi.mocked(getLedger);
const reverseExpenseMock = vi.mocked(reverseExpense);

const expense = {
  id: "E1",
  payerId: "A",
  amountInCents: 101,
  shares: [{ participantId: "B", amountInCents: 101 }],
  status: "active" as const,
};

const ledger: Ledger = {
  participants: [
    { id: "A", name: "Alex" },
    { id: "B", name: "Ben" },
  ],
  expenses: [expense],
  balances: [
    { participantId: "A", balanceInCents: 101 },
    { participantId: "B", balanceInCents: -101 },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("LedgerBoard", () => {
  it("recovers from an initial load failure when the user tries again", async () => {
    const user = userEvent.setup();
    getLedgerMock
      .mockRejectedValueOnce(new Error("Could not connect to the expense API."))
      .mockResolvedValueOnce(ledger);
    render(<LedgerBoard />);

    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent("Could not connect to the expense API.");
    expect(
      screen.queryByRole("region", { name: "Balances" }),
    ).not.toBeInTheDocument();

    await user.click(within(error).getByRole("button", { name: "Try again" }));

    const balances = await screen.findByRole("region", { name: "Balances" });
    expect(within(balances).getByText("+$1.01")).toBeVisible();
    expect(within(balances).getByText("−$1.01")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows API validation messages, preserves the draft, and refreshes the ledger after a successful retry", async () => {
    const user = userEvent.setup();
    const registeredExpense = { ...expense, id: "E2" };
    const registration = Promise.withResolvers<Response>();
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://expenses.test");
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          Response.json(
            { message: ["Check the expense ID.", "Check the beneficiary list."] },
            { status: 400 },
          ),
        )
        .mockReturnValueOnce(registration.promise),
    );
    const api = await vi.importActual<typeof import("./api/ledger-api")>(
      "./api/ledger-api",
    );
    createExpenseMock.mockImplementation(api.createExpense);
    getLedgerMock.mockResolvedValueOnce(ledger).mockResolvedValueOnce({
      ...ledger,
      expenses: [expense, registeredExpense],
      balances: [
        { participantId: "A", balanceInCents: 202 },
        { participantId: "B", balanceInCents: -202 },
      ],
    });
    render(<LedgerBoard />);

    const form = within(
      await screen.findByRole("region", { name: "New expense" }),
    );
    const id = form.getByRole("textbox", { name: "Expense ID" });
    const amount = form.getByRole("textbox", { name: "Amount ($)" });
    const payer = form.getByRole("combobox", { name: "Payer" });
    const beneficiary = form.getByRole("checkbox", { name: "Ben" });
    const record = form.getByRole("button", { name: "Record expense" });
    await user.type(id, "E2");
    await user.type(amount, "1.01");
    await user.selectOptions(payer, "Alex");
    await user.click(beneficiary);
    await user.click(record);

    const alert = await form.findByRole("alert");
    expect(
      within(alert)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Check the expense ID.", "Check the beneficiary list."]);
    expect(id).toHaveValue("E2");
    expect(amount).toHaveValue("1.01");
    expect(payer).toHaveValue("A");
    expect(beneficiary).toBeChecked();
    expect(record).toBeEnabled();
    expect(screen.getByRole("heading", { name: "E1" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "E2" })).not.toBeInTheDocument();
    expect(getLedgerMock).toHaveBeenCalledTimes(1);

    await user.click(record);
    expect(form.getByRole("button", { name: "Recording…" })).toBeDisabled();
    registration.resolve(Response.json(registeredExpense, { status: 201 }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Expense recorded.",
    );
    expect(screen.getByRole("heading", { name: "E2" })).toBeVisible();
    const balances = within(screen.getByRole("region", { name: "Balances" }));
    expect(balances.getByText("+$2.02")).toBeVisible();
    expect(balances.getByText("−$2.02")).toBeVisible();
    expect(form.queryByRole("alert")).not.toBeInTheDocument();
    expect(id).toHaveValue("");
    expect(record).toBeEnabled();
  });

  describe("Reversing expenses", () => {
    const reversedLedger: Ledger = {
      ...ledger,
      expenses: [{ ...expense, status: "reversed" }],
      balances: ledger.balances.map(({ participantId }) => ({
        participantId,
        balanceInCents: 0,
      })),
    };

    it("refreshes stale history when the API says the expense was already reversed", async () => {
      const user = userEvent.setup();
      getLedgerMock
        .mockResolvedValueOnce(ledger)
        .mockResolvedValueOnce(reversedLedger);
      reverseExpenseMock.mockResolvedValueOnce({ status: "already_reversed" });
      render(<LedgerBoard />);

      await user.click(
        await screen.findByRole("button", { name: "Reverse expense" }),
      );

      expect(await screen.findByRole("status")).toHaveTextContent(
        "This expense has already been reversed.",
      );
      expect(screen.getByText("Reversed", { exact: true })).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Reverse expense" }),
      ).not.toBeInTheDocument();
      const balances = screen.getByRole("region", { name: "Balances" });
      expect(within(balances).getAllByText("$0.00")).toHaveLength(2);
    });

    it("warns when a successful reversal leaves the displayed ledger out of date", async () => {
      const user = userEvent.setup();
      getLedgerMock
        .mockResolvedValueOnce(ledger)
        .mockRejectedValueOnce(
          new Error("Could not connect to the expense API."),
        )
        .mockResolvedValueOnce(reversedLedger);
      reverseExpenseMock.mockResolvedValueOnce({ status: "reversed" });
      render(<LedgerBoard />);

      await user.click(
        await screen.findByRole("button", { name: "Reverse expense" }),
      );

      expect(await screen.findByRole("status")).toHaveTextContent(
        "Expense reversed.",
      );
      const warning = screen.getByRole("alert");
      expect(warning).toHaveTextContent(
        "Could not refresh the ledger. The balances and history shown may be out of date.",
      );
      expect(screen.getByText("Active", { exact: true })).toBeVisible();
      const balances = screen.getByRole("region", { name: "Balances" });
      expect(within(balances).getByText("+$1.01")).toBeVisible();

      await user.click(
        within(warning).getByRole("button", { name: "Try again" }),
      );

      expect(
        await screen.findByText("Reversed", { exact: true }),
      ).toBeVisible();
      expect(within(balances).getAllByText("$0.00")).toHaveLength(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(reverseExpenseMock).toHaveBeenCalledExactlyOnceWith("E1");
      expect(getLedgerMock).toHaveBeenCalledTimes(3);
    });

    it("shows a reversal error and keeps the expense active", async () => {
      const user = userEvent.setup();
      getLedgerMock.mockResolvedValueOnce(ledger);
      reverseExpenseMock.mockRejectedValueOnce(new Error("Expense not found."));
      render(<LedgerBoard />);

      const reverse = await screen.findByRole("button", {
        name: "Reverse expense",
      });
      await user.click(reverse);

      expect(reverseExpenseMock).toHaveBeenCalledExactlyOnceWith("E1");
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Expense not found.",
      );
      expect(screen.getByText("Active", { exact: true })).toBeVisible();
      expect(reverse).toBeEnabled();
      const balances = screen.getByRole("region", { name: "Balances" });
      expect(within(balances).getByText("+$1.01")).toBeVisible();
      expect(within(balances).getByText("−$1.01")).toBeVisible();
    });
  });
});
