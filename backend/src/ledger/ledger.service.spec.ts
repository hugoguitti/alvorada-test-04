import { BadRequestException } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

describe('LedgerService', () => {
  let ledger: LedgerService;

  const expense = {
    id: 'E1',
    payerId: 'A',
    amountInCents: 101,
    beneficiaryIds: ['C', 'B'],
  };

  beforeEach(() => {
    ledger = new LedgerService();
  });

  describe('Reading the ledger', () => {
    it('starts with the fixed group and an empty expense history', () => {
      const initial = ledger.getLedger();

      expect(initial.participants.map(({ id }) => id).sort()).toEqual([
        'A',
        'B',
        'C',
      ]);
      expect(initial.expenses).toEqual([]);
      expect(initial.balances).toEqual([
        { participantId: 'A', balanceInCents: 0 },
        { participantId: 'B', balanceInCents: 0 },
        { participantId: 'C', balanceInCents: 0 },
      ]);
    });

    it('keeps expense history isolated between service instances', () => {
      ledger.recordExpense(expense);

      expect(ledger.getLedger().expenses).toHaveLength(1);
      expect(new LedgerService().getLedger().expenses).toEqual([]);
    });
  });

  describe('Recording and splitting expenses', () => {
    it('records an active expense with its split and updated balances', () => {
      const recorded = ledger.recordExpense(expense);
      const state = ledger.getLedger();

      expect(recorded).toMatchObject({
        id: 'E1',
        payerId: 'A',
        amountInCents: 101,
        status: 'active',
        shares: [
          { participantId: 'B', amountInCents: 51 },
          { participantId: 'C', amountInCents: 50 },
        ],
      });
      expect(state.expenses).toEqual([recorded]);
      expect(state.balances).toEqual([
        { participantId: 'A', balanceInCents: 101 },
        { participantId: 'B', balanceInCents: -51 },
        { participantId: 'C', balanceInCents: -50 },
      ]);
    });

    it('records a self-only expense and leaves all balances at zero', () => {
      const recorded = ledger.recordExpense({
        ...expense,
        beneficiaryIds: ['A'],
      });
      const state = ledger.getLedger();

      expect(recorded.shares).toEqual([
        { participantId: 'A', amountInCents: 101 },
      ]);
      expect(state.expenses).toEqual([recorded]);
      expect(state.balances).toEqual([
        { participantId: 'A', balanceInCents: 0 },
        { participantId: 'B', balanceInCents: 0 },
        { participantId: 'C', balanceInCents: 0 },
      ]);
    });
  });

  describe('Rejecting invalid expense registrations', () => {
    it.each([
      { role: 'payer', changes: { payerId: 'X' }, message: 'Unknown payer.' },
      {
        role: 'beneficiary',
        changes: { beneficiaryIds: ['B', 'X'] },
        message: 'Unknown beneficiary.',
      },
    ])(
      'rejects an unknown $role without changing the ledger or reserving the ID',
      ({ changes, message }) => {
        ledger.recordExpense({ ...expense, id: 'existing' });
        const before = structuredClone(ledger.getLedger());

        expect(() => ledger.recordExpense({ ...expense, ...changes })).toThrow(
          expect.objectContaining({
            constructor: BadRequestException,
            message,
          }),
        );
        expect(ledger.getLedger()).toEqual(before);

        const recorded = ledger.recordExpense(expense);
        const state = ledger.getLedger();
        expect(state.expenses).toHaveLength(2);
        expect(state.expenses).toContainEqual(recorded);
        expect(recorded.id).toBe('E1');
      },
    );

    it('keeps balances within the exact JSON integer range and releases capacity after reversal', () => {
      const maximum = { ...expense, amountInCents: Number.MAX_SAFE_INTEGER };
      const next = { ...expense, id: 'E2', amountInCents: 1 };
      ledger.recordExpense(maximum);
      const before = ledger.getLedger();

      expect(() => ledger.recordExpense(next)).toThrow(
        expect.objectContaining({
          constructor: BadRequestException,
          message:
            'The total of active expenses exceeds the supported limit in cents.',
        }),
      );
      expect(ledger.getLedger()).toEqual(before);

      ledger.reverseExpense(maximum.id);
      expect(ledger.recordExpense(next).id).toBe(next.id);
      expect(ledger.getLedger().balances).toEqual([
        { participantId: 'A', balanceInCents: 1 },
        { participantId: 'B', balanceInCents: -1 },
        { participantId: 'C', balanceInCents: 0 },
      ]);
    });
  });

  describe('Reversing expenses and retaining their IDs', () => {
    it('preserves the other active expense and leaves the ledger unchanged on a repeated reversal', () => {
      const first = structuredClone(ledger.recordExpense(expense));
      const second = structuredClone(
        ledger.recordExpense({
          id: 'E2',
          payerId: 'C',
          amountInCents: 60,
          beneficiaryIds: ['A', 'C'],
        }),
      );

      ledger.reverseExpense('E1');
      const reversed = structuredClone(ledger.getLedger());

      expect(reversed.expenses).toHaveLength(2);
      expect(reversed.expenses).toContainEqual({
        ...first,
        status: 'reversed',
      });
      expect(reversed.expenses).toContainEqual(second);
      expect(reversed.balances).toEqual([
        { participantId: 'A', balanceInCents: -30 },
        { participantId: 'B', balanceInCents: 0 },
        { participantId: 'C', balanceInCents: 30 },
      ]);
      expect(ledger.reverseExpense('E1')).toMatchObject({
        status: 'already_reversed',
      });
      expect(ledger.getLedger()).toEqual(reversed);
    });
  });
});
