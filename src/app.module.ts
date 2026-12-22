import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ClsModule } from 'nestjs-cls';
import { PrismaModule } from './common/prisma/prisma.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { TenantGuard } from './common/tenant/tenant.guard';
import { PermissionsGuard } from './common/auth/permissions.guard';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor';
import { IamModule } from './modules/iam/iam.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';
import { MasterDataModule } from './modules/master-data/master-data.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { SalesModule } from './modules/sales/sales.module';
import { ReceivablesModule } from './modules/receivables/receivables.module';
import { PurchasingModule } from './modules/purchasing/purchasing.module';
import { PayablesModule } from './modules/payables/payables.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { CashBankModule } from './modules/cash-bank/cash-bank.module';
import { ReportsModule } from './modules/reports/reports.module';
import { TaxModule } from './modules/tax/tax.module';
import { SettingsModule } from './modules/settings/settings.module';
import { AttachmentsModule } from './modules/attachments/attachments.module';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ClsModule.forRoot({ global: true, middleware: { mount: true } }),
    PrismaModule,
    IamModule,
    TenancyModule,
    MasterDataModule,
    AccountingModule,
    SalesModule,
    ReceivablesModule,
    PurchasingModule,
    PayablesModule,
    ExpensesModule,
    InventoryModule,
    CashBankModule,
    ReportsModule,
    TaxModule,
    SettingsModule,
    AuditModule,
    AttachmentsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
  ],
})
export class AppModule {}
