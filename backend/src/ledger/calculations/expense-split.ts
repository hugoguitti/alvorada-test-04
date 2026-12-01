import type { ExpenseShare } from '../entities/expense.entity.js';

export function splitExpense(
  amountInCents: number,
  beneficiaryIds: readonly string[],
): ExpenseShare[] {
  const base = Math.floor(amountInCents / beneficiaryIds.length);
  const remainder = amountInCents % beneficiaryIds.length;

  return distributeCentsAmongBeneficiaries(beneficiaryIds, base, remainder);
}

function distributeCentsAmongBeneficiaries(
  beneficiaryIds: readonly string[],
  base: number,
  remainder: number,
): ExpenseShare[] {
  return beneficiaryIds.toSorted().map((participantId, index) => ({
    participantId,
    amountInCents: base + (index < remainder ? 1 : 0),
  }));
}
