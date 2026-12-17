import { expect, test, type Locator, type Page } from "@playwright/test";

const participantNames = ["Alex", "Ben", "Chris"] as const;
type ParticipantName = (typeof participantNames)[number];

function isApiPath(pathname: string, path: string) {
  return pathname === path || pathname === `/api${path}`;
}

function expenseForm(page: Page) {
  return page.getByRole("region", { name: "New expense" });
}

function expenseCard(page: Page, id: string) {
  return page.getByRole("article").filter({
    has: page.getByRole("heading", { name: id, exact: true }),
  });
}

async function fillExpense(
  page: Page,
  id: string,
  amount: string,
  payer: ParticipantName,
  beneficiaries: readonly ParticipantName[],
) {
  const form = expenseForm(page);
  await form.getByRole("textbox", { name: "Expense ID" }).fill(id);
  await form.getByRole("textbox", { name: "Amount ($)" }).fill(amount);
  await form
    .getByRole("combobox", { name: "Payer" })
    .selectOption({ label: payer });
  for (const name of beneficiaries) {
    await form.getByRole("checkbox", { name }).check();
  }
}

async function expectBalances(page: Page, amounts: [string, string, string]) {
  const balances = page.getByRole("region", { name: "Balances" });
  await expect(balances.getByText(/^(Alex|Ben|Chris)$/)).toHaveText([
    ...participantNames,
  ]);
  await expect(balances.getByText(/^[+−]?\$\d+\.\d{2}$/)).toHaveText(amounts);
}

async function expectShares(
  expense: Locator,
  shares: [ParticipantName, string][],
) {
  const items = expense
    .getByRole("list", { name: "Expense shares" })
    .getByRole("listitem");

  await expect(items).toHaveCount(shares.length);
  for (const [index, [name, amount]] of shares.entries()) {
    await expect(
      items.nth(index).getByText(name, { exact: true }),
    ).toBeVisible();
    await expect(
      items.nth(index).getByText(amount, { exact: true }),
    ).toBeVisible();
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("records exact and uneven splits, reverses one expense, and rejects reuse of its ID", async ({
  page,
}) => {
  const record = page.getByRole("button", { name: "Record expense" });
  const exact = expenseCard(page, "E2E-exact");
  const uneven = expenseCard(page, "E2E-uneven");
  const exactShares: [ParticipantName, string][] = [
    ["Alex", "$0.40"],
    ["Ben", "$0.40"],
    ["Chris", "$0.40"],
  ];

  await test.step("start with an empty ledger", async () => {
    await expect(
      page.getByRole("heading", { name: "Expense ledger" }),
    ).toBeVisible();
    await expect(page.getByText("No expenses recorded.")).toBeVisible();
    await expectBalances(page, ["$0.00", "$0.00", "$0.00"]);
  });

  await test.step("split $1.20 exactly among three beneficiaries", async () => {
    await fillExpense(page, "E2E-exact", "1.20", "Alex", participantNames);
    await record.click();

    await expect(page.getByRole("status")).toHaveText("Expense recorded.");
    await expect(
      exact.getByText("$1.20 · Paid by Alex", { exact: true }),
    ).toBeVisible();
    await expect(exact.getByText("Active", { exact: true })).toBeVisible();
    await expectShares(exact, exactShares);
    await expectBalances(page, ["+$0.80", "−$0.40", "−$0.40"]);
  });

  await test.step("allocate the leftover cent to Alex even though Chris was selected first", async () => {
    await fillExpense(page, "E2E-uneven", "1.01", "Ben", ["Chris", "Alex"]);
    await record.click();

    await expect(
      uneven.getByText("$1.01 · Paid by Ben", { exact: true }),
    ).toBeVisible();
    await expectShares(uneven, [
      ["Alex", "$0.51"],
      ["Chris", "$0.50"],
    ]);
    await expectBalances(page, ["+$0.29", "+$0.61", "−$0.90"]);
  });

  await test.step("reverse only the first expense and retain its original shares", async () => {
    await exact.getByRole("button", { name: "Reverse expense" }).click();

    await expect(page.getByRole("status")).toHaveText("Expense reversed.");
    await expect(exact.getByText("Reversed", { exact: true })).toBeVisible();
    await expect(
      exact.getByRole("button", { name: "Reverse expense" }),
    ).toHaveCount(0);
    await expectShares(exact, exactShares);
    await expect(uneven.getByText("Active", { exact: true })).toBeVisible();
    await expectBalances(page, ["−$0.51", "+$1.01", "−$0.50"]);
  });

  await test.step("show the API conflict and keep the ledger intact", async () => {
    await fillExpense(page, "E2E-exact", "3.00", "Chris", ["Ben"]);
    const [response] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          isApiPath(new URL(response.url()).pathname, "/expenses"),
      ),
      record.click(),
    ]);

    expect(response.status()).toBe(409);
    await expect(expenseForm(page).getByRole("alert")).toHaveText(
      "An expense with this ID already exists.",
    );

    await page.reload();
    await expect(page.getByRole("article")).toHaveCount(2);
    await expect(
      exact.getByText("$1.20 · Paid by Alex", { exact: true }),
    ).toBeVisible();
    await expect(exact.getByText("Reversed", { exact: true })).toBeVisible();
    await expectBalances(page, ["−$0.51", "+$1.01", "−$0.50"]);
  });
});

