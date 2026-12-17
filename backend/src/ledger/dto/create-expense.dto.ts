import { IsArray, IsNumber, IsString } from 'class-validator';
import { ExpenseIdDto } from './expense-id.dto.js';

export class CreateExpenseDto extends ExpenseIdDto {
  @IsString({ message: 'Payer ID must be a string.' })
  payerId: string;

  @IsNumber({}, { message: 'Amount must be a number.' })
  amountInCents: number;

  @IsString({
    each: true,
    message: 'Beneficiary IDs must be strings.',
  })
  @IsArray({ message: 'Beneficiaries must be provided as a list.' })
  beneficiaryIds: string[];
}
