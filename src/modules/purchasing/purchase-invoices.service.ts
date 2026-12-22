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
import { InventoryService } from '../inventory/inventory.service';
import { CreateBillDto } from './dto/purchasing.dto';

@Injectable()
export class PurchaseInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
    private readonly inventory: InventoryService,
  ) {}

  async list(
    q: PaginationQuery,
    filters: { status?: string; supplier_id?: string; from?: string; to?: string; unpaid?: string },
  ) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.supplier_id ? { supplier_id: filters.supplier_id } : {}),
      ...(filters.unpaid === 'true' ? { outstanding: { gt: 0 }, status: { in: ['posted', 'partial'] } } : {}),
      ...(filters.from || filters.to
        ? { invoice_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { supplier_invoice_no: { contains: q.search, mode: 'insensitive' as const } }, { supplier: { name: { contains: q.search, mode: 'insensitive' as const } } }] }
        : {}),
    };
    const [data, total, agg] = await Promise.all([
      this.prisma.purchase_invoice.findMany({
        where,
        include: { supplier: { select: { id: true, code: true, name: true } } },
        orderBy: [{ invoice_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.purchase_invoice.count({ where }),
      // Ringkasan footer list: total hutang berjalan + nilai tagihan.
      Promise.all([
        this.prisma.purchase_invoice.aggregate({
          where: { company_id: companyId, outstanding: { gt: 0 } },
          _sum: { outstanding: true },
        }),
        this.prisma.purchase_invoice.aggregate({
          where: { company_id: companyId, status: { in: ['posted', 'partial', 'paid'] } },
          _sum: { total: true },
        }),
      ]),
    ]);
    return {
      data,
      meta: pageMeta(total, q.page!, q.limit!),
      summary: {
        total_outstanding: agg[0]._sum.outstanding ?? 0,
        total_billed: agg[1]._sum.total ?? 0,
      },
    };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const bill = await this.prisma.purchase_invoice.findFirst({
      where: { id, company_id: companyId },
      include: {
        supplier: true,
        items: {
          include: { product: { select: { code: true, name: true } }, tax_code: { select: { code: true, name: true } }, account: { select: { code: true, name: true } } },
          orderBy: { sort_order: 'asc' },
        },
        allocations: { include: { payment: { select: { id: true, doc_no: true, payment_date: true, method: true } } } },
        journal_entry: { include: { lines: { include: { account: { select: { code: true, name: true } } } } } },
      },
    });
    if (!bill) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tagihan tidak ditemukan' });
    return bill;
  }

  async create(dto: CreateBillDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const supplier = await this.prisma.contact.findFirst({
      where: { id: dto.supplier_id, company_id: companyId, is_supplier: true, deleted_at: null },
    });
    if (!supplier) throw new BadRequestException({ code: 'SUPPLIER_NOT_FOUND', message: 'Pemasok tidak ditemukan' });
    if (!dto.items?.length) {
      throw new BadRequestException({ code: 'NO_ITEMS', message: 'Tagihan minimal punya 1 item' });
    }

    const invoiceDate = new Date(dto.invoice_date);
    const dueDate = dto.due_date
      ? new Date(dto.due_date)
      : new Date(invoiceDate.getTime() + supplier.payment_terms * 86400000);

    // compute totals + effective tax rate per item
    let subtotal = new Decimal(0);
    let taxTotal = new Decimal(0);
    const items = [] as {
      product_id?: string; description: string; qty: Decimal; unit_price: Decimal;
      discount: Decimal; tax_code_id?: string; tax_amount: Decimal; line_total: Decimal; account_id?: string;
    }[];
    for (const it of dto.items) {
      const qty = new Decimal(it.qty);
      const base = qty.times(it.unit_price).minus(it.discount ?? 0);
      let taxAmount = new Decimal(0);
      if (it.tax_code_id) {
        const rate = await this.prisma.tax_rate.findFirst({
          where: {
            tax_code_id: it.tax_code_id,
            effective_from: { lte: invoiceDate },
            OR: [{ effective_to: null }, { effective_to: { gte: invoiceDate } }],
          },
          orderBy: { effective_from: 'desc' },
        });
        if (rate) {
          taxAmount = rate.inclusive
            ? base.minus(base.dividedBy(new Decimal(1).plus(rate.rate.dividedBy(100))))
            : base.times(rate.rate.dividedBy(100));
        }
      }
      const lineTotal = base.plus(taxAmount);
      subtotal = subtotal.plus(base);
      taxTotal = taxTotal.plus(taxAmount);
      items.push({
        product_id: it.product_id, description: it.description, qty,
        unit_price: new Decimal(it.unit_price), discount: new Decimal(it.discount ?? 0),
        tax_code_id: it.tax_code_id, tax_amount: taxAmount, line_total: lineTotal,
        account_id: it.account_id,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'purchase_invoice');
      const bill = await tx.purchase_invoice.create({
        data: {
          tenant_id: tenantId, company_id: companyId, supplier_id: supplier.id,
          doc_no: docNo, supplier_invoice_no: dto.supplier_invoice_no,
          invoice_date: invoiceDate, due_date: dueDate,
          subtotal, tax_total: taxTotal, total: subtotal.plus(taxTotal),
          outstanding: 0, status: 'draft', notes: dto.notes, created_by: userId,
          items: { create: items.map((it, i) => ({ ...it, tenant_id: tenantId, sort_order: i })) },
        },
        include: { items: true, supplier: { select: { id: true, code: true, name: true } } },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'create', entity: 'purchase_invoice', entity_id: bill.id,
        summary: `Tagihan ${docNo} dibuat (draft)`,
      });
      return bill;
    });
  }

  /**
   * Post bill → AP subledger + journal:
   *   Dr Beban/Persediaan (per item account, default Beban Operasional Lainnya)
   *   Dr PPN Masukan (tax_total)
   *   Cr Hutang Usaha (total)
   */
  async post(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const bill = await this.prisma.purchase_invoice.findFirst({
      where: { id, company_id: companyId },
      include: { items: true, supplier: true },
    });
    if (!bill) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tagihan tidak ditemukan' });
    if (bill.status !== 'draft') {
      throw new ConflictException({ code: 'NOT_DRAFT', message: `Tagihan ${bill.doc_no} berstatus ${bill.status}` });
    }

    const apAccount = bill.supplier.ap_account_id
      ? await this.prisma.account.findUniqueOrThrow({ where: { id: bill.supplier.ap_account_id } })
      : await this.posting.accountByCode(companyId, ACCOUNT_CODES.AP);
    const defaultExpense = await this.posting.accountByCode(companyId, ACCOUNT_CODES.EXPENSE_DEFAULT);
    const ppnIn = bill.tax_total.gt(0)
      ? await this.posting.accountByCode(companyId, ACCOUNT_CODES.PPN_IN)
      : null;

    const expenseByAccount = new Map<string, Decimal>();
    for (const it of bill.items) {
      const accId = it.account_id ?? defaultExpense.id;
      const base = it.line_total.minus(it.tax_amount);
      expenseByAccount.set(accId, (expenseByAccount.get(accId) ?? new Decimal(0)).plus(base));
    }

    return this.prisma.$transaction(async (tx) => {
      const journal = await this.posting.post(tx, {
        tenantId, companyId,
        sourceType: 'purchase_invoice', sourceId: bill.id,
        txnDate: bill.invoice_date,
        description: `Tagihan ${bill.doc_no} — ${bill.supplier.name}`,
        createdBy: userId,
        lines: [
          ...[...expenseByAccount.entries()].map(([account_id, amount]) => ({
            account_id, debit: amount, description: `Beban ${bill.doc_no}`,
          })),
          ...(ppnIn ? [{ account_id: ppnIn.id, debit: bill.tax_total, description: `PPN Masukan ${bill.doc_no}` }] : []),
          { account_id: apAccount.id, credit: bill.total, description: `Hutang ${bill.doc_no}`, contact_id: bill.supplier_id },
        ],
      });

      const updated = await tx.purchase_invoice.update({
        where: { id: bill.id },
        data: { status: 'posted', outstanding: bill.total, posted_journal_id: journal.id },
      });
      await tx.payable.upsert({
        where: { invoice_id: bill.id },
        create: {
          tenant_id: tenantId, company_id: companyId, supplier_id: bill.supplier_id,
          invoice_id: bill.id, amount: bill.total, outstanding: bill.total,
          due_date: bill.due_date, status: 'open',
        },
        update: { outstanding: bill.total, status: 'open' },
      });
      for (const it of bill.items) {
        if (!it.tax_code_id || it.tax_amount.lte(0)) continue;
        const rate = await this.prisma.tax_rate.findFirst({
          where: { tax_code_id: it.tax_code_id },
          orderBy: { effective_from: 'desc' },
        });
        await tx.tax_transaction_line.create({
          data: {
            tenant_id: tenantId, company_id: companyId,
            doc_type: 'purchase_invoice', doc_id: bill.id, doc_line_id: it.id,
            tax_code_id: it.tax_code_id,
            taxable_base: it.line_total.minus(it.tax_amount),
            rate_snapshot: rate?.rate ?? 0,
            tax_amount: it.tax_amount, direction: 'in',
            doc_date: bill.invoice_date,
          },
        });
      }
      await this.inventory.recordDocumentMovements(tx, {
        tenantId, companyId, txnDate: bill.invoice_date,
        type: 'purchase', sourceType: 'purchase_invoice', sourceId: bill.id, sourceDocNo: bill.doc_no,
        items: bill.items.map((it) => ({ product_id: it.product_id, qty: it.qty })),
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'purchase_invoice', entity_id: bill.id,
        summary: `Tagihan ${bill.doc_no} diposting → ${journal.doc_no}`,
      });
      return { bill: updated, journal };
    });
  }

  async void(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const bill = await this.prisma.purchase_invoice.findFirst({
      where: { id, company_id: companyId },
      include: { allocations: true, payable: true, items: true },
    });
    if (!bill) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tagihan tidak ditemukan' });
    if (bill.status === 'cancelled') {
      throw new ConflictException({ code: 'ALREADY_CANCELLED', message: 'Tagihan sudah dibatalkan' });
    }
    if (bill.allocations.length > 0) {
      throw new BadRequestException({
        code: 'HAS_ALLOCATIONS',
        message: 'Tagihan sudah dibayar — void pembayaran dulu',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      if (bill.posted_journal_id) {
        await this.posting.reverse(tx, bill.posted_journal_id, userId);
      }
      if (bill.payable) {
        await tx.payable.update({
          where: { id: bill.payable.id },
          data: { status: 'writtenoff', outstanding: 0, writtenoff_amount: bill.payable.amount },
        });
      }
      await tx.tax_transaction_line.deleteMany({ where: { doc_type: 'purchase_invoice', doc_id: bill.id } });
      await this.inventory.recordDocumentMovements(tx, {
        tenantId, companyId, txnDate: new Date(),
        type: 'purchase', sourceType: 'purchase_invoice', sourceId: bill.id, sourceDocNo: `${bill.doc_no} (void)`,
        reverse: true,
        items: bill.items.map((it) => ({ product_id: it.product_id, qty: it.qty })),
      });
      const updated = await tx.purchase_invoice.update({
        where: { id: bill.id },
        data: { status: 'cancelled', outstanding: 0 },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'void', entity: 'purchase_invoice', entity_id: bill.id,
        summary: `Tagihan ${bill.doc_no} dibatalkan`,
      });
      return updated;
    });
  }
}