test.describe("Rejecting invalid expense registrations", () => {
  const invalidExpenses: {
    reason: string;
    amount: string;
    beneficiaries: ParticipantName[];
    message: string;
  }[] = [
    {
      reason: "a zero amount",
      amount: "0",
      beneficiaries: ["Ben"],
      message: "Enter a positive amount with up to two decimal places.",
    },
    {
      reason: "no beneficiaries",
      amount: "1.00",
      beneficiaries: [],
      message: "Select at least one beneficiary.",
    },
  ];

  for (const { reason, amount, beneficiaries, message } of invalidExpenses) {
    test(`rejects ${reason} in the form`, async ({ page }) => {
      const submissions: string[] = [];
      page.on("request", (request) => {
        if (
          request.method() === "POST" &&
          isApiPath(new URL(request.url()).pathname, "/expenses")
        ) {
          submissions.push(request.url());
        }
      });

      await fillExpense(page, "E2E-bad", amount, "Alex", beneficiaries);
      await page.getByRole("button", { name: "Record expense" }).click();

      await expect(expenseForm(page).getByRole("alert")).toHaveText(message);
      expect(submissions).toEqual([]);
      await expect(expenseCard(page, "E2E-bad")).toHaveCount(0);
    });
  }
});

test("lists several API validation errors in one alert, one item per message", async ({
  page,
}) => {
  const invalidBody = {
    id: "bad id!",
    payerId: "Z",
    amountInCents: 0,
    beneficiaryIds: ["B", "B", "Y"],
  };
  let apiMessages: string[] = [];
  await page.route(
    (url) => isApiPath(url.pathname, "/expenses"),
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch({
        headers: {
          ...route.request().headers(),
          "content-type": "application/json",
        },
        postData: JSON.stringify(invalidBody),
      });
      expect(response.status()).toBe(400);
      apiMessages = ((await response.json()) as { message: string[] }).message;
      await route.fulfill({ response });
    },
  );

  await fillExpense(page, "E2E-multi", "1.00", "Alex", ["Ben"]);
  await page.getByRole("button", { name: "Record expense" }).click();

  const alert = expenseForm(page).getByRole("alert");
  await expect(alert).toHaveCount(1);
  await expect(alert.getByRole("listitem")).toHaveCount(5);
  await expect(alert.getByRole("listitem")).toHaveText(apiMessages);
  await expect(expenseCard(page, "E2E-multi")).toHaveCount(0);
});

test("rejects sub-cent precision and sends $0.99 as 99 integer cents", async ({
  page,
}) => {
  const id = `C-${crypto.randomUUID().slice(0, 8)}`;
  const form = expenseForm(page);
  const record = form.getByRole("button", { name: "Record expense" });
  const sentAmounts: unknown[] = [];

  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      isApiPath(new URL(request.url()).pathname, "/expenses")
    ) {
      sentAmounts.push(request.postDataJSON().amountInCents);
    }
  });

  await fillExpense(page, id, "0.99999999999999999", "Alex", ["Ben"]);
  await record.click();

  await expect(form.getByRole("alert")).toHaveText(
    "Enter a positive amount with up to two decimal places.",
  );
  expect(sentAmounts).toEqual([]);
  await expect(expenseCard(page, id)).toHaveCount(0);

  await form.getByRole("textbox", { name: "Amount ($)" }).fill("0.99");
  await record.click();

  await expect(
    expenseCard(page, id).getByText("$0.99 · Paid by Alex", { exact: true }),
  ).toBeVisible();
  expect(sentAmounts).toEqual([99]);
});

test("records and reverses a large expense while keeping balances readable", async ({
  page,
}) => {
  const id = `L-${crypto.randomUUID().slice(0, 8)}`;
  const amountInCents = 8_000_000_000_000_001;
  const balances = page.getByRole("region", { name: "Balances" });
  const amounts = balances.getByText(/^[+−]?\$[\d,]+\.\d{2}$/);

  await page.setViewportSize({ width: 768, height: 900 });
  await expect(amounts).toHaveCount(participantNames.length);
  const initialBalances = await amounts.allTextContents();

  await fillExpense(page, id, "80000000000000.01", "Alex", ["Ben"]);
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        isApiPath(new URL(response.url()).pathname, "/expenses"),
    ),
    expenseForm(page).getByRole("button", { name: "Record expense" }).click(),
  ]);

  expect(created.request().postDataJSON().amountInCents).toBe(amountInCents);
  expect(created.status()).toBe(201);
  expect(await created.json()).toMatchObject({
    id,
    amountInCents,
    shares: [{ participantId: "B", amountInCents }],
  });
  const expense = expenseCard(page, id);
  await expectShares(expense, [["Ben", "$80,000,000,000,000.01"]]);

  const largeBalances = balances.getByText(/^[+−]\$\d{2}(,\d{3}){4}\.\d{2}$/);
  await expect(largeBalances).toHaveCount(2);
  expect(
    await largeBalances.evaluateAll((elements) =>
      elements.map((element) => element.scrollWidth - element.clientWidth),
    ),
  ).toEqual([0, 0]);

  await expense.getByRole("button", { name: "Reverse expense" }).click();
  await expect(expense.getByText("Reversed", { exact: true })).toBeVisible();
  await expect(amounts).toHaveText(initialBalances);
});
