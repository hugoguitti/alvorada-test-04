import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';

interface ExpenseInput {
  id: string;
  payerId: string;
  amountInCents: number;
  beneficiaryIds: string[];
}

interface LedgerResponse {
  participants: { id: string; name: string }[];
  expenses: { id: string }[];
  balances: { participantId: string; balanceInCents: number }[];
}

describe('Expense ledger (HTTP integration)', () => {
  let app: INestApplication<App>;

  const firstExpense: ExpenseInput = {
    id: 'E1',
    payerId: 'A',
    amountInCents: 100,
    beneficiaryIds: ['C', 'B', 'A'],
  };

  const secondExpense: ExpenseInput = {
    id: 'E2',
    payerId: 'B',
    amountInCents: 60,
    beneficiaryIds: ['A', 'C'],
  };

  const firstShares = [
    { participantId: 'A', amountInCents: 34 },
    { participantId: 'B', amountInCents: 33 },
    { participantId: 'C', amountInCents: 33 },
  ];

  const invalidIdMessage =
    'Use 1 to 10 characters (A-Z, a-z, 0-9, hyphens, or underscores). Start with a letter or digit.';

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  function postExpense(expense: ExpenseInput) {
    return request(app.getHttpServer()).post('/expenses').send(expense);
  }

  function reverseExpense(id: string) {
    // Send the ID as a single path segment, as the browser client does.
    return request(app.getHttpServer()).post(
      `/expenses/${encodeURIComponent(id)}/reversal`,
    );
  }

  async function readLedger(): Promise<LedgerResponse> {
    const response = await request(app.getHttpServer())
      .get('/ledger')
      .expect(200);
    return response.body as LedgerResponse;
  }

  function expectBalances(
    ledger: LedgerResponse,
    a: number,
    b: number,
    c: number,
  ) {
    expect(ledger.balances).toEqual([
      { participantId: 'A', balanceInCents: a },
      { participantId: 'B', balanceInCents: b },
      { participantId: 'C', balanceInCents: c },
    ]);
    expect(
      ledger.balances.reduce((sum, balance) => sum + balance.balanceInCents, 0),
    ).toBe(0);
  }

  it('returns 429 after the write limit for one client is exceeded', async () => {
    for (let index = 0; index < 10; index += 1) {
      await postExpense({
        id: `RATE-${index}`,
        payerId: 'A',
        amountInCents: 100,
        beneficiaryIds: ['B'],
      })
        .set('X-Forwarded-For', '203.0.113.20')
        .expect(201);
    }

    const blocked = await postExpense({
      id: 'RATE-10',
      payerId: 'A',
      amountInCents: 100,
      beneficiaryIds: ['B'],
    })
      .set('X-Forwarded-For', '203.0.113.20')
      .expect(429);

    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('rate-limits expense reversals independently from expense creation', async () => {
    for (let index = 0; index < 10; index += 1) {
      await postExpense({
        id: `REV-${index}`,
        payerId: 'A',
        amountInCents: 100,
        beneficiaryIds: ['B'],
      }).expect(201);
    }

    for (let index = 0; index < 10; index += 1) {
      await reverseExpense(`REV-${index}`).expect(200);
    }

    const blocked = await reverseExpense('REV-10').expect(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('returns 429 after the global read limit is exceeded', async () => {
    for (let index = 0; index < 60; index += 1) {
      await request(app.getHttpServer()).get('/ledger').expect(200);
    }

    const blocked = await request(app.getHttpServer())
      .get('/ledger')
      .expect(429);

    expect(blocked.headers['retry-after']).toBeDefined();
  });

  describe('Reading the ledger', () => {
    it('lists the fixed participants with zero balances in a new ledger', async () => {
      const ledger = await readLedger();

      expect(ledger.participants).toHaveLength(3);
      expect(ledger.participants).toEqual(
        expect.arrayContaining([
          { id: 'A', name: 'Alex' },
          { id: 'B', name: 'Ben' },
          { id: 'C', name: 'Chris' },
        ]),
      );
      expect(ledger.expenses).toEqual([]);
      expectBalances(ledger, 0, 0, 0);
    });
  });

  describe('Recording and splitting expenses', () => {
    it('keeps the split the same across beneficiary orders when the payer is outside the split', async () => {
      const shares = [
        { participantId: 'B', amountInCents: 51 },
        { participantId: 'C', amountInCents: 50 },
      ];
      const first = await postExpense({
        id: 'E1',
        payerId: 'A',
        amountInCents: 101,
        beneficiaryIds: ['C', 'B'],
      }).expect(201);
      expect(first.body).toMatchObject({ shares });
      expectBalances(await readLedger(), 101, -51, -50);

      const second = await postExpense({
        id: 'E2',
        payerId: 'A',
        amountInCents: 101,
        beneficiaryIds: ['B', 'C'],
      }).expect(201);
      expect(second.body).toMatchObject({ shares });
      expectBalances(await readLedger(), 202, -102, -100);
    });

    it.each([
      { amountInCents: 1, shares: [1, 0, 0] },
      {
        amountInCents: Number.MAX_SAFE_INTEGER,
        shares: [
          3_002_399_751_580_331, 3_002_399_751_580_330, 3_002_399_751_580_330,
        ],
      },
    ])(
      'splits the boundary amount $amountInCents exactly',
      async ({ amountInCents, shares }) => {
        const created = await postExpense({
          ...firstExpense,
          amountInCents,
        }).expect(201);

        expect(created.body).toMatchObject({
          amountInCents,
          shares: ['A', 'B', 'C'].map((participantId, index) => ({
            participantId,
            amountInCents: shares[index],
          })),
        });
        const [a, b, c] = shares;
        expectBalances(await readLedger(), amountInCents - a, 0 - b, 0 - c);
      },
    );
  });

  describe('Rejecting invalid expense registrations', () => {
    const invalidCases: {
      name: string;
      changes: Record<string, unknown>;
      message: string | string[];
    }[] = [
      {
        name: 'missing ID',
        changes: { id: undefined },
        message: ['Expense ID is required and must be a string.'],
      },
      {
        name: 'non-string ID',
        changes: { id: 2 },
        message: ['Expense ID is required and must be a string.'],
      },
      {
        name: 'non-string payer ID',
        changes: { payerId: 2 },
        message: ['Payer ID must be a string.'],
      },
      {
        name: 'string amount',
        changes: { amountInCents: '60' },
        message: ['Amount must be a number.'],
      },
      {
        name: 'beneficiaries sent as a string',
        changes: { beneficiaryIds: 'A' },
        message: ['Beneficiaries must be provided as a list.'],
      },
      {
        name: 'non-string beneficiary ID',
        changes: { beneficiaryIds: ['A', 2] },
        message: ['Beneficiary IDs must be strings.'],
      },
      ...[
        { name: 'zero amount', amountInCents: 0 },
        { name: 'negative amount', amountInCents: -1 },
        { name: 'fractional amount', amountInCents: 1.5 },
        {
          name: 'unsafe amount',
          amountInCents: Number.MAX_SAFE_INTEGER + 1,
        },
      ].map(({ name, amountInCents }) => ({
        name,
        changes: { amountInCents },
        message: [
          'Enter a positive whole number of cents within the supported range.',
        ],
      })),
      {
        name: 'empty beneficiary list',
        changes: { beneficiaryIds: [] },
        message: ['Select at least one beneficiary.'],
      },
      {
        name: 'unknown payer',
        changes: { payerId: 'X' },
        message: 'Unknown payer.',
      },
      {
        name: 'unknown beneficiary',
        changes: { beneficiaryIds: ['A', 'X'] },
        message: 'Unknown beneficiary.',
      },
      {
        name: 'duplicate beneficiary',
        changes: { beneficiaryIds: ['A', 'A'] },
        message: ['Select each beneficiary only once.'],
      },
    ];

    it.each(invalidCases)(
      'rejects $name without changing the ledger or reserving the ID',
      async ({ changes, message }) => {
        await postExpense(firstExpense).expect(201);
        const before = await readLedger();

        const rejected = await postExpense({
          ...secondExpense,
          ...changes,
        }).expect(400);
        expect(rejected.body).toMatchObject({
          statusCode: 400,
          code: Array.isArray(message) ? 'validation_error' : 'bad_request',
          message,
        });
        expect(await readLedger()).toEqual(before);

        const created = await postExpense(secondExpense).expect(201);
        expect(created.body).toMatchObject({ id: 'E2' });
        const after = await readLedger();
        expect(after.expenses).toHaveLength(2);
        expect(after.expenses.find(({ id }) => id === 'E2')).toBeDefined();
        expectBalances(after, 36, 27, -63);
      },
    );
  });

  describe('Validating expense IDs', () => {
    // A rejected ID must leave existing history and balances intact.
    it.each([
      {
        name: 'a whitespace-only ID',
        id: ' \t\n ',
        message: 'Expense ID is required.',
      },
      ...[
        { name: 'the current-path ID after trimming', id: ' . ' },
        { name: 'the parent-path ID after trimming', id: ' .. ' },
        { name: 'an ID with an accented letter', id: 'café' },
        { name: 'an ID with a path separator', id: 'coffee/1' },
        { name: 'an ID with an internal space', id: 'coffee 1' },
        { name: 'an ID starting with a hyphen', id: '-E1' },
        { name: 'an ID starting with an underscore', id: '_E1' },
        { name: 'an ID with a lone surrogate', id: '\ud800' },
      ].map((entry) => ({ ...entry, message: invalidIdMessage })),
    ])('rejects $name without changing the ledger', async ({ id, message }) => {
      await postExpense(firstExpense).expect(201);
      const before = await readLedger();

      const rejected = await postExpense({ ...secondExpense, id }).expect(400);
      expect(rejected.body).toMatchObject({ message: [message] });
      expect(await readLedger()).toEqual(before);
    });

    // Measure the cleaned ID and verify that both allowed separators survive reversal.
    it('accepts 10 ID characters and rejects 11 in creation and reversal', async () => {
      const id = '1-trip_012';

      const created = await postExpense({
        ...firstExpense,
        id: ` ${id} `,
      }).expect(201);
      expect(created.body).toMatchObject({ id });
      const before = await readLedger();

      const rejected = await postExpense({
        ...secondExpense,
        id: `${id}x`,
      }).expect(400);
      expect(rejected.body).toMatchObject({
        message: [invalidIdMessage],
      });
      expect(await readLedger()).toEqual(before);

      const invalidReversal = await reverseExpense(`${id}x`).expect(400);
      expect(invalidReversal.body).toMatchObject({
        message: [invalidIdMessage],
      });
      expect(await readLedger()).toEqual(before);

      await reverseExpense(id).expect(200);
      expectBalances(await readLedger(), 0, 0, 0);
    });
  });

  describe('Reversing expenses and retaining their IDs', () => {
    it('reproduces the official example and preserves the second expense after reversal', async () => {
      const first = await postExpense(firstExpense).expect(201);
      expect(first.body).toMatchObject({ id: 'E1', shares: firstShares });
      expectBalances(await readLedger(), 66, -33, -33);

      await postExpense(secondExpense).expect(201);
      expectBalances(await readLedger(), 36, 27, -63);

      const reversal = await reverseExpense('E1').expect(200);
      expect(reversal.body).toEqual({ status: 'reversed' });
      const reversed = await readLedger();
      expectBalances(reversed, -30, 60, -30);
      expect(reversed.expenses).toHaveLength(2);
      expect(reversed.expenses.find(({ id }) => id === 'E1')).toMatchObject({
        status: 'reversed',
        shares: firstShares,
      });
      expect(reversed.expenses.find(({ id }) => id === 'E2')).toMatchObject({
        status: 'active',
        shares: [
          { participantId: 'A', amountInCents: 30 },
          { participantId: 'C', amountInCents: 30 },
        ],
      });

      const repeated = await reverseExpense('E1').expect(200);
      expect(repeated.body).toMatchObject({ status: 'already_reversed' });
      expect(await readLedger()).toEqual(reversed);
    });

    it('returns 404 for an unknown reversal ID and preserves the ledger', async () => {
      await postExpense(firstExpense).expect(201);
      const before = await readLedger();

      const missing = await reverseExpense('unknown').expect(404);
      expect(missing.body).toMatchObject({
        statusCode: 404,
        code: 'expense_not_found',
        message: 'Expense not found.',
      });

      expect(await readLedger()).toEqual(before);
    });

    // Creation, duplicate checks, and reversal must agree on the trimmed ID.
    it('rejects trimmed ID reuse while an expense is active and after it is reversed', async () => {
      const id = firstExpense.id;
      const created = await postExpense({
        ...firstExpense,
        id: ` \t${id} `,
      }).expect(201);
      expect(created.body).toMatchObject({ id });
      const active = await readLedger();
      expect(active.expenses).toMatchObject([{ id, status: 'active' }]);

      const conflict = await postExpense({ ...secondExpense, id }).expect(409);
      expect(conflict.body).toMatchObject({
        statusCode: 409,
        code: 'conflict',
        message: 'An expense with this ID already exists.',
      });
      expect(await readLedger()).toEqual(active);

      const reversal = await reverseExpense(` ${id}\t `).expect(200);
      expect(reversal.body).toEqual({ status: 'reversed' });
      const reversed = await readLedger();
      expectBalances(reversed, 0, 0, 0);

      await postExpense({ ...secondExpense, id: ` ${id} ` }).expect(409);
      expect(await readLedger()).toEqual(reversed);
    });

    // A path parameter goes through the same format check as a posted ID.
    it.each([
      { name: 'a blank ID', id: ' \t ', message: 'Expense ID is required.' },
      {
        name: 'an ID with a path separator',
        id: 'E1/extra',
        message: invalidIdMessage,
      },
    ])(
      'rejects $name in reversal without changing the ledger',
      async ({ id, message }) => {
        await postExpense(firstExpense).expect(201);
        const before = await readLedger();

        const reversal = await reverseExpense(id).expect(400);
        expect(reversal.body).toMatchObject({ message: [message] });
        expect(await readLedger()).toEqual(before);
      },
    );

    // A single letter is valid, and its case still determines the lookup key.
    it('keeps one-character IDs that differ only by case distinct', async () => {
      await postExpense({ ...firstExpense, id: 'E' }).expect(201);
      await postExpense({ ...secondExpense, id: 'e' }).expect(201);

      await reverseExpense('e').expect(200);

      const ledger = await readLedger();
      expect(ledger.expenses).toMatchObject([
        { id: 'E', status: 'active' },
        { id: 'e', status: 'reversed' },
      ]);
      expectBalances(ledger, 66, -33, -33);
    });
  });
});
