// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExpenseInput } from "../api/ledger-api";
import { ExpenseForm } from "./expense-form";

const participants = [
  { id: "A", name: "Alex" },
  { id: "B", name: "Ben" },
  { id: "C", name: "Chris" },
];

afterEach(cleanup);

describe("Recording and correcting expenses in the form", () => {
  it("submits the selected participants and integer cents, then clears the form", async () => {
    const user = userEvent.setup();
    const onRegister = vi.fn<(expense: ExpenseInput) => Promise<void>>();
    onRegister.mockResolvedValue(undefined);
    render(
      <ExpenseForm
        participants={participants}
        disabled={false}
        registering={false}
        onRegister={onRegister}
      />,
    );
    const id = screen.getByRole("textbox", { name: "Expense ID" });
    const amount = screen.getByRole("textbox", { name: "Amount ($)" });
    const payer = screen.getByRole("combobox", { name: "Payer" });
    const ben = screen.getByRole("checkbox", { name: "Ben" });
    const chris = screen.getByRole("checkbox", { name: "Chris" });

    // The length limit applies after trimming, just as it does at the API.
    const validId = "1-trip_012";
    await user.type(id, `  ${validId}  `);
    await user.type(amount, "1,01");
    await user.selectOptions(payer, "Alex");
    await user.click(ben);
    await user.click(chris);
    await user.click(chris);
    await user.click(screen.getByRole("button", { name: "Record expense" }));

    expect(onRegister).toHaveBeenCalledExactlyOnceWith({
      id: validId,
      payerId: "A",
      amountInCents: 101,
      beneficiaryIds: ["B"],
    });
    await waitFor(() => expect(id).toHaveValue(""));
    expect(amount).toHaveValue("");
    expect(payer).toHaveValue("");
    expect(ben).not.toBeChecked();
  });

  // Invalid IDs should be explained at the field before the API callback runs.
  it.each([
    { reason: "an accented letter", value: "café" },
    { reason: "punctuation outside the allowed set", value: "coffee/1" },
    { reason: "a leading underscore", value: "_E1" },
    { reason: "more than 10 characters", value: "A".repeat(11) },
  ])("shows an ID error for $reason", async ({ value }) => {
    const user = userEvent.setup();
    const onRegister = vi.fn<(expense: ExpenseInput) => Promise<void>>();
    render(
      <ExpenseForm
        participants={participants}
        disabled={false}
        registering={false}
        onRegister={onRegister}
      />,
    );
    const id = screen.getByRole("textbox", { name: "Expense ID" });

    await user.type(id, value);
    await user.type(
      screen.getByRole("textbox", { name: "Amount ($)" }),
      "1.01",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Payer" }),
      "Alex",
    );
    await user.click(screen.getByRole("checkbox", { name: "Ben" }));
    await user.click(screen.getByRole("button", { name: "Record expense" }));

    expect(onRegister).not.toHaveBeenCalled();
    expect(id).toBeInvalid();
    expect(id).toHaveAccessibleDescription(
      /^Invalid ID\. Use 1 to 10 characters.*Start with a letter or digit\./,
    );

    await user.clear(id);
    await user.type(id, "TRIP-01_2");
    expect(id).toBeValid();
    expect(id).toHaveAccessibleDescription(/^Use 1 to 10 characters/);
  });

  it("shows the recording state and disables the controls", () => {
    render(
      <ExpenseForm
        participants={participants}
        disabled
        registering
        onRegister={vi.fn()}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Expense ID" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Amount ($)" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Payer" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Ben" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Recording…" })).toBeDisabled();
  });
});
