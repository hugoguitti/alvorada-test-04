// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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

function renderForm(onRegister: (expense: ExpenseInput) => Promise<void>) {
  render(
    <ExpenseForm
      participants={participants}
      disabled={false}
      registering={false}
      onRegister={onRegister}
    />,
  );
}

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

  async function fillAndSubmit(
    user: ReturnType<typeof userEvent.setup>,
    values: { id?: string; amount?: string; beneficiary?: boolean },
  ) {
    await user.type(
      screen.getByRole("textbox", { name: "Expense ID" }),
      values.id ?? "E1",
    );
    await user.type(
      screen.getByRole("textbox", { name: "Amount ($)" }),
      values.amount ?? "1.01",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Payer" }),
      "Alex",
    );
    if (values.beneficiary ?? true) {
      await user.click(screen.getByRole("checkbox", { name: "Ben" }));
    }
    await user.click(screen.getByRole("button", { name: "Record expense" }));
  }

  it.each(["0", "abc", "1.001"])(
    "blocks the amount %j before calling the API and explains why",
    async (amount) => {
      const user = userEvent.setup();
      const onRegister = vi.fn<(expense: ExpenseInput) => Promise<void>>();
      renderForm(onRegister);

      await fillAndSubmit(user, { amount });

      expect(onRegister).not.toHaveBeenCalled();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Enter a positive amount with up to two decimal places.",
      );
    },
  );

  it("blocks a submission without beneficiaries before calling the API", async () => {
    const user = userEvent.setup();
    const onRegister = vi.fn<(expense: ExpenseInput) => Promise<void>>();
    renderForm(onRegister);

    await fillAndSubmit(user, { beneficiary: false });

    expect(onRegister).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Select at least one beneficiary.",
    );
  });

  it("shows a single API error as plain text in one alert", async () => {
    const user = userEvent.setup();
    const onRegister = vi
      .fn<(expense: ExpenseInput) => Promise<void>>()
      .mockRejectedValue(new Error("An expense with this ID already exists."));
    renderForm(onRegister);

    await fillAndSubmit(user, {});

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("An expense with this ID already exists.");
    expect(within(alert).queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("lists several API errors, one item per line, in a single alert", async () => {
    const user = userEvent.setup();
    const onRegister = vi
      .fn<(expense: ExpenseInput) => Promise<void>>()
      .mockRejectedValue(new Error("Unknown payer.\nUnknown beneficiary."));
    renderForm(onRegister);

    await fillAndSubmit(user, {});

    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(
      within(alerts[0])
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Unknown payer.", "Unknown beneficiary."]);
  });

  it("clears the previous API errors when the form is submitted again", async () => {
    const user = userEvent.setup();
    const onRegister = vi
      .fn<(expense: ExpenseInput) => Promise<void>>()
      .mockRejectedValueOnce(new Error("Unknown payer.\nUnknown beneficiary."))
      .mockResolvedValueOnce(undefined);
    renderForm(onRegister);

    await fillAndSubmit(user, {});
    expect(await screen.findByRole("alert")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Record expense" }));

    await waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
    );
  });

  it("starts with the expense ID field free of errors", () => {
    renderForm(vi.fn());

    expect(screen.getByRole("textbox", { name: "Expense ID" })).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  });

  it("asks for a payer when the form is submitted without one", async () => {
    const user = userEvent.setup();
    const onRegister = vi.fn<(expense: ExpenseInput) => Promise<void>>();
    renderForm(onRegister);
    await user.type(screen.getByRole("textbox", { name: "Expense ID" }), "E1");
    await user.type(
      screen.getByRole("textbox", { name: "Amount ($)" }),
      "1.01",
    );
    await user.click(screen.getByRole("checkbox", { name: "Ben" }));

    fireEvent.submit(
      screen.getByRole("button", { name: "Record expense" }).closest("form")!,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Select a payer.",
    );
    expect(onRegister).not.toHaveBeenCalled();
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
