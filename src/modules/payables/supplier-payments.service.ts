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
import { CreateSupplierPaymentDto } from './dto/payables.dto';

const DEDUCTION_LABELS: Record<string, string> = {
  tax_withholding: 'Pajak dipotong',
  admin_fee: 'Biaya admin',
  fx_diff: 'Selisih kurs',
  discount: 'Diskon pelunasan',
  other: 'Potongan',
};

/** Potongan pembayaran pemasok = baris kredit — kategori akun yang sah per jenis. */
const DEDUCTION_CATEGORIES: Record<string, string[]> = {
  tax_withholding: ['LIABILITY'], // utang PPh (2-1400)
  admin_fee: ['LIABILITY', 'EXPENSE', 'OTHER_EXPENSE'],
  fx_diff: ['OTHER_INCOME', 'REVENUE'], // untung kurs
  discount: ['EXPENSE', 'OTHER_EXPENSE', 'OTHER_INCOME'], // kontra beban / pendapatan lain
};

@Injectable()
export class SupplierPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
  ) {}

  async list(q: PaginationQuery, filters: { supplier_id?: string; from?: string; to?: string; method?: string; status?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(filters.supplier_id ? { supplier_id: filters.supplier_id } : {}),
      ...(filters.method ? { method: filters.method } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.from || filters.to
        ? { payment_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { supplier: { name: { contains: q.search, mode: 'insensitive' as const } } }] }
        : {}),
    };
    const [data, total, aggregate, unallocatedCount, oldestPayable] = await Promise.all([
      this.prisma.supplier_payment.findMany({
        where,
        include: {
          supplier: { select: { id: true, code: true, name: true } },
          cash_account: { select: { bank_name: true, account_no: true } },
          allocations: { include: { invoice: { select: { doc_no: true } } } },
        },
        orderBy: [{ payment_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.supplier_payment.count({ where }),
      this.prisma.supplier_payment.aggregate({ where, _sum: { amount: true, unallocated: true } }),
      this.prisma.supplier_payment.count({ where: { ...where, unallocated: { gt: 0 } } }),
      this.prisma.payable.findFirst({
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
        oldest_payable_due: oldestPayable?.due_date ?? null,
      },
    };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const payment = await this.prisma.supplier_payment.findFirst({
      where: { id, company_id: companyId },
      include: {
        supplier: true,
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
   * Pay supplier — confirmed on create:
   *   Dr Hutang Usaha (Σ allocated)
   *   Dr Uang Muka Pemasok (unallocated → advance)
   *   Cr Kas/Bank (amount)
   */
  async create(dto: CreateSupplierPaymentDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const amount = new Decimal(dto.amount);
    const supplier = await this.prisma.contact.findFirst({
      where: { id: dto.supplier_id, company_id: companyId, is_supplier: true, deleted_at: null },
    });
    if (!supplier) throw new BadRequestException({ code: 'SUPPLIER_NOT_FOUND', message: 'Pemasok tidak ditemukan' });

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

    const invoiceIds = allocations.map((a) => a.invoice_id);
    const bills = await this.prisma.purchase_invoice.findMany({
      where: { id: { in: invoiceIds }, company_id: companyId },
      include: { payable: true },
    });
    if (bills.length !== invoiceIds.length) {
      throw new BadRequestException({ code: 'BILL_NOT_FOUND', message: 'Ada tagihan yang tidak ditemukan' });
    }
    for (const bill of bills) {
      if (bill.supplier_id !== supplier.id) {
        throw new BadRequestException({ code: 'WRONG_SUPPLIER', message: `Tagihan ${bill.doc_no} bukan milik pemasok ini` });
      }
      const alloc = allocations.find((a) => a.invoice_id === bill.id)!;
      if (new Decimal(alloc.amount).gt(bill.outstanding)) {
        throw new BadRequestException({
          code: 'OVER_OUTSTANDING',
          message: `Alokasi ke ${bill.doc_no} melebihi sisa tagihan`,
        });
      }
    }

    const apAccount = supplier.ap_account_id
      ? await this.prisma.account.findUniqueOrThrow({ where: { id: supplier.ap_account_id } })
      : await this.posting.accountByCode(companyId, ACCOUNT_CODES.AP);
    const advanceAccount = unallocated.gt(0)
      ? await this.posting.accountByCode(companyId, ACCOUNT_CODES.SUPPLIER_ADVANCE)
      : null;

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'supplier_payment');
      const payment = await tx.supplier_payment.create({
        data: {
          tenant_id: tenantId, company_id: companyId, supplier_id: supplier.id,
          doc_no: docNo, payment_date: new Date(dto.payment_date),
          amount, allocated_amount: allocTotal, unallocated,
          method: dto.method ?? 'transfer',
          cash_account_id: cashAccount?.id,
          reference: dto.reference, notes: dto.notes, created_by: userId,
        },
      });

      const journal = await this.posting.post(tx, {
        tenantId, companyId,
        sourceType: 'supplier_payment', sourceId: payment.id,
        txnDate: new Date(dto.payment_date),
        description: `Bayar ${docNo} — ${supplier.name}`,
        createdBy: userId,
        lines: [
          ...(allocTotal.gt(0) ? [{ account_id: apAccount.id, debit: allocTotal, description: `Pelunasan ${docNo}`, contact_id: supplier.id }] : []),
          ...(advanceAccount ? [{ account_id: advanceAccount.id, debit: unallocated, description: `Uang muka ${docNo}`, contact_id: supplier.id }] : []),
          { account_id: cashAccount!.account_id, credit: amount, description: `Bayar ${docNo}` },
          ...deductions.map((d) => ({
            account_id: d.account_id, credit: new Decimal(d.amount),
            description: `${DEDUCTION_LABELS[d.kind ?? 'other'] ?? 'Potongan'} ${docNo}`,
          })),
        ],
      });

      if (deductions.length) {
        await tx.payable_deduction.createMany({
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
            txn_date: new Date(dto.payment_date), direction: 'out', amount,
            contact_id: supplier.id, category: 'payment',
            account_id: apAccount.id,
            source_type: 'supplier_payment', source_id: payment.id,
            reference: dto.reference,
            description: `Bayar ${docNo} — ${supplier.name}`,
            journal_id: journal.id, created_by: userId,
          },
        });
      }

      for (const alloc of allocations) {
        const bill = bills.find((b) => b.id === alloc.invoice_id)!;
        const amt = new Decimal(alloc.amount);
        const newOutstanding = bill.outstanding.minus(amt);
        const newStatus = newOutstanding.lte(0) ? 'paid' : 'partial';

        await tx.payable_allocation.create({
          data: {
            tenant_id: tenantId, payment_id: payment.id, invoice_id: bill.id,
            payable_id: bill.payable?.id, amount: amt,
            allocation_date: new Date(dto.payment_date),
          },
        });
        await tx.purchase_invoice.update({
          where: { id: bill.id },
          data: { outstanding: newOutstanding, status: newStatus },
        });
        if (bill.payable) {
          await tx.payable.update({
            where: { id: bill.payable.id },
            data: { paid_amount: bill.payable.paid_amount.plus(amt), outstanding: newOutstanding, status: newStatus },
          });
        }
      }

      if (unallocated.gt(0)) {
        const advNo = await this.numbering.next(tx, companyId, tenantId, 'debit_note');
        await tx.supplier_advance.create({
          data: {
            tenant_id: tenantId, company_id: companyId, supplier_id: supplier.id,
            doc_no: advNo.replace('DN-', 'ADV-'), amount, remaining: unallocated, status: 'open',
          },
        });
      }

      const updated = await tx.supplier_payment.update({
        where: { id: payment.id },
        data: { journal_id: journal.id },
        include: { allocations: true },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'supplier_payment', entity_id: payment.id,
        summary: `Bayar ${docNo} Rp ${amount} → ${journal.doc_no}`,
      });
      return updated;
    });
  }

  async void(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const payment = await this.prisma.supplier_payment.findFirst({
      where: { id, company_id: companyId },
      include: { allocations: true },
    });
    if (!payment) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pembayaran tidak ditemukan' });
    if (payment.status === 'cancelled') {
      throw new ConflictException({ code: 'ALREADY_CANCELLED', message: 'Pembayaran sudah dibatalkan' });
    }

    return this.prisma.$transaction(async (tx) => {
      if (payment.journal_id) await this.posting.reverse(tx, payment.journal_id, userId);
      await tx.cash_transaction.deleteMany({ where: { source_type: 'supplier_payment', source_id: id } });

      for (const alloc of payment.allocations) {
        const bill = await tx.purchase_invoice.findUniqueOrThrow({ where: { id: alloc.invoice_id }, include: { payable: true } });
        const restored = bill.outstanding.plus(alloc.amount);
        await tx.purchase_invoice.update({
          where: { id: bill.id },
          data: { outstanding: restored, status: restored.equals(bill.total) ? 'posted' : 'partial' },
        });
        if (bill.payable) {
          await tx.payable.update({
            where: { id: bill.payable.id },
            data: {
              paid_amount: bill.payable.paid_amount.minus(alloc.amount),
              outstanding: restored,
              status: restored.equals(bill.total) ? 'open' : 'partial',
            },
          });
        }
      }
      await tx.payable_allocation.deleteMany({ where: { payment_id: id } });
      const updated = await tx.supplier_payment.update({
        where: { id },
        data: { status: 'cancelled', allocated_amount: 0, unallocated: 0 },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'void', entity: 'supplier_payment', entity_id: id,
        summary: `Bayar ${payment.doc_no} dibatalkan`,
      });
      return updated;
    });
  }

  async openPayables(supplierId: string) {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.payable.findMany({
      where: { company_id: companyId, supplier_id: supplierId, outstanding: { gt: 0 } },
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
      throw new BadRequestException({ code: 'NO_CASH_ACCOUNT', message: 'Belum ada akun kas/bank' });
    }
    return any;
  }
}
