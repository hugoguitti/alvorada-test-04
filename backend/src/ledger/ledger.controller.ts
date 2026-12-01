import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { ExpenseIdDto } from './dto/expense-id.dto.js';
import { LedgerService } from './ledger.service.js';

@Controller()
export class LedgerController {
  constructor(private readonly ledger: LedgerService) {}

  @Get('ledger')
  getLedger() {
    return this.ledger.getLedger();
  }

  @Post('expenses')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  recordExpense(
    @Body(
      new ValidationPipe({
        expectedType: CreateExpenseDto,
        transform: true,
        whitelist: true,
        stopAtFirstError: true,
      }),
    )
    input: CreateExpenseDto,
  ) {
    return this.ledger.recordExpense(input);
  }

  @Post('expenses/:id/reversal')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  reverseExpense(
    @Param(
      new ValidationPipe({
        expectedType: ExpenseIdDto,
        transform: true,
        whitelist: true,
        stopAtFirstError: true,
      }),
    )
    params: ExpenseIdDto,
  ) {
    return this.ledger.reverseExpense(params.id);
  }
}
