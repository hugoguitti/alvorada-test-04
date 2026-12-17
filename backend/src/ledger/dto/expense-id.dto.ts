import { Transform, type TransformFnParams } from 'class-transformer';
import { IsString } from 'class-validator';

function trimExpenseId({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ExpenseIdDto {
  @Transform(trimExpenseId, { toClassOnly: true })
  @IsString({ message: 'Expense ID is required and must be a string.' })
  id: string;
}
