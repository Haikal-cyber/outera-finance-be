import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CashBankController } from './cash-bank.controller';
import { CashBankService } from './cash-bank.service';

@Module({
  imports: [AccountingModule],
  controllers: [CashBankController],
  providers: [CashBankService],
})
export class CashBankModule {}
