import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CustomerPaymentsController, CustomersController, ReceivablesController } from './receivables.controller';
import { CustomerPaymentsService } from './customer-payments.service';
import { StatementsService } from './statements.service';

@Module({
  imports: [AccountingModule],
  controllers: [CustomerPaymentsController, ReceivablesController, CustomersController],
  providers: [CustomerPaymentsService, StatementsService],
})
export class ReceivablesModule {}
