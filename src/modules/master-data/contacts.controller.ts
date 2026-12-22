import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { NumberingService } from '../accounting/numbering.service';
import { CreateContactDto, UpdateContactDto } from './dto/contacts.dto';

@ApiTags('contacts')
@ApiBearerAuth()
@Controller({ path: 'contacts', version: '1' })
export class ContactsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
  ) {}

  /** List contacts — ?type=customer|supplier filters by role flag. */
  @Get()
  async list(@Query() q: PaginationQuery, @Query('type') type?: string, @Query('status') status?: string) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      deleted_at: null,
      ...(type === 'customer' ? { is_customer: true } : {}),
      ...(type === 'supplier' ? { is_supplier: true } : {}),
      ...(type === 'other' ? { is_customer: false, is_supplier: false } : {}),
      ...(status === 'inactive' ? { is_active: false } : status ? { is_active: true } : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' as const } },
              { code: { contains: q.search, mode: 'insensitive' as const } },
              { email: { contains: q.search, mode: 'insensitive' as const } },
              { npwp: { contains: q.search } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.contact.count({ where }),
    ]);
    // Total transaksi per kontak (untuk kolom TOTAL TRANSAKSI di list).
    const ids = data.map((c) => c.id);
    const [sales, purchases, payablesOut] = await Promise.all([
      this.prisma.sales_invoice.groupBy({
        by: ['customer_id'],
        where: { company_id: companyId, customer_id: { in: ids }, status: { in: ['posted', 'partial', 'paid'] } },
        _sum: { total: true },
      }),
      this.prisma.purchase_invoice.groupBy({
        by: ['supplier_id'],
        where: { company_id: companyId, supplier_id: { in: ids }, status: { in: ['posted', 'partial', 'paid'] } },
        _sum: { total: true },
      }),
      this.prisma.payable.groupBy({
        by: ['supplier_id'],
        where: { company_id: companyId, supplier_id: { in: ids }, outstanding: { gt: 0 } },
        _sum: { outstanding: true },
      }),
    ]);
    const salesMap = new Map(sales.map((s) => [s.customer_id, s._sum.total ?? 0]));
    const purchMap = new Map(purchases.map((p) => [p.supplier_id, p._sum.total ?? 0]));
    const apMap = new Map(payablesOut.map((p) => [p.supplier_id, p._sum?.outstanding ?? 0]));
    const [cCount, sCount, oCount] = await Promise.all([
      this.prisma.contact.count({ where: { company_id: companyId, deleted_at: null, is_customer: true } }),
      this.prisma.contact.count({ where: { company_id: companyId, deleted_at: null, is_supplier: true } }),
      this.prisma.contact.count({ where: { company_id: companyId, deleted_at: null, is_customer: false, is_supplier: false } }),
    ]);
    return {
      data: data.map((c) => ({
        ...c,
        total_transaksi: Number(salesMap.get(c.id) ?? 0) + Number(purchMap.get(c.id) ?? 0),
        ap_outstanding: Number(apMap.get(c.id) ?? 0),
      })),
      meta: pageMeta(total, q.page!, q.limit!),
      type_counts: { customer: cCount, supplier: sCount, other: oCount },
    };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const companyId = this.tenant.requireCompanyId();
    const contact = await this.prisma.contact.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: {
        receivables: { where: { outstanding: { gt: 0 } }, select: { outstanding: true } },
        payables: { where: { outstanding: { gt: 0 } }, select: { outstanding: true } },
      },
    });
    if (!contact) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Kontak tidak ditemukan' });
    const { receivables, payables, ...rest } = contact;
    // Agregat + riwayat transaksi untuk halaman detail pelanggan/pemasok.
    const [invAgg, payAgg, billAgg, spayAgg, invoices, payments, bills, spayments] = await Promise.all([
      this.prisma.sales_invoice.aggregate({
        where: { company_id: companyId, customer_id: id, status: { in: ['posted', 'partial', 'paid'] } },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.customer_payment.aggregate({
        where: { company_id: companyId, customer_id: id, status: 'confirmed' },
        _count: { _all: true },
      }),
      this.prisma.purchase_invoice.aggregate({
        where: { company_id: companyId, supplier_id: id, status: { in: ['posted', 'partial', 'paid'] } },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.supplier_payment.aggregate({
        where: { company_id: companyId, supplier_id: id, status: 'confirmed' },
        _count: { _all: true },
      }),
      this.prisma.sales_invoice.findMany({
        where: { company_id: companyId, customer_id: id },
        select: { id: true, doc_no: true, invoice_date: true, due_date: true, total: true, status: true, outstanding: true },
        orderBy: { invoice_date: 'desc' },
        take: 15,
      }),
      this.prisma.customer_payment.findMany({
        where: { company_id: companyId, customer_id: id },
        select: { id: true, doc_no: true, payment_date: true, amount: true, status: true },
        orderBy: { payment_date: 'desc' },
        take: 15,
      }),
      this.prisma.purchase_invoice.findMany({
        where: { company_id: companyId, supplier_id: id },
        select: { id: true, doc_no: true, invoice_date: true, due_date: true, total: true, status: true, outstanding: true },
        orderBy: { invoice_date: 'desc' },
        take: 15,
      }),
      this.prisma.supplier_payment.findMany({
        where: { company_id: companyId, supplier_id: id },
        select: { id: true, doc_no: true, payment_date: true, amount: true, status: true },
        orderBy: { payment_date: 'desc' },
        take: 15,
      }),
    ]);
    const transactions = [
      ...bills.map((b) => ({
        kind: 'bill' as const,
        id: b.id,
        doc_no: b.doc_no,
        date: b.invoice_date,
        due_date: b.due_date,
        amount: b.total,
        outstanding: b.outstanding,
        status: b.status,
      })),
      ...spayments.map((p) => ({
        kind: 'payment' as const,
        id: p.id,
        doc_no: p.doc_no,
        date: p.payment_date,
        due_date: null,
        amount: p.amount,
        outstanding: null,
        status: p.status,
      })),
      ...invoices.map((i) => ({
        kind: 'invoice' as const,
        id: i.id,
        doc_no: i.doc_no,
        date: i.invoice_date,
        due_date: i.due_date,
        amount: i.total,
        outstanding: i.outstanding,
        status: i.status,
      })),
      ...payments.map((p) => ({
        kind: 'payment' as const,
        id: p.id,
        doc_no: p.doc_no,
        date: p.payment_date,
        due_date: null,
        amount: p.amount,
        outstanding: null,
        status: p.status,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 15);
    return {
      ...rest,
      ar_outstanding: receivables.reduce((a, r) => a + Number(r.outstanding), 0),
      ap_outstanding: payables.reduce((a, r) => a + Number(r.outstanding), 0),
      invoice_count: invAgg._count._all,
      payment_count: payAgg._count._all,
      bill_count: billAgg._count._all,
      supplier_payment_count: spayAgg._count._all,
      total_transaksi: Number(invAgg._sum.total ?? 0) + Number(billAgg._sum.total ?? 0),
      transactions,
    };
  }

  @Post()
  @RequirePermissions('contacts:write')
  async create(@Body() dto: CreateContactDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    if (!dto.is_customer && !dto.is_supplier) {
      throw new BadRequestException({ code: 'NO_ROLE', message: 'Kontak harus customer dan/atau supplier' });
    }
    const code = dto.code ?? (await this.numbering.next(this.prisma as never, companyId, tenantId, 'contact'));
    return this.prisma.contact.create({
      data: { ...dto, code, tenant_id: tenantId, company_id: companyId },
    });
  }

  @Patch(':id')
  @RequirePermissions('contacts:write')
  async update(@Param('id') id: string, @Body() dto: UpdateContactDto) {
    const companyId = this.tenant.requireCompanyId();
    const contact = await this.prisma.contact.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!contact) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Kontak tidak ditemukan' });
    return this.prisma.contact.update({ where: { id }, data: dto });
  }

  /** Soft delete — blocked when the contact has transactions. */
  @Delete(':id')
  @RequirePermissions('contacts:write')
  async remove(@Param('id') id: string) {
    const companyId = this.tenant.requireCompanyId();
    const contact = await this.prisma.contact.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!contact) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Kontak tidak ditemukan' });
    const [inv, bill] = await Promise.all([
      this.prisma.sales_invoice.count({ where: { customer_id: id } }),
      this.prisma.purchase_invoice.count({ where: { supplier_id: id } }),
    ]);
    if (inv + bill > 0) {
      throw new BadRequestException({
        code: 'HAS_TRANSACTIONS',
        message: 'Kontak memiliki transaksi — nonaktifkan saja',
      });
    }
    return this.prisma.contact.update({ where: { id }, data: { deleted_at: new Date() } });
  }
}
