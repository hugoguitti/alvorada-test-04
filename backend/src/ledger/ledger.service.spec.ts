import {
  BadRequestException,
  ConflictException,
  type HttpException,
  NotFoundException,
} from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

function expectExpenseError(
  action: () => unknown,
  exception:
    | typeof BadRequestException
    | typeof ConflictException
    | typeof NotFoundException,
  response: Record<string, unknown>,
): void {
  let thrown: unknown;
  try {
    action();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(exception);
  expect((thrown as HttpException).getResponse()).toEqual(response);
}

describe('LedgerService', () => {
  let ledger: LedgerService;

  const expense = {
    id: 'E1',
    payerId: 'A',
    amountInCents: 101,
    beneficiaryIds: ['C', 'B'],
  };
  const invalidIdMessage =
    'Use 1 to 10 characters (A-Z, a-z, 0-9, hyphens, or underscores). Start with a letter or digit.';
  const conflictResponse = {
    statusCode: 409,
    error: 'Conflict',
    message: ['An expense with this ID already exists.'],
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
      {
        reason: 'an unknown payer',
        changes: { payerId: 'X' },
        message: ['Unknown payer.'],
      },
      {
        reason: 'an unknown beneficiary',
        changes: { beneficiaryIds: ['B', 'X'] },
        message: ['Unknown beneficiary.'],
      },
      {
        reason: 'a duplicate beneficiary',
        changes: { beneficiaryIds: ['B', 'C', 'B'] },
        message: ['Select each beneficiary only once.'],
      },
      {
        reason: 'an empty beneficiary list',
        changes: { beneficiaryIds: [] },
        message: ['Select at least one beneficiary.'],
      },
      ...[
        { reason: 'a zero amount', amountInCents: 0 },
        { reason: 'a negative amount', amountInCents: -1 },
        { reason: 'a fractional amount', amountInCents: 1.5 },
        { reason: 'a NaN amount', amountInCents: Number.NaN },
        { reason: 'a positive infinite amount', amountInCents: Infinity },
        { reason: 'a negative infinite amount', amountInCents: -Infinity },
        {
          reason: 'an unsafe integer amount',
          amountInCents: Number.MAX_SAFE_INTEGER + 1,
        },
      ].map(({ reason, amountInCents }) => ({
        reason,
        changes: { amountInCents },
        message: [
          'Enter a positive whole number of cents within the supported range.',
        ],
      })),
      {
        reason: 'a whitespace-only ID',
        changes: { id: ' \t\n ' },
        message: ['Expense ID is required.'],
      },
      ...[
        { reason: 'an ID with a slash', id: 'E1/extra' },
        { reason: 'an ID longer than ten characters', id: '1-trip_012x' },
      ].map(({ reason, id }) => ({
        reason,
        changes: { id },
        message: [invalidIdMessage],
      })),
    ])(
      'rejects $reason without changing the ledger or reserving the ID',
      ({ changes, message }) => {
        ledger.recordExpense({ ...expense, id: 'existing' });
        const before = structuredClone(ledger.getLedger());

        expectExpenseError(
          () => ledger.recordExpense({ ...expense, ...changes }),
          BadRequestException,
          { statusCode: 400, error: 'Bad Request', message },
        );
        expect(ledger.getLedger()).toEqual(before);

        const recorded = ledger.recordExpense(expense);
        const state = ledger.getLedger();
        expect(state.expenses).toHaveLength(2);
        expect(state.expenses).toContainEqual(recorded);
        expect(recorded.id).toBe('E1');
      },
    );

    const invalidAmountMessage =
      'Enter a positive whole number of cents within the supported range.';

    it('reports every invalid input field together, in ID, amount, participant order', () => {
      ledger.recordExpense(expense);
      const before = ledger.getLedger();

      expectExpenseError(
        () =>
          ledger.recordExpense({
            id: 'bad id!',
            payerId: 'X',
            amountInCents: 0,
            beneficiaryIds: ['B', 'B', 'Y'],
          }),
        BadRequestException,
        {
          statusCode: 400,
          error: 'Bad Request',
          message: [
            invalidIdMessage,
            invalidAmountMessage,
            'Unknown payer.',
            'Unknown beneficiary.',
            'Select each beneficiary only once.',
          ],
        },
      );
      expect(ledger.getLedger()).toEqual(before);
    });

    it.each([
      {
        reason: 'an empty ID and an empty beneficiary list',
        changes: { id: '', beneficiaryIds: [] },
        message: [
          'Expense ID is required.',
          'Select at least one beneficiary.',
        ],
      },
      {
        reason: 'an unknown payer and a duplicate beneficiary',
        changes: { payerId: 'X', beneficiaryIds: ['B', 'B'] },
        message: ['Unknown payer.', 'Select each beneficiary only once.'],
      },
      {
        reason: 'a repeated unknown beneficiary',
        changes: { beneficiaryIds: ['X', 'X'] },
        message: ['Unknown beneficiary.', 'Select each beneficiary only once.'],
      },
      {
        reason: 'an invalid amount and an unknown payer',
        changes: { amountInCents: -1, payerId: 'X' },
        message: [invalidAmountMessage, 'Unknown payer.'],
      },
    ])('reports $reason as separate messages', ({ changes, message }) => {
      expectExpenseError(
        () => ledger.recordExpense({ ...expense, ...changes }),
        BadRequestException,
        { statusCode: 400, error: 'Bad Request', message },
      );
      expect(ledger.getLedger().expenses).toEqual([]);
    });

    it.each([
      {
        reason: 'a single empty slot',
        beneficiaryIds: (() => {
          const ids: string[] = [];
          ids.length = 1;
          return ids;
        })(),
      },
      {
        reason: 'an empty slot between valid beneficiaries',
        beneficiaryIds: (() => {
          const ids: string[] = ['B'];
          ids[2] = 'C';
          return ids;
        })(),
      },
    ])(
      'rejects a sparse beneficiary list with $reason instead of storing a share without a participant',
      ({ beneficiaryIds }) => {
        const before = ledger.getLedger();

        expectExpenseError(
          () => ledger.recordExpense({ ...expense, beneficiaryIds }),
          BadRequestException,
          {
            statusCode: 400,
            error: 'Bad Request',
            message: ['Unknown beneficiary.'],
          },
        );

        const after = ledger.getLedger();
        expect(after).toEqual(before);
        expect(after.expenses).toEqual([]);
      },
    );

    it('validates the input before checking whether the ID is reserved', () => {
      ledger.recordExpense(expense);
      const before = ledger.getLedger();

      expectExpenseError(
        () =>
          ledger.recordExpense({ ...expense, id: ' E1 ', amountInCents: 0 }),
        BadRequestException,
        {
          statusCode: 400,
          error: 'Bad Request',
          message: [invalidAmountMessage],
        },
      );
      expect(ledger.getLedger()).toEqual(before);

      expectExpenseError(
        () => ledger.recordExpense({ ...expense, id: ' E1 ' }),
        ConflictException,
        conflictResponse,
      );
      expect(ledger.getLedger()).toEqual(before);
    });

    it('does not check the active total when the input is invalid', () => {
      ledger.recordExpense({
        ...expense,
        amountInCents: Number.MAX_SAFE_INTEGER,
      });
      const before = ledger.getLedger();

      expectExpenseError(
        () =>
          ledger.recordExpense({
            ...expense,
            id: 'E2',
            amountInCents: 1,
            payerId: 'X',
          }),
        BadRequestException,
        { statusCode: 400, error: 'Bad Request', message: ['Unknown payer.'] },
      );
      expect(ledger.getLedger()).toEqual(before);
    });

    it('keeps balances within the exact JSON integer range and releases capacity after reversal', () => {
      const maximum = { ...expense, amountInCents: Number.MAX_SAFE_INTEGER };
      const next = { ...expense, id: 'E2', amountInCents: 1 };
      ledger.recordExpense(maximum);
      const before = ledger.getLedger();

      expectExpenseError(
        () => ledger.recordExpense(next),
        BadRequestException,
        {
          statusCode: 400,
          error: 'Bad Request',
          message: [
            'The total of active expenses exceeds the supported limit in cents.',
          ],
        },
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

    it.each([
      {
        reason: 'a numeric payer ID',
        changes: { payerId: 2 },
        message: ['Unknown payer.'],
      },
      {
        reason: 'a missing payer ID',
        changes: { payerId: undefined },
        message: ['Unknown payer.'],
      },
      {
        reason: 'a string amount',
        changes: { amountInCents: '100' },
        message: [invalidAmountMessage],
      },
      {
        reason: 'a missing amount',
        changes: { amountInCents: undefined },
        message: [invalidAmountMessage],
      },
      {
        reason: 'numeric beneficiary IDs',
        changes: { beneficiaryIds: [1, 1] },
        message: ['Unknown beneficiary.', 'Select each beneficiary only once.'],
      },
    ])(
      'rejects $reason when called directly, without the DTO',
      ({ changes, message }) => {
        const before = ledger.getLedger();

        expectExpenseError(
          () => ledger.recordExpense({ ...expense, ...changes } as never),
          BadRequestException,
          { statusCode: 400, error: 'Bad Request', message },
        );

        expect(ledger.getLedger()).toEqual(before);
      },
    );
  });

  describe('Reversing expenses and retaining their IDs', () => {
    it('uses the trimmed ID throughout the expense lifecycle and preserves its case', () => {
      const id = '1-trip_012';
      const alias = ` \t${id}\n `;
      const recorded = ledger.recordExpense({ ...expense, id: alias });
      const caseVariant = ledger.recordExpense({
        ...expense,
        id: '1-Trip_012',
      });
      expect(recorded.id).toBe(id);
      const active = ledger.getLedger();
      expect(active.expenses).toEqual([recorded, caseVariant]);

      expectExpenseError(
        () => ledger.recordExpense({ ...expense, id }),
        ConflictException,
        conflictResponse,
      );
      expect(ledger.getLedger()).toEqual(active);

      expect(ledger.reverseExpense(alias)).toEqual({ status: 'reversed' });
      const reversed = ledger.getLedger();
      expect(reversed.expenses).toEqual([
        { ...recorded, status: 'reversed' },
        caseVariant,
      ]);
      expect(ledger.reverseExpense(id)).toEqual({ status: 'already_reversed' });
      expectExpenseError(
        () => ledger.recordExpense({ ...expense, id: alias }),
        ConflictException,
        conflictResponse,
      );
      expect(ledger.getLedger()).toEqual(reversed);
    });

    it('rejects a malformed reversal ID without changing the ledger', () => {
      ledger.recordExpense(expense);
      const before = ledger.getLedger();

      expectExpenseError(
        () => ledger.reverseExpense('E1/extra'),
        BadRequestException,
        { statusCode: 400, error: 'Bad Request', message: [invalidIdMessage] },
      );
      expect(ledger.getLedger()).toEqual(before);
    });

    it.each(['', ' \t\n '])(
      'rejects the blank reversal ID %j without changing the ledger',
      (blank) => {
        ledger.recordExpense(expense);
        const before = ledger.getLedger();

        expectExpenseError(
          () => ledger.reverseExpense(blank),
          BadRequestException,
          {
            statusCode: 400,
            error: 'Bad Request',
            message: ['Expense ID is required.'],
          },
        );
        expect(ledger.getLedger()).toEqual(before);
      },
    );

    it('rejects an unknown reversal ID without changing the ledger', () => {
      ledger.recordExpense(expense);
      const before = ledger.getLedger();

      expectExpenseError(() => ledger.reverseExpense('E2'), NotFoundException, {
        statusCode: 404,
        error: 'Not Found',
        message: ['Expense not found.'],
      });

      expect(ledger.getLedger()).toEqual(before);
    });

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
