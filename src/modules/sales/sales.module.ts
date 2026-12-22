import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesInvoicesController } from './sales-invoices.controller';
import { SalesInvoicesService } from './sales-invoices.service';
import { SalesQuotesController } from './sales-quotes.controller';
import { SalesQuotesService } from './sales-quotes.service';
import { SalesOrdersController } from './sales-orders.controller';
import { SalesOrdersService } from './sales-orders.service';

@Module({
  imports: [AccountingModule, InventoryModule],
  controllers: [SalesInvoicesController, SalesQuotesController, SalesOrdersController],
  providers: [SalesInvoicesService, SalesQuotesService, SalesOrdersService],
})
export class SalesModule {}
