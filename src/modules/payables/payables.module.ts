import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { PayablesController, SupplierPaymentsController } from './payables.controller';
import { SupplierPaymentsService } from './supplier-payments.service';

@Module({
  imports: [AccountingModule],
  controllers: [SupplierPaymentsController, PayablesController],
  providers: [SupplierPaymentsService],
})
export class PayablesModule {}
