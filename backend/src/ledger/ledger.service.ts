import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  calculateBalances,
  type ParticipantBalance,
} from './calculations/balance-projection.js';
import { splitExpense } from './calculations/expense-split.js';
import { participants } from './data/participants.data.js';
import type { CreateExpenseDto } from './dto/create-expense.dto.js';
import type { Expense } from './entities/expense.entity.js';
import type { Participant } from './entities/participant.entity.js';

export interface LedgerSnapshot {
  participants: Participant[];
  expenses: Expense[];
  balances: ParticipantBalance[];
}

const participantIds = new Set(participants.map(({ id }) => id));
const expenseIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,9}$/;

@Injectable()
export class LedgerService {
  private readonly expenses = new Map<string, Expense>();

  getLedger(): LedgerSnapshot {
    const expenses = [...this.expenses.values()];

    return {
      participants: participants.map((participant) => ({ ...participant })),
      expenses: structuredClone(expenses),
      balances: calculateBalances(participants, expenses),
    };
  }

  recordExpense({
    id,
    payerId,
    amountInCents,
    beneficiaryIds,
  }: CreateExpenseDto): Expense {
    const expenseId = id.trim();
    const errors = [
      ...this.validateExpenseId(expenseId),
      ...this.validateAmount(amountInCents),
      ...this.validateParticipants(payerId, beneficiaryIds),
    ];
    if (errors.length > 0) throw new BadRequestException(errors);

    this.assertExpenseIdIsFree(expenseId);
    this.assertNewExpenseKeepsActiveTotalSafe(amountInCents);

    const expense: Expense = {
      id: expenseId,
      payerId,
      amountInCents,
      shares: splitExpense(amountInCents, beneficiaryIds),
      status: 'active',
    };
    this.expenses.set(expenseId, expense);
    return structuredClone(expense);
  }

  reverseExpense(id: string): { status: 'reversed' | 'already_reversed' } {
    const expense = this.expenses.get(this.getValidExpenseId(id));
    if (!expense) {
      throw new NotFoundException(['Expense not found.']);
    }
    if (expense.status === 'reversed') return { status: 'already_reversed' };

    expense.status = 'reversed';
    return { status: 'reversed' };
  }

  private getValidExpenseId(id: string): string {
    const expenseId = id.trim();
    const errors = this.validateExpenseId(expenseId);
    if (errors.length > 0) throw new BadRequestException(errors);
    return expenseId;
  }

  private validateExpenseId(expenseId: string): string[] {
    if (expenseId.length === 0) return ['Expense ID is required.'];
    if (!expenseIdPattern.test(expenseId)) {
      return [
        'Use 1 to 10 characters (A-Z, a-z, 0-9, hyphens, or underscores). Start with a letter or digit.',
      ];
    }
    return [];
  }

  private validateAmount(amountInCents: number): string[] {
    if (!Number.isSafeInteger(amountInCents) || amountInCents < 1) {
      return [
        'Enter a positive whole number of cents within the supported range.',
      ];
    }
    return [];
  }

  private validateParticipants(
    payerId: string,
    beneficiaryIds: readonly string[],
  ): string[] {
    const errors: string[] = [];
    if (!participantIds.has(payerId)) errors.push('Unknown payer.');
    if (beneficiaryIds.length === 0) {
      errors.push('Select at least one beneficiary.');
    }
    if ([...beneficiaryIds].some((id) => !participantIds.has(id))) {
      errors.push('Unknown beneficiary.');
    }
    if (new Set(beneficiaryIds).size !== beneficiaryIds.length) {
      errors.push('Select each beneficiary only once.');
    }
    return errors;
  }

  private assertExpenseIdIsFree(id: string): void {
    if (this.expenses.has(id)) {
      throw new ConflictException(['An expense with this ID already exists.']);
    }
  }

  private assertNewExpenseKeepsActiveTotalSafe(amountInCents: number): void {
    let activeTotal = 0;
    for (const expense of this.expenses.values()) {
      if (expense.status === 'active') activeTotal += expense.amountInCents;
    }

    if (amountInCents > Number.MAX_SAFE_INTEGER - activeTotal) {
      throw new BadRequestException([
        'The total of active expenses exceeds the supported limit in cents.',
      ]);
    }
  }
}
