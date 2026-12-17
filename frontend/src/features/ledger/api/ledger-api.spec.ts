import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpenseInput, Ledger } from "./ledger-api";

const fetchMock = vi.fn<typeof fetch>();
const apiUrl = "https://expenses.test";

function validLedger(): Ledger {
  return {
    participants: [{ id: "A", name: "Alex" }],
    expenses: [
      {
        id: "E1",
        payerId: "A",
        amountInCents: 101,
        shares: [{ participantId: "A", amountInCents: 101 }],
        status: "active",
      },
    ],
    balances: [{ participantId: "A", balanceInCents: 0 }],
  };
}

type InvalidLedgerCase = {
  name: string;
  build: (ledger: Ledger) => unknown;
};

const invalidLedgerCases: InvalidLedgerCase[] = [
  { name: "a null response", build: () => null },
  { name: "an array response", build: () => [] },
  {
    name: "an empty participant list",
    build: (ledger) => ({ ...ledger, participants: [] }),
  },
  {
    name: "a non-array participant list",
    build: (ledger) => ({ ...ledger, participants: "A" }),
  },
  {
    name: "an invalid participant entry",
    build: (ledger) => ({ ...ledger, participants: [...ledger.participants, null] }),
  },
  {
    name: "a participant with an empty ID",
    build: (ledger) => ({
      ...ledger,
      participants: [{ id: "", name: "Alex" }],
    }),
  },
  {
    name: "a participant with a non-string name",
    build: (ledger) => ({
      ...ledger,
      participants: [{ id: "A", name: 42 }],
    }),
  },
  {
    name: "a non-array expense list",
    build: (ledger) => ({ ...ledger, expenses: "E1" }),
  },
  {
    name: "an invalid expense entry",
    build: (ledger) => ({ ...ledger, expenses: [...ledger.expenses, null] }),
  },
  {
    name: "an expense with an empty ID",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], id: "" }],
    }),
  },
  {
    name: "an expense with an array ID",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], id: ["E1"] }],
    }),
  },
  {
    name: "an expense with an empty payer ID",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], payerId: "" }],
    }),
  },
  {
    name: "an expense with a non-safe amount",
    build: (ledger) => ({
      ...ledger,
      expenses: [
        { ...ledger.expenses[0], amountInCents: Number.MAX_SAFE_INTEGER + 1 },
      ],
    }),
  },
  {
    name: "an expense with a zero amount",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], amountInCents: 0 }],
    }),
  },
  {
    name: "an expense with a non-array share list",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], shares: "A" }],
    }),
  },
  {
    name: "an expense with no shares",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], shares: [] }],
    }),
  },
  {
    name: "an expense with an invalid share entry",
    build: (ledger) => ({
      ...ledger,
      expenses: [
        {
          ...ledger.expenses[0],
          shares: [...ledger.expenses[0].shares, null],
        },
      ],
    }),
  },
  {
    name: "a share with an empty participant ID",
    build: (ledger) => ({
      ...ledger,
      expenses: [
        {
          ...ledger.expenses[0],
          shares: [{ participantId: "", amountInCents: 101 }],
        },
      ],
    }),
  },
  {
    name: "a share with a negative amount",
    build: (ledger) => ({
      ...ledger,
      expenses: [
        {
          ...ledger.expenses[0],
          shares: [{ participantId: "A", amountInCents: -1 }],
        },
      ],
    }),
  },
  {
    name: "an expense with an unknown status",
    build: (ledger) => ({
      ...ledger,
      expenses: [{ ...ledger.expenses[0], status: "pending" }],
    }),
  },
  {
    name: "a non-array balance list",
    build: (ledger) => ({ ...ledger, balances: "A" }),
  },
  {
    name: "an empty balance list",
    build: (ledger) => ({ ...ledger, balances: [] }),
  },
  {
    name: "an invalid balance entry",
    build: (ledger) => ({ ...ledger, balances: [...ledger.balances, null] }),
  },
  {
    name: "a balance with an empty participant ID",
    build: (ledger) => ({
      ...ledger,
      balances: [{ participantId: "", balanceInCents: 0 }],
    }),
  },
  {
    name: "a balance with a non-safe integer",
    build: (ledger) => ({
      ...ledger,
      balances: [
        { participantId: "A", balanceInCents: Number.MAX_SAFE_INTEGER + 1 },
      ],
    }),
  },
];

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
    vi.useRealTimers();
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
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${apiUrl}/ledger`,
      expect.objectContaining({
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(fetchMock.mock.calls[0]?.[1]?.signal).not.toBe(signal);
  });

  it("loads a reversed expense with a zero-cent share", async () => {
    const ledger: Ledger = {
      participants: [
        { id: "A", name: "Alex" },
        { id: "B", name: "Ben" },
      ],
      expenses: [
        {
          id: "E1",
          payerId: "A",
          amountInCents: 1,
          shares: [
            { participantId: "A", amountInCents: 1 },
            { participantId: "B", amountInCents: 0 },
          ],
          status: "reversed",
        },
      ],
      balances: [
        { participantId: "A", balanceInCents: 0 },
        { participantId: "B", balanceInCents: 0 },
      ],
    };
    const { getLedger } = await loadApi();
    fetchMock.mockResolvedValueOnce(Response.json(ledger));

    await expect(getLedger()).resolves.toEqual(ledger);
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
      signal: expect.any(AbortSignal),
    });
  });

  it.each(["reversed", "already_reversed"])(
    "encodes the expense ID as a single reversal URL segment and accepts %s",
    async (status) => {
      const { reverseExpense } = await loadApi();
      fetchMock.mockResolvedValueOnce(Response.json({ status }));

      await expect(reverseExpense(" TRIP-01_2 ")).resolves.toEqual({ status });
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        `${apiUrl}/expenses/%20TRIP-01_2%20/reversal`,
        {
          cache: "no-store",
          method: "POST",
          signal: expect.any(AbortSignal),
        },
      );
    },
  );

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

    it("rejects a successful response that does not match the ledger contract", async () => {
      const { getLedger } = await loadApi();
      fetchMock.mockResolvedValueOnce(
        Response.json({ participants: [], expenses: [] }),
      );

      await expect(getLedger()).rejects.toThrow(
        "The expense API returned an invalid response.",
      );
    });

    it("fails a request that exceeds the response timeout", async () => {
      vi.useFakeTimers();
      const { getLedger, REQUEST_TIMEOUT_MS } = await loadApi();
      fetchMock.mockImplementationOnce((_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(init.signal?.reason);
          });
        }),
      );

      const pendingRequest = getLedger();
      const timedOut = expect(pendingRequest).rejects.toThrow(
        "The expense API did not respond in time.",
      );
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      await timedOut;
    });

    it.each(invalidLedgerCases)(
      "rejects $name",
      async ({ build }) => {
        const { getLedger } = await loadApi();
        fetchMock.mockResolvedValueOnce(Response.json(build(validLedger())));

        await expect(getLedger()).rejects.toThrow(
          "The expense API returned an invalid response.",
        );
      },
    );

    it("rejects a successful response with invalid JSON", async () => {
      const { getLedger } = await loadApi();
      fetchMock.mockResolvedValueOnce(new Response("not-json"));

      await expect(getLedger()).rejects.toThrow(
        "The expense API returned an invalid response.",
      );
    });

    it.each([null, [], {}, { status: "unknown" }, { status: 1 }])(
      "rejects an invalid reversal response: %j",
      async (body) => {
        const { reverseExpense } = await loadApi();
        fetchMock.mockResolvedValueOnce(Response.json(body));

        await expect(reverseExpense("E1")).rejects.toThrow(
          "The expense API returned an invalid response.",
        );
      },
    );

    it("aborts a pending request when its parent signal is aborted", async () => {
      const controller = new AbortController();
      const { getLedger } = await loadApi();
      let observeAbort!: () => void;
      const aborted = new Promise<void>((resolve) => {
        observeAbort = resolve;
      });
      fetchMock.mockImplementationOnce((_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            observeAbort();
            reject(init.signal?.reason);
          });
        }),
      );

      const pendingRequest = getLedger(controller.signal);
      controller.abort();

      await aborted;
      await expect(pendingRequest).rejects.toMatchObject({ name: "AbortError" });
    });

    it("honors a parent signal that was already aborted", async () => {
      const controller = new AbortController();
      controller.abort();
      const { getLedger } = await loadApi();
      fetchMock.mockImplementationOnce((_input, init) => {
        if (init?.signal?.aborted) return Promise.reject(init.signal.reason);
        return new Promise<Response>(() => undefined);
      });

      await expect(getLedger(controller.signal)).rejects.toMatchObject({
        name: "AbortError",
      });
    });

    it("cleans up the timeout after a successful response", async () => {
      vi.useFakeTimers();
      const { getLedger, REQUEST_TIMEOUT_MS } = await loadApi();
      fetchMock.mockResolvedValueOnce(Response.json(validLedger()));

      await expect(getLedger()).resolves.toEqual(validLedger());
      const requestSignal = fetchMock.mock.calls[0]?.[1]?.signal;
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

      expect(requestSignal?.aborted).toBe(false);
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
        message: "Invalid payer.\nInvalid amount.",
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
