import { splitExpense } from './expense-split.js';

describe('Splitting expenses in whole cents', () => {
  it('divides an exact amount equally', () => {
    expect(splitExpense(120, ['C', 'B', 'A'])).toEqual([
      { participantId: 'A', amountInCents: 40 },
      { participantId: 'B', amountInCents: 40 },
      { participantId: 'C', amountInCents: 40 },
    ]);
  });

  it('assigns leftover cents by ascending ID regardless of input order', () => {
    const expected = [
      { participantId: 'A', amountInCents: 34 },
      { participantId: 'B', amountInCents: 34 },
      { participantId: 'C', amountInCents: 33 },
    ];

    expect(splitExpense(101, ['C', 'A', 'B'])).toEqual(expected);
    expect(splitExpense(101, ['B', 'C', 'A'])).toEqual(expected);
  });

  it('assigns the full amount to a single beneficiary', () => {
    expect(splitExpense(101, ['B'])).toEqual([
      { participantId: 'B', amountInCents: 101 },
    ]);
  });

  it('keeps zero-cent shares when there are more beneficiaries than cents', () => {
    expect(splitExpense(1, ['C', 'B', 'A'])).toEqual([
      { participantId: 'A', amountInCents: 1 },
      { participantId: 'B', amountInCents: 0 },
      { participantId: 'C', amountInCents: 0 },
    ]);
  });
});
