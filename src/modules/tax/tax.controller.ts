import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { AddTaxRateDto, CreateTaxCodeDto } from './dto/tax.dto';
import { NotFoundException } from '@nestjs/common';

@ApiTags('tax')
@ApiBearerAuth()
@Controller({ version: '1' })
export class TaxController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get('tax-codes')
  listCodes() {
    const tenantId = this.tenant.tenantId;
    return this.prisma.tax_code.findMany({
      where: { tenant_id: tenantId ?? undefined, deleted_at: null },
      include: { rates: { orderBy: { effective_from: 'desc' } } },
      orderBy: { code: 'asc' },
    });
  }

  @Post('tax-codes')
  @RequirePermissions('tax:write')
  createCode(@Body() dto: CreateTaxCodeDto) {
    const tenantId = this.tenant.tenantId!;
    return this.prisma.tax_code.create({
      data: {
        tenant_id: tenantId,
        code: dto.code,
        name: dto.name,
        type: dto.type,
        direction: dto.direction,
        gl_account_id: dto.gl_account_id,
        rates: dto.rate !== undefined
          ? {
              create: {
                tenant_id: tenantId,
                rate: dto.rate,
                inclusive: dto.inclusive ?? false,
                effective_from: dto.effective_from ? new Date(dto.effective_from) : new Date(Date.UTC(2000, 0, 1)),
              },
            }
          : undefined,
      },
      include: { rates: true },
    });
  }

  /** Tax configuration (Settings / Tax Config screen). */
  @Get('tax/config')
  async getConfig() {
    const companyId = this.tenant.requireCompanyId();
    let config = await this.prisma.tax_config.findUnique({ where: { company_id: companyId } });
    if (!config) {
      const company = await this.prisma.company.findUnique({ where: { id: companyId } });
      config = await this.prisma.tax_config.create({
        data: {
          tenant_id: this.tenant.tenantId!,
          company_id: companyId,
          pkp_status: company?.pkp_status ?? true,
        },
      });
    }
    return config;
  }

  @Put('tax/config')
  @RequirePermissions('tax:write')
  async updateConfig(@Body() body: Record<string, unknown>) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const allowed = [
      'pkp_status', 'ppn_rate', 'ppn_lm_rate', 'ppn_self_borne', 'pph23_rate',
      'pph42_rate', 'pph21_threshold', 'efaktur_npwp', 'faktur_series',
      'spt_due_day', 'efaktur_integration',
    ];
    const data = Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k)));
    const config = await this.prisma.tax_config.upsert({
      where: { company_id: companyId },
      update: data,
      create: { tenant_id: tenantId, company_id: companyId, ...data },
    });
    if (typeof body.pkp_status === 'boolean') {
      await this.prisma.company.update({ where: { id: companyId }, data: { pkp_status: body.pkp_status } });
    }
    return config;
  }

  @Post('tax-codes/:id/rates')
  @RequirePermissions('tax:write')
  addRate(@Param('id') id: string, @Body() dto: AddTaxRateDto) {
    const tenantId = this.tenant.tenantId!;
    return this.prisma.tax_rate.create({
      data: {
        tenant_id: tenantId,
        tax_code_id: id,
        rate: dto.rate,
        inclusive: dto.inclusive ?? false,
        effective_from: new Date(dto.effective_from),
        effective_to: dto.effective_to ? new Date(dto.effective_to) : null,
      },
    });
  }

  @Patch('tax-codes/:id')
  @RequirePermissions('tax:write')
  async updateCode(@Param('id') id: string, @Body() body: { is_active?: boolean; name?: string }) {
    const tenantId = this.tenant.tenantId!;
    const code = await this.prisma.tax_code.findFirst({ where: { id, tenant_id: tenantId } });
    if (!code) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Kode pajak tidak ditemukan' });
    return this.prisma.tax_code.update({ where: { id }, data: body });
  }

  /** Tax transactions list (screen SCR-TAX-001). */
  @Get('tax-transactions')
  async transactions(
    @Query() q: PaginationQuery,
    @Query('direction') direction?: string,
    @Query('type') type?: string,
    @Query('tax_code_id') taxCodeId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(direction ? { direction } : {}),
      ...(taxCodeId ? { tax_code_id: taxCodeId } : {}),
      ...(type ? { tax_code: { type } } : {}),
      ...(from || to
        ? { doc_date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
        : {}),
    };
    const [data, _total, _ppnOut, _ppnIn, _pphWht] = await Promise.all([
      this.prisma.tax_transaction_line.findMany({
        where,
        include: { tax_code: { select: { code: true, name: true, type: true } } },
        orderBy: { doc_date: 'desc' },
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.tax_transaction_line.count({ where }),
      this.prisma.tax_transaction_line.aggregate({
        where: { ...where, direction: 'out' },
        _sum: { tax_amount: true },
      }),
      this.prisma.tax_transaction_line.aggregate({
        where: { ...where, direction: 'in' },
        _sum: { tax_amount: true },
      }),
      this.prisma.tax_transaction_line.aggregate({
        where: { ...where, tax_code: { type: 'PPH_WHT' } },
        _sum: { tax_amount: true },
      }),
    ]);
    const [rows, total, ppnOut, ppnIn, pphWht] = [data, _total, _ppnOut, _ppnIn, _pphWht];

    // Resolve doc_no + contact + status per doc_type
    const invIds = rows.filter((r) => r.doc_type === 'sales_invoice').map((r) => r.doc_id);
    const billIds = rows.filter((r) => r.doc_type === 'purchase_invoice').map((r) => r.doc_id);
    const expIds = rows.filter((r) => r.doc_type === 'expense').map((r) => r.doc_id);
    const [invs, bills, exps] = await Promise.all([
      this.prisma.sales_invoice.findMany({
        where: { id: { in: invIds } },
        select: { id: true, doc_no: true, status: true, customer: { select: { name: true } } },
      }),
      this.prisma.purchase_invoice.findMany({
        where: { id: { in: billIds } },
        select: { id: true, doc_no: true, status: true, supplier: { select: { name: true } } },
      }),
      this.prisma.expense.findMany({
        where: { id: { in: expIds } },
        select: { id: true, doc_no: true, status: true, payee: true },
      }),
    ]);
    const docMap = new Map<string, { doc_no: string; contact: string | null; status: string }>();
    for (const i of invs) docMap.set(i.id, { doc_no: i.doc_no, contact: i.customer?.name ?? null, status: i.status });
    for (const b of bills) docMap.set(b.id, { doc_no: b.doc_no, contact: b.supplier?.name ?? null, status: b.status });
    for (const e of exps) docMap.set(e.id, { doc_no: e.doc_no, contact: e.payee ?? null, status: e.status });

    return {
      data: rows.map((r) => ({
        ...r,
        doc_no: docMap.get(r.doc_id)?.doc_no ?? '—',
        contact: docMap.get(r.doc_id)?.contact ?? null,
        doc_status: docMap.get(r.doc_id)?.status ?? null,
      })),
      meta: pageMeta(total, q.page!, q.limit!),
      summary: {
        ppn_keluaran: ppnOut._sum.tax_amount ?? 0,
        ppn_masukan: ppnIn._sum.tax_amount ?? 0,
        pph_terpotong: pphWht._sum.tax_amount ?? 0,
      },
    };
  }
}
