import { calculateBalances } from './balance-projection.js';

describe('Calculating participant balances', () => {
  const participants = [
    { id: 'C', name: 'Chris' },
    { id: 'A', name: 'Alex' },
    { id: 'B', name: 'Ben' },
  ];

  it('returns a zero balance for every participant in ID order', () => {
    expect(calculateBalances(participants, [])).toEqual([
      { participantId: 'A', balanceInCents: 0 },
      { participantId: 'B', balanceInCents: 0 },
      { participantId: 'C', balanceInCents: 0 },
    ]);
  });

  it('accumulates balances across a history with only active expenses', () => {
    const balances = calculateBalances(participants, [
      {
        id: 'E1',
        payerId: 'A',
        amountInCents: 101,
        status: 'active',
        shares: [
          { participantId: 'B', amountInCents: 51 },
          { participantId: 'C', amountInCents: 50 },
        ],
      },
      {
        id: 'E2',
        payerId: 'B',
        amountInCents: 120,
        status: 'active',
        shares: [
          { participantId: 'A', amountInCents: 60 },
          { participantId: 'B', amountInCents: 60 },
        ],
      },
      {
        id: 'E3',
        payerId: 'C',
        amountInCents: 25,
        status: 'active',
        shares: [{ participantId: 'A', amountInCents: 25 }],
      },
    ]);

    expect(balances).toEqual([
      { participantId: 'A', balanceInCents: 16 },
      { participantId: 'B', balanceInCents: 9 },
      { participantId: 'C', balanceInCents: -25 },
    ]);
  });

  it('combines credits and debits from active expenses and ignores reversed expenses', () => {
    const balances = calculateBalances(participants, [
      {
        id: 'E1',
        payerId: 'A',
        amountInCents: 80,
        status: 'active',
        shares: [
          { participantId: 'A', amountInCents: 40 },
          { participantId: 'B', amountInCents: 40 },
        ],
      },
      {
        id: 'E2',
        payerId: 'B',
        amountInCents: 30,
        status: 'active',
        shares: [{ participantId: 'A', amountInCents: 30 }],
      },
      {
        id: 'E3',
        payerId: 'C',
        amountInCents: 60,
        status: 'reversed',
        shares: [{ participantId: 'A', amountInCents: 60 }],
      },
    ]);

    expect(balances).toEqual([
      { participantId: 'A', balanceInCents: 10 },
      { participantId: 'B', balanceInCents: -10 },
      { participantId: 'C', balanceInCents: 0 },
    ]);
  });
});
