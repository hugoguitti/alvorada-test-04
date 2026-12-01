export interface ExpenseShare {
  participantId: string;
  amountInCents: number;
}

export interface Expense {
  id: string;
  payerId: string;
  amountInCents: number;
  shares: ExpenseShare[];
  status: 'active' | 'reversed';
}
