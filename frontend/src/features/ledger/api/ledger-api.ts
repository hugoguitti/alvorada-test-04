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

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

async function request<Result>(path: string, options: RequestInit = {}) {
  if (!apiUrl) throw new Error("Set NEXT_PUBLIC_API_URL in frontend/.env.");

  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      cache: "no-store",
      ...options,
    });
  } catch {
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

  return (await response.json()) as Result;
}

export function getLedger(signal?: AbortSignal) {
  return request<Ledger>("/ledger", { signal });
}

export function createExpense(expense: ExpenseInput) {
  return request<Expense>("/expenses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(expense),
  });
}

export function reverseExpense(id: string) {
  return request<{ status: "reversed" | "already_reversed" }>(
    `/expenses/${encodeURIComponent(id)}/reversal`,
    { method: "POST" },
  );
}
