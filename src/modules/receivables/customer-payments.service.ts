import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { ACCOUNT_CODES } from '../accounting/coa-template';
import { NumberingService } from '../accounting/numbering.service';
import { PostingService } from '../accounting/posting.service';
import { CreatePaymentDto } from './dto/receivables.dto';

const DEDUCTION_LABELS: Record<string, string> = {
  admin_fee: 'Biaya admin',
  fx_diff: 'Selisih kurs',
  tax_withholding: 'Pajak dipotong',
  discount: 'Diskon pelunasan',
  other: 'Potongan',
};

/** Potongan pembayaran pelanggan = baris debit — kategori akun yang sah per jenis. */
const DEDUCTION_CATEGORIES: Record<string, string[]> = {
  admin_fee: ['EXPENSE', 'OTHER_EXPENSE'],
  fx_diff: ['EXPENSE', 'OTHER_EXPENSE'],
  tax_withholding: ['ASSET'], // pajak dibayar dimuka
  discount: ['REVENUE'], // kontra pendapatan (4-1300)
};

@Injectable()
export class CustomerPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
  ) {}

  async list(q: PaginationQuery, filters: { customer_id?: string; from?: string; to?: string; method?: string; status?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(filters.customer_id ? { customer_id: filters.customer_id } : {}),
      ...(filters.method ? { method: filters.method } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.from || filters.to
        ? { payment_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { customer: { name: { contains: q.search, mode: 'insensitive' as const } } }] }
        : {}),
    };
    const [data, total, aggregate, unallocatedCount, oldestReceivable] = await Promise.all([
      this.prisma.customer_payment.findMany({
        where,
        include: {
          customer: { select: { id: true, code: true, name: true } },
          cash_account: { select: { bank_name: true, account_no: true } },
          allocations: { include: { invoice: { select: { doc_no: true } } } },
        },
        orderBy: [{ payment_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.customer_payment.count({ where }),
      this.prisma.customer_payment.aggregate({
        where,
        _sum: { amount: true, unallocated: true },
      }),
      this.prisma.customer_payment.count({ where: { ...where, unallocated: { gt: 0 } } }),
      this.prisma.receivable.findFirst({
        where: { company_id: companyId, outstanding: { gt: 0 } },
        orderBy: { due_date: 'asc' },
        select: { due_date: true },
      }),
    ]);
    return {
      data,
      meta: pageMeta(total, q.page!, q.limit!),
      summary: {
        total_amount: aggregate._sum.amount ?? 0,
        total_unallocated: aggregate._sum.unallocated ?? 0,
        unallocated_count: unallocatedCount,
        oldest_receivable_due: oldestReceivable?.due_date ?? null,
      },
    };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const payment = await this.prisma.customer_payment.findFirst({
      where: { id, company_id: companyId },
      include: {
        customer: true,
        cash_account: { include: { account: { select: { code: true, name: true } } } },
        allocations: {
          include: { invoice: { select: { id: true, doc_no: true, invoice_date: true, due_date: true, total: true, status: true } } },
        },
        deductions: { include: { account: { select: { code: true, name: true } } } },
        journal_entry: { include: { lines: { include: { account: { select: { code: true, name: true } } } } } },
      },
    });
    if (!payment) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pembayaran tidak ditemukan' });
    return payment;
  }

  /**
   * Receive payment — created already confirmed (posted):
   *   Dr Kas/Bank (amount)
   *   Cr Piutang Usaha (Σ allocated)
   *   Cr Uang Muka Pelanggan (unallocated → advance)
   * Updates invoice outstanding/status + receivable subledger.
   */
  async create(dto: CreatePaymentDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const amount = new Decimal(dto.amount);
    const customer = await this.prisma.contact.findFirst({
      where: { id: dto.customer_id, company_id: companyId, is_customer: true, deleted_at: null },
    });
    if (!customer) throw new BadRequestException({ code: 'CUSTOMER_NOT_FOUND', message: 'Pelanggan tidak ditemukan' });

    const cashAccount = await this.resolveCashAccount(dto.cash_account_id, dto.method);
    const allocations = dto.allocations ?? [];
    const deductions = dto.deductions ?? [];
    const allocTotal = allocations.reduce((a, x) => a.plus(x.amount), new Decimal(0));
    const dedTotal = deductions.reduce((a, x) => a.plus(x.amount), new Decimal(0));
    const unallocated = amount.plus(dedTotal).minus(allocTotal);
    if (unallocated.lt(0)) {
      throw new BadRequestException({ code: 'OVER_ALLOCATED', message: 'Total alokasi melebihi jumlah pembayaran + potongan' });
    }
    if (deductions.length) {
      const dedAccounts = await this.prisma.account.findMany({
        where: { id: { in: deductions.map((d) => d.account_id) }, company_id: companyId },
        include: { category: { select: { code: true } } },
      });
      if (dedAccounts.length !== new Set(deductions.map((d) => d.account_id)).size) {
        throw new BadRequestException({ code: 'DEDUCTION_ACCOUNT_NOT_FOUND', message: 'Ada akun potongan yang tidak ditemukan' });
      }
      for (const d of deductions) {
        const allowed = DEDUCTION_CATEGORIES[d.kind ?? 'other'];
        if (!allowed?.length) continue;
        const acc = dedAccounts.find((a) => a.id === d.account_id)!;
        if (!allowed.includes(acc.category.code)) {
          throw new BadRequestException({
            code: 'DEDUCTION_CATEGORY_MISMATCH',
            message: `Akun ${acc.code} ${acc.name} tidak valid untuk jenis potongan ini`,
          });
        }
      }
    }

    // preload invoices + validate
    const invoiceIds = allocations.map((a) => a.invoice_id);
    const invoices = await this.prisma.sales_invoice.findMany({
      where: { id: { in: invoiceIds }, company_id: companyId },
      include: { receivable: true },
    });
    if (invoices.length !== invoiceIds.length) {
      throw new BadRequestException({ code: 'INVOICE_NOT_FOUND', message: 'Ada invoice yang tidak ditemukan' });
    }
    for (const inv of invoices) {
      if (inv.customer_id !== customer.id) {
        throw new BadRequestException({ code: 'WRONG_CUSTOMER', message: `Invoice ${inv.doc_no} bukan milik pelanggan ini` });
      }
      const alloc = allocations.find((a) => a.invoice_id === inv.id)!;
      if (new Decimal(alloc.amount).gt(inv.outstanding)) {
        throw new BadRequestException({
          code: 'OVER_OUTSTANDING',
          message: `Alokasi ke ${inv.doc_no} melebihi sisa tagihan`,
        });
      }
    }

    const arAccount = customer.ar_account_id
      ? await this.prisma.account.findUniqueOrThrow({ where: { id: customer.ar_account_id } })
      : await this.posting.accountByCode(companyId, ACCOUNT_CODES.AR);
    const advanceAccount = unallocated.gt(0)
      ? await this.posting.accountByCode(companyId, ACCOUNT_CODES.CUSTOMER_ADVANCE)
      : null;

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'customer_payment');
      const payment = await tx.customer_payment.create({
        data: {
          tenant_id: tenantId, company_id: companyId, customer_id: customer.id,
          doc_no: docNo, payment_date: new Date(dto.payment_date),
          amount, allocated_amount: allocTotal, unallocated,
          method: dto.method ?? 'transfer',
          cash_account_id: cashAccount?.id,
          reference: dto.reference, notes: dto.notes, created_by: userId,
        },
      });

      const journal = await this.posting.post(tx, {
        tenantId, companyId,
        sourceType: 'customer_payment', sourceId: payment.id,
        txnDate: new Date(dto.payment_date),
        description: `Pembayaran ${docNo} — ${customer.name}`,
        createdBy: userId,
        lines: [
          { account_id: cashAccount!.account_id, debit: amount, description: `Terima ${docNo}` },
          ...deductions.map((d) => ({
            account_id: d.account_id, debit: new Decimal(d.amount),
            description: `${DEDUCTION_LABELS[d.kind ?? 'other'] ?? 'Potongan'} ${docNo}`,
          })),
          ...(allocTotal.gt(0) ? [{ account_id: arAccount.id, credit: allocTotal, description: `Pelunasan ${docNo}`, contact_id: customer.id }] : []),
          ...(advanceAccount ? [{ account_id: advanceAccount.id, credit: unallocated, description: `Uang muka ${docNo}`, contact_id: customer.id }] : []),
        ],
      });

      if (deductions.length) {
        await tx.payment_deduction.createMany({
          data: deductions.map((d) => ({
            tenant_id: tenantId, payment_id: payment.id,
            kind: d.kind ?? 'other', account_id: d.account_id,
            amount: d.amount, description: d.description,
          })),
        });
      }

      if (cashAccount) {
        await tx.cash_transaction.create({
          data: {
            tenant_id: tenantId, company_id: companyId,
            cash_account_id: cashAccount.id, doc_no: docNo,
            txn_date: new Date(dto.payment_date), direction: 'in', amount,
            contact_id: customer.id, category: 'payment',
            account_id: arAccount.id,
            source_type: 'customer_payment', source_id: payment.id,
            reference: dto.reference,
            description: `Pembayaran ${docNo} — ${customer.name}`,
            journal_id: journal.id, created_by: userId,
          },
        });
      }

      for (const alloc of allocations) {
        const inv = invoices.find((i) => i.id === alloc.invoice_id)!;
        const amt = new Decimal(alloc.amount);
        const newOutstanding = inv.outstanding.minus(amt);
        const newPaid = (inv.receivable?.paid_amount ?? new Decimal(0)).plus(amt);
        const newStatus = newOutstanding.lte(0) ? 'paid' : 'partial';

        await tx.payment_allocation.create({
          data: {
            tenant_id: tenantId, payment_id: payment.id, invoice_id: inv.id,
            receivable_id: inv.receivable?.id, amount: amt,
            allocation_date: new Date(dto.payment_date),
          },
        });
        await tx.sales_invoice.update({
          where: { id: inv.id },
          data: { outstanding: newOutstanding, status: newStatus },
        });
        if (inv.receivable) {
          await tx.receivable.update({
            where: { id: inv.receivable.id },
            data: { paid_amount: newPaid, outstanding: newOutstanding, status: newStatus },
          });
        }
      }

      if (unallocated.gt(0)) {
        const advNo = await this.numbering.next(tx, companyId, tenantId, 'credit_note');
        await tx.customer_advance.create({
          data: {
            tenant_id: tenantId, company_id: companyId, customer_id: customer.id,
            doc_no: advNo.replace('CN-', 'DEP-'), amount, remaining: unallocated,
            source_payment_id: payment.id, status: 'open',
          },
        });
      }

      const updated = await tx.customer_payment.update({
        where: { id: payment.id },
        data: { journal_id: journal.id },
        include: { allocations: true },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'customer_payment', entity_id: payment.id,
        summary: `Pembayaran ${docNo} Rp ${amount} → ${journal.doc_no}`,
      });
      return updated;
    });
  }

  /** Void payment → reverse journal + restore invoice/receivable outstanding + remove allocations & advance. */
  async void(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const payment = await this.prisma.customer_payment.findFirst({
      where: { id, company_id: companyId },
      include: { allocations: true },
    });
    if (!payment) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pembayaran tidak ditemukan' });
    if (payment.status === 'cancelled') {
      throw new ConflictException({ code: 'ALREADY_CANCELLED', message: 'Pembayaran sudah dibatalkan' });
    }

    return this.prisma.$transaction(async (tx) => {
      if (payment.journal_id) await this.posting.reverse(tx, payment.journal_id, userId);
      await tx.cash_transaction.deleteMany({ where: { source_type: 'customer_payment', source_id: id } });

      for (const alloc of payment.allocations) {
        const inv = await tx.sales_invoice.findUniqueOrThrow({ where: { id: alloc.invoice_id }, include: { receivable: true } });
        const restored = inv.outstanding.plus(alloc.amount);
        await tx.sales_invoice.update({
          where: { id: inv.id },
          data: { outstanding: restored, status: restored.equals(inv.total) ? 'posted' : 'partial' },
        });
        if (inv.receivable) {
          await tx.receivable.update({
            where: { id: inv.receivable.id },
            data: {
              paid_amount: inv.receivable.paid_amount.minus(alloc.amount),
              outstanding: restored,
              status: restored.equals(inv.total) ? 'open' : 'partial',
            },
          });
        }
      }
      await tx.payment_allocation.deleteMany({ where: { payment_id: id } });
      await tx.customer_advance.updateMany({
        where: { source_payment_id: id },
        data: { status: 'cancelled', remaining: 0 },
      });
      const updated = await tx.customer_payment.update({
        where: { id },
        data: { status: 'cancelled', allocated_amount: 0, unallocated: 0 },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'void', entity: 'customer_payment', entity_id: id,
        summary: `Pembayaran ${payment.doc_no} dibatalkan`,
      });
      return updated;
    });
  }

  /** Open receivables for a customer — allocation table in the payment form. */
  async openReceivables(customerId: string) {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.receivable.findMany({
      where: { company_id: companyId, customer_id: customerId, outstanding: { gt: 0 } },
      include: { invoice: { select: { doc_no: true, invoice_date: true, total: true, status: true } } },
      orderBy: { due_date: 'asc' },
    });
  }

  private async resolveCashAccount(cashAccountId?: string, method?: string) {
    const companyId = this.tenant.requireCompanyId();
    if (cashAccountId) {
      const acc = await this.prisma.cash_account.findFirst({ where: { id: cashAccountId, company_id: companyId } });
      if (acc) return acc;
      throw new BadRequestException({ code: 'CASH_ACCOUNT_NOT_FOUND', message: 'Akun kas tidak ditemukan' });
    }
    const type = method === 'cash' ? 'cash' : 'bank';
    const fallback = await this.prisma.cash_account.findFirst({
      where: { company_id: companyId, type, is_active: true },
      orderBy: { created_at: 'asc' },
    });
    if (fallback) return fallback;
    const any = await this.prisma.cash_account.findFirst({ where: { company_id: companyId, is_active: true } });
    if (!any) {
      throw new BadRequestException({ code: 'NO_CASH_ACCOUNT', message: 'Belum ada akun kas/bank — buat dulu di Cash & Bank' });
    }
    return any;
  }
}
