import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { NumberingService } from '../accounting/numbering.service';
import { UpdateNumberingDto } from '../accounting/dto/accounting.dto';
import { NotFoundException } from '@nestjs/common';

@ApiTags('settings')
@ApiBearerAuth()
@Controller({ path: 'settings', version: '1' })
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
  ) {}

  @Get('accounting-policy')
  async getPolicy() {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.accounting_policy.findFirst({
      where: { company_id: companyId },
      orderBy: { version: 'desc' },
    });
  }

  @Put('accounting-policy')
  @RequirePermissions('settings:accounting')
  async updatePolicy(@Body() body: Record<string, unknown>) {
    const companyId = this.tenant.requireCompanyId();
    const policy = await this.prisma.accounting_policy.findFirst({ where: { company_id: companyId } });
    if (!policy) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Policy tidak ditemukan' });
    if (policy.locked_after_tx) {
      throw new NotFoundException({ code: 'LOCKED', message: 'Policy terkunci setelah transaksi pertama' });
    }
    const allowed = [
      'basis', 'inventory_method', 'depreciation_method', 'revenue_policy', 'rounding',
      'week_start', 'auto_post_invoice', 'allow_negative_stock', 'partial_allocation',
      'reversal_approval', 'cogs_at', 'ppn_default', 'ppn_self_borne', 'fiscal_year_start',
    ];
    const data = Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k)));
    return this.prisma.accounting_policy.update({ where: { id: policy.id }, data });
  }

  @Get('subscription')
  async subscription() {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const [tenant, users, docsThisMonth] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId } }),
      this.prisma.company_membership.count({ where: { company_id: companyId, deleted_at: null } }),
      (async () => {
        const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const counts = await Promise.all([
          this.prisma.sales_invoice.count({ where: { company_id: companyId, created_at: { gte: start } } }),
          this.prisma.purchase_invoice.count({ where: { company_id: companyId, created_at: { gte: start } } }),
          this.prisma.expense.count({ where: { company_id: companyId, created_at: { gte: start } } }),
          this.prisma.journal_entry.count({ where: { company_id: companyId, created_at: { gte: start } } }),
        ]);
        return counts.reduce((a, b) => a + b, 0);
      })(),
    ]);
    const plan = tenant?.plan ?? 'trial';
    const plans: Record<string, { users: number | null; docs: number | null; price: number | null }> = {
      starter: { users: 1, docs: 100, price: 99000 },
      pro: { users: 10, docs: null, price: 299000 },
      enterprise: { users: null, docs: null, price: null },
      trial: { users: 3, docs: 500, price: 0 },
    };
    const limits = plans[plan] ?? plans.trial;
    const next = new Date();
    next.setMonth(next.getMonth() + 1, 1);
    next.setHours(0, 0, 0, 0);
    return {
      plan,
      price_monthly: limits.price,
      users,
      users_max: limits.users,
      docs_this_month: docsThisMonth,
      docs_max: limits.docs,
      storage_gb: null,
      storage_max_gb: 10,
      next_billing: next.toISOString(),
      invoices: [],
    };
  }

  @Get('numbering')
  getNumbering() {
    return this.numbering.list(this.tenant.requireCompanyId());
  }

  @Put('numbering/:docType')
  @RequirePermissions('settings:company')
  updateNumbering(@Param('docType') docType: string, @Body() dto: UpdateNumberingDto) {
    return this.numbering.update(this.tenant.requireCompanyId(), docType, dto);
  }
}
