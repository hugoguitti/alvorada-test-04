import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNumber,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ExpenseIdDto } from './expense-id.dto.js';

const invalidAmountMessage =
  'Enter a positive whole number of cents within the supported range.';

export class CreateExpenseDto extends ExpenseIdDto {
  @IsString({ message: 'Payer ID must be a string.' })
  payerId: string;

  @Max(Number.MAX_SAFE_INTEGER, { message: invalidAmountMessage })
  @Min(1, { message: invalidAmountMessage })
  @IsInt({ message: invalidAmountMessage })
  @IsNumber({}, { message: 'Amount must be a number.' })
  amountInCents: number;

  @ArrayUnique({ message: 'Select each beneficiary only once.' })
  @ArrayNotEmpty({ message: 'Select at least one beneficiary.' })
  @IsString({
    each: true,
    message: 'Beneficiary IDs must be strings.',
  })
  @IsArray({ message: 'Beneficiaries must be provided as a list.' })
  beneficiaryIds: string[];
}
