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
import { participants } from './data/participants.data.js';
import type { CreateExpenseDto } from './dto/create-expense.dto.js';
import type { Expense } from './entities/expense.entity.js';
import type { Participant } from './entities/participant.entity.js';
import { splitExpense } from './calculations/expense-split.js';

export interface LedgerSnapshot {
  participants: Participant[];
  expenses: Expense[];
  balances: ParticipantBalance[];
}

const participantIds = new Set(participants.map(({ id }) => id));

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
    this.assertParticipantsExist(payerId, beneficiaryIds);
    this.assertCanRecordExpense(id, amountInCents);

    const expense: Expense = {
      id,
      payerId,
      amountInCents,
      shares: splitExpense(amountInCents, beneficiaryIds),
      status: 'active',
    };
    this.expenses.set(id, expense);
    return structuredClone(expense);
  }

  reverseExpense(id: string): { status: 'reversed' | 'already_reversed' } {
    const expense = this.expenses.get(id);
    if (!expense) {
      throw new NotFoundException({
        code: 'expense_not_found',
        message: 'Expense not found.',
      });
    }
    if (expense.status === 'reversed') return { status: 'already_reversed' };

    expense.status = 'reversed';
    return { status: 'reversed' };
  }

  private assertParticipantsExist(
    payerId: string,
    beneficiaryIds: readonly string[],
  ): void {
    if (!participantIds.has(payerId)) {
      throw new BadRequestException('Unknown payer.');
    }
    if (beneficiaryIds.some((id) => !participantIds.has(id))) {
      throw new BadRequestException('Unknown beneficiary.');
    }
  }

  private assertCanRecordExpense(id: string, amountInCents: number): void {
    if (this.expenses.has(id)) {
      throw new ConflictException('An expense with this ID already exists.');
    }

    this.assertNewExpenseKeepsActiveTotalSafe(amountInCents);
  }

  private assertNewExpenseKeepsActiveTotalSafe(amountInCents: number): void {
    let activeTotal = 0;
    for (const expense of this.expenses.values()) {
      if (expense.status === 'active') activeTotal += expense.amountInCents;
    }

    if (amountInCents > Number.MAX_SAFE_INTEGER - activeTotal) {
      throw new BadRequestException(
        'The total of active expenses exceeds the supported limit in cents.',
      );
    }
  }
}
