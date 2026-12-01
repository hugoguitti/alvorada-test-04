import { Transform, type TransformFnParams } from 'class-transformer';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

const expenseIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,9}$/;

function trimExpenseId({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ExpenseIdDto {
  @Transform(trimExpenseId, { toClassOnly: true })
  @Matches(expenseIdPattern, {
    message:
      'Use 1 to 10 characters (A-Z, a-z, 0-9, hyphens, or underscores). Start with a letter or digit.',
  })
  @IsNotEmpty({ message: 'Expense ID is required.' })
  @IsString({ message: 'Expense ID is required and must be a string.' })
  id: string;
}
