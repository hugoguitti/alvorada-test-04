export interface Participant {
  id: string;
  name: string;
}

export interface ExpenseInput {
  id: string;
  payerId: string;
  amountInCents: number;
  beneficiaryIds: string[];
}

export interface Expense {
  id: string;
  payerId: string;
  amountInCents: number;
  shares: { participantId: string; amountInCents: number }[];
  status: "active" | "reversed";
}

export interface Ledger {
  participants: Participant[];
  expenses: Expense[];
  balances: { participantId: string; balanceInCents: number }[];
}

export const REQUEST_TIMEOUT_MS = 10_000;

const invalidResponseMessage = "The expense API returned an invalid response.";

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

type ResponseValidator<Result> = (value: unknown) => value is Result;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isExpenseShare(
  value: unknown,
): value is Expense["shares"][number] {
  return (
    isRecord(value) &&
    isNonEmptyString(value.participantId) &&
    isSafeInteger(value.amountInCents) &&
    value.amountInCents >= 0
  );
}

function isExpense(value: unknown): value is Expense {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.payerId) &&
    isSafeInteger(value.amountInCents) &&
    value.amountInCents > 0 &&
    Array.isArray(value.shares) &&
    value.shares.length > 0 &&
    value.shares.every(isExpenseShare) &&
    (value.status === "active" || value.status === "reversed")
  );
}

function isLedger(value: unknown): value is Ledger {
  return (
    isRecord(value) &&
    Array.isArray(value.participants) &&
    value.participants.length > 0 &&
    value.participants.every(
      (participant) =>
        isRecord(participant) &&
        isNonEmptyString(participant.id) &&
        typeof participant.name === "string",
    ) &&
    Array.isArray(value.expenses) &&
    value.expenses.every(isExpense) &&
    Array.isArray(value.balances) &&
    value.balances.length > 0 &&
    value.balances.every(
      (balance) =>
        isRecord(balance) &&
        isNonEmptyString(balance.participantId) &&
        isSafeInteger(balance.balanceInCents),
    )
  );
}

function isReversalResult(
  value: unknown,
): value is { status: "reversed" | "already_reversed" } {
  return (
    isRecord(value) &&
    (value.status === "reversed" || value.status === "already_reversed")
  );
}

function createRequestSignal(parentSignal?: AbortSignal) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(
      new DOMException(
        "The expense API did not respond in time.",
        "TimeoutError",
      ),
    );
  }, REQUEST_TIMEOUT_MS);

  const abortFromParent = () => controller.abort(parentSignal?.reason);
  if (parentSignal?.aborted) {
    abortFromParent();
  } else {
    parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId);
      parentSignal?.removeEventListener("abort", abortFromParent);
    },
  };
}

function isTimeoutError(value: unknown): boolean {
  return isRecord(value) && value.name === "TimeoutError";
}

async function request<Result>(
  path: string,
  options: RequestInit,
  validateResponse: ResponseValidator<Result>,
) {
  if (!apiUrl) throw new Error("Set NEXT_PUBLIC_API_URL in frontend/.env.");

  const requestSignal = createRequestSignal(options.signal ?? undefined);

  try {
    let response: Response;
    try {
      response = await fetch(`${apiUrl}${path}`, {
        cache: "no-store",
        ...options,
        signal: requestSignal.signal,
      });
    } catch (cause) {
      if (isTimeoutError(cause)) {
        throw new Error("The expense API did not respond in time.");
      }
      if (options.signal?.aborted) throw cause;
      throw new Error("Could not connect to the expense API.");
    }

    if (!response.ok) {
      const body: {
        statusCode?: number;
        code?: string;
        message?: string | string[];
      } | null = await response.json().catch(() => null);
      const message = Array.isArray(body?.message)
        ? body.message.join(" ")
        : body?.message;
      throw new Error(message || "The API could not complete the request.");
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error(invalidResponseMessage);
    }

    if (!validateResponse(body)) {
      throw new Error(invalidResponseMessage);
    }

    return body;
  } finally {
    requestSignal.cleanup();
  }
}

export function getLedger(signal?: AbortSignal) {
  return request<Ledger>("/ledger", { signal }, isLedger);
}

export function createExpense(expense: ExpenseInput) {
  return request<Expense>("/expenses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(expense),
  }, isExpense);
}

export function reverseExpense(id: string) {
  return request<{ status: "reversed" | "already_reversed" }>(
    `/expenses/${encodeURIComponent(id)}/reversal`,
    { method: "POST" },
    isReversalResult,
  );
}
