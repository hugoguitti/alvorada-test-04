import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpenseInput, Ledger } from "./ledger-api";

const fetchMock = vi.fn<typeof fetch>();
const apiUrl = "https://expenses.test";

async function loadApi(baseUrl = apiUrl) {
  vi.stubEnv("NEXT_PUBLIC_API_URL", baseUrl);
  vi.resetModules();
  return import("./ledger-api");
}

async function loadApiWithoutConfiguration() {
  vi.unstubAllEnvs();
  delete process.env.NEXT_PUBLIC_API_URL;
  vi.resetModules();
  return import("./ledger-api");
}

describe("ledger API client", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("loads the ledger without cache and forwards the abort signal", async () => {
    const ledger: Ledger = {
      participants: [{ id: "A", name: "Alex" }],
      expenses: [],
      balances: [{ participantId: "A", balanceInCents: 0 }],
    };
    const { signal } = new AbortController();
    const { getLedger } = await loadApi();
    fetchMock.mockResolvedValueOnce(Response.json(ledger));

    await expect(getLedger(signal)).resolves.toEqual(ledger);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${apiUrl}/ledger`, {
      cache: "no-store",
      signal,
    });
  });

  it("posts JSON to the configured API and returns the recorded expense", async () => {
    const input: ExpenseInput = {
      id: "E1",
      payerId: "A",
      amountInCents: 101,
      beneficiaryIds: ["B"],
    };
    const expense = {
      id: "E1",
      payerId: "A",
      amountInCents: 101,
      shares: [{ participantId: "B", amountInCents: 101 }],
      status: "active",
    };
    const { createExpense } = await loadApi(`${apiUrl}/`);
    fetchMock.mockResolvedValueOnce(Response.json(expense, { status: 201 }));

    await expect(createExpense(input)).resolves.toEqual(expense);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${apiUrl}/expenses`, {
      cache: "no-store",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  it("encodes the expense ID as a single segment of the reversal URL", async () => {
    const { reverseExpense } = await loadApi();
    fetchMock.mockResolvedValueOnce(
      Response.json({ status: "already_reversed" }),
    );

    // Preserve surrounding spaces in transit so the API can normalize the ID.
    await expect(reverseExpense(" TRIP-01_2 ")).resolves.toEqual({
      status: "already_reversed",
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${apiUrl}/expenses/%20TRIP-01_2%20/reversal`,
      { cache: "no-store", method: "POST" },
    );
  });

  describe("Reporting API failures", () => {
    it("reports missing API configuration before sending a request", async () => {
      const { getLedger } = await loadApi("");
      await expect(getLedger()).rejects.toThrow(
        "Set NEXT_PUBLIC_API_URL in frontend/.env.",
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("reports missing API configuration when the environment variable is absent", async () => {
      const { getLedger } = await loadApiWithoutConfiguration();
      await expect(getLedger()).rejects.toThrow(
        "Set NEXT_PUBLIC_API_URL in frontend/.env.",
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("shows a connection error when fetch fails", async () => {
      const { getLedger } = await loadApi();
      fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

      await expect(getLedger()).rejects.toThrow(
        "Could not connect to the expense API.",
      );
    });

    it.each([
      {
        name: "a single API error message",
        status: 409,
        body: JSON.stringify({
          message: "An expense with this ID already exists.",
        }),
        message: "An expense with this ID already exists.",
      },
      {
        name: "multiple validation messages",
        status: 400,
        body: JSON.stringify({
          message: ["Invalid payer.", "Invalid amount."],
        }),
        message: "Invalid payer. Invalid amount.",
      },
      {
        name: "an error response with no message",
        status: 500,
        body: JSON.stringify({ statusCode: 500 }),
        message: "The API could not complete the request.",
      },
      {
        name: "a non-JSON error response",
        status: 502,
        body: "Bad gateway",
        message: "The API could not complete the request.",
      },
    ])("handles $name", async ({ status, body, message }) => {
      const { getLedger } = await loadApi();
      fetchMock.mockResolvedValueOnce(new Response(body, { status }));

      await expect(getLedger()).rejects.toThrow(message);
    });
  });
});
