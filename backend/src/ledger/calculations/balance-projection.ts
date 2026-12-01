import type { Expense, ExpenseShare } from '../entities/expense.entity.js';
import type { Participant } from '../entities/participant.entity.js';

export interface ParticipantBalance {
  participantId: string;
  balanceInCents: number;
}

export function calculateBalances(
  participants: readonly Participant[],
  expenses: readonly Expense[],
): ParticipantBalance[] {
  const balances = new Map(participants.map(({ id }) => [id, 0]));

  for (const expense of expenses) {
    if (expense.status !== 'active') continue;

    addPayerCredit(balances, expense);

    for (const share of expense.shares) {
      subtractBeneficiaryShare(balances, share);
    }
  }

  return sortParticipantBalances(balances);
}

function addPayerCredit(
  balances: Map<string, number>,
  expense: Expense,
): void {
  balances.set(
    expense.payerId,
    (balances.get(expense.payerId) ?? 0) + expense.amountInCents,
  );
}

function subtractBeneficiaryShare(
  balances: Map<string, number>,
  share: ExpenseShare,
): void {
  balances.set(
    share.participantId,
    (balances.get(share.participantId) ?? 0) - share.amountInCents,
  );
}

function sortParticipantBalances(
  balances: Map<string, number>,
): ParticipantBalance[] {
  return [...balances.entries()]
    .sort(([first], [second]) => (first < second ? -1 : Number(first > second)))
    .map(([participantId, balanceInCents]) => ({
      participantId,
      balanceInCents,
    }));
}
