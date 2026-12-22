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
import { CreateInvoiceDto } from './dto/sales.dto';

@Injectable()
export class SalesInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
    private readonly inventory: InventoryService,
  ) {}

  async list(
    q: PaginationQuery,
    filters: { status?: string; customer_id?: string; from?: string; to?: string; unpaid?: string; overdue?: string },
  ) {
    const companyId = this.tenant.requireCompanyId();
    const now = new Date();
    const where = {
      company_id: companyId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.customer_id ? { customer_id: filters.customer_id } : {}),
      ...((filters.unpaid === 'true' || filters.overdue === 'true') && !filters.status
        ? { outstanding: { gt: 0 }, status: { in: ['posted', 'partial'] } }
        : filters.unpaid === 'true' || filters.overdue === 'true'
          ? { outstanding: { gt: 0 } }
          : {}),
      ...(filters.overdue === 'true' ? { due_date: { lt: now } } : {}),
      ...(filters.from || filters.to
        ? { invoice_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { customer: { name: { contains: q.search, mode: 'insensitive' as const } } }] }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.sales_invoice.findMany({
        where,
        include: { customer: { select: { id: true, code: true, name: true } } },
        orderBy: [{ invoice_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.sales_invoice.count({ where }),
    ]);
    return { data, meta: pageMeta(total, q.page!, q.limit!) };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const invoice = await this.prisma.sales_invoice.findFirst({
      where: { id, company_id: companyId },
      include: {
        customer: true,
        items: {
          include: { product: { select: { code: true, name: true } }, tax_code: { select: { code: true, name: true } } },
          orderBy: { sort_order: 'asc' },
        },
        allocations: { include: { payment: { select: { id: true, doc_no: true, payment_date: true, method: true } } } },
        journal_entry: { include: { lines: { include: { account: { select: { code: true, name: true } } } } } },
      },
    });
    if (!invoice) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice tidak ditemukan' });
    return invoice;
  }

  async create(dto: CreateInvoiceDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const customer = await this.prisma.contact.findFirst({
      where: { id: dto.customer_id, company_id: companyId, is_customer: true, deleted_at: null },
    });
    if (!customer) throw new BadRequestException({ code: 'CUSTOMER_NOT_FOUND', message: 'Pelanggan tidak ditemukan' });
    if (!dto.items?.length) {
      throw new BadRequestException({ code: 'NO_ITEMS', message: 'Invoice minimal punya 1 item' });
    }

    const invoiceDate = new Date(dto.invoice_date);
    const dueDate = dto.due_date
      ? new Date(dto.due_date)
      : new Date(invoiceDate.getTime() + customer.payment_terms * 86400000);

    const computed = await this.computeItems(dto.items, invoiceDate);

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'sales_invoice');
      const invoice = await tx.sales_invoice.create({
        data: {
          tenant_id: tenantId,
          company_id: companyId,
          customer_id: customer.id,
          doc_no: docNo,
          invoice_date: invoiceDate,
          due_date: dueDate,
          subtotal: computed.subtotal,
          tax_total: computed.taxTotal,
          other_cost: dto.other_cost ?? 0,
          total: computed.total.plus(dto.other_cost ?? 0),
          outstanding: 0,
          status: 'draft',
          notes: dto.notes,
          created_by: userId,
          items: {
            create: computed.items.map((it, i) => ({ ...it, tenant_id: tenantId, sort_order: i })),
          },
        },
        include: { items: true, customer: { select: { id: true, code: true, name: true } } },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'create', entity: 'sales_invoice', entity_id: invoice.id,
        summary: `Invoice ${docNo} dibuat (draft)`,
      });
      return invoice;
    });
  }

  async update(id: string, dto: CreateInvoiceDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const invoice = await this.prisma.sales_invoice.findFirst({ where: { id, company_id: companyId } });
    if (!invoice) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice tidak ditemukan' });
    if (invoice.status !== 'draft') {
      throw new ConflictException({ code: 'NOT_DRAFT', message: 'Hanya invoice draft yang bisa diedit' });
    }
    const invoiceDate = new Date(dto.invoice_date);
    const computed = await this.computeItems(dto.items, invoiceDate);
    const tenantId = this.tenant.tenantId!;

    return this.prisma.$transaction(async (tx) => {
      await tx.sales_invoice_item.deleteMany({ where: { invoice_id: id } });
      const updated = await tx.sales_invoice.update({
        where: { id },
        data: {
          invoice_date: invoiceDate,
          due_date: dto.due_date ? new Date(dto.due_date) : invoice.due_date,
          subtotal: computed.subtotal,
          tax_total: computed.taxTotal,
          other_cost: dto.other_cost ?? 0,
          total: computed.total.plus(dto.other_cost ?? 0),
          notes: dto.notes,
          items: { create: computed.items.map((it, i) => ({ ...it, tenant_id: tenantId, sort_order: i })) },
        },
        include: { items: true },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'update', entity: 'sales_invoice', entity_id: id, summary: `Invoice ${invoice.doc_no} diubah`,
      });
      return updated;
    });
  }

  /**
   * Post invoice → AR subledger + journal:
   *   Dr Piutang Usaha (total)
   *   Cr Pendapatan (per item / product revenue account)
   *   Cr PPN Keluaran (tax_total)
   */
  async post(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const invoice = await this.prisma.sales_invoice.findFirst({
      where: { id, company_id: companyId },
      include: { items: true, customer: true },
    });
    if (!invoice) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice tidak ditemukan' });
    if (invoice.status !== 'draft') {
      throw new ConflictException({ code: 'NOT_DRAFT', message: `Invoice ${invoice.doc_no} berstatus ${invoice.status}` });
    }

    const arAccount = invoice.customer.ar_account_id
      ? await this.prisma.account.findUniqueOrThrow({ where: { id: invoice.customer.ar_account_id } })
      : await this.posting.accountByCode(companyId, ACCOUNT_CODES.AR);
    const defaultRevenue = await this.posting.accountByCode(companyId, ACCOUNT_CODES.REVENUE);
    const ppnOut = invoice.tax_total.gt(0)
      ? await this.posting.accountByCode(companyId, ACCOUNT_CODES.PPN_OUT)
      : null;

    const productIds = [...new Set(invoice.items.map((i) => i.product_id).filter((x): x is string => Boolean(x)))];
    const prods = productIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: productIds }, company_id: companyId },
          select: { id: true, income_account_id: true },
        })
      : [];
    const prodIncome = new Map(prods.map((p) => [p.id, p.income_account_id]));

    const revenueByAccount = new Map<string, Decimal>();
    for (const it of invoice.items) {
      const accId =
        it.revenue_account_id ??
        (it.product_id ? prodIncome.get(it.product_id) : null) ??
        defaultRevenue.id;
      const base = new Decimal(it.line_total).minus(it.tax_amount);
      revenueByAccount.set(accId, (revenueByAccount.get(accId) ?? new Decimal(0)).plus(base));
    }
    if (new Decimal(invoice.other_cost ?? 0).gt(0)) {
      revenueByAccount.set(defaultRevenue.id, (revenueByAccount.get(defaultRevenue.id) ?? new Decimal(0)).plus(invoice.other_cost));
    }

    return this.prisma.$transaction(async (tx) => {
      const journal = await this.posting.post(tx, {
        tenantId,
        companyId,
        sourceType: 'sales_invoice',
        sourceId: invoice.id,
        txnDate: invoice.invoice_date,
        description: `Invoice ${invoice.doc_no} — ${invoice.customer.name}`,
        createdBy: userId,
        lines: [
          { account_id: arAccount.id, debit: invoice.total, description: `Piutang ${invoice.doc_no}`, contact_id: invoice.customer_id },
          ...[...revenueByAccount.entries()].map(([account_id, amount]) => ({
            account_id, credit: amount, description: `Pendapatan ${invoice.doc_no}`,
          })),
          ...(ppnOut ? [{ account_id: ppnOut.id, credit: invoice.tax_total, description: `PPN Keluaran ${invoice.doc_no}` }] : []),
        ],
      });

      const updated = await tx.sales_invoice.update({
        where: { id: invoice.id },
        data: { status: 'posted', outstanding: invoice.total, posted_journal_id: journal.id },
      });
      await tx.receivable.upsert({
        where: { invoice_id: invoice.id },
        create: {
          tenant_id: tenantId, company_id: companyId, customer_id: invoice.customer_id,
          invoice_id: invoice.id, amount: invoice.total, outstanding: invoice.total,
          due_date: invoice.due_date, status: 'open',
        },
        update: { outstanding: invoice.total, status: 'open' },
      });
      await this.writeTaxLines(tx, tenantId, companyId, invoice.id, invoice.items, 'out', invoice.invoice_date);
      await this.inventory.recordDocumentMovements(tx, {
        tenantId, companyId, txnDate: invoice.invoice_date,
        type: 'sale', sourceType: 'sales_invoice', sourceId: invoice.id, sourceDocNo: invoice.doc_no,
        items: invoice.items.map((it) => ({ product_id: it.product_id, qty: it.qty })),
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'sales_invoice', entity_id: invoice.id,
        summary: `Invoice ${invoice.doc_no} diposting → ${journal.doc_no}`,
      });
      return { invoice: updated, journal };
    });
  }

  /** Void a posted invoice → reversal journal + receivable writtenoff + undo allocations? (only if unpaid). */
  async void(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const invoice = await this.prisma.sales_invoice.findFirst({
      where: { id, company_id: companyId },
      include: { allocations: true, receivable: true, items: true },
    });
    if (!invoice) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice tidak ditemukan' });
    if (invoice.status === 'cancelled') {
      throw new ConflictException({ code: 'ALREADY_CANCELLED', message: 'Invoice sudah dibatalkan' });
    }
    if (invoice.allocations.length > 0) {
      throw new BadRequestException({
        code: 'HAS_ALLOCATIONS',
        message: 'Invoice sudah menerima pembayaran — void pembayaran dulu',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      if (invoice.posted_journal_id) {
        await this.posting.reverse(tx, invoice.posted_journal_id, userId);
      }
      if (invoice.receivable) {
        await tx.receivable.update({
          where: { id: invoice.receivable.id },
          data: { status: 'writtenoff', outstanding: 0, writtenoff_amount: invoice.receivable.amount },
        });
      }
      await tx.tax_transaction_line.deleteMany({ where: { doc_type: 'sales_invoice', doc_id: invoice.id } });
      await this.inventory.recordDocumentMovements(tx, {
        tenantId, companyId, txnDate: new Date(),
        type: 'sale', sourceType: 'sales_invoice', sourceId: invoice.id, sourceDocNo: `${invoice.doc_no} (void)`,
        reverse: true,
        items: invoice.items.map((it) => ({ product_id: it.product_id, qty: it.qty })),
      });
      const updated = await tx.sales_invoice.update({
        where: { id: invoice.id },
        data: { status: 'cancelled', outstanding: 0 },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'void', entity: 'sales_invoice', entity_id: invoice.id,
        summary: `Invoice ${invoice.doc_no} dibatalkan`,
      });
      return updated;
    });
  }

  /** Mark invoice sent to customer (email delivery out of scope). */
  async send(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const invoice = await this.prisma.sales_invoice.findFirst({ where: { id, company_id: companyId } });
    if (!invoice) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice tidak ditemukan' });
    if (invoice.status === 'draft' || invoice.status === 'cancelled') {
      throw new BadRequestException({ code: 'INVALID_STATE', message: 'Hanya invoice posted yang bisa dikirim' });
    }
    const updated = await this.prisma.sales_invoice.update({ where: { id }, data: { sent_at: new Date() } });
    await writeAudit(this.prisma, {
      tenant_id: this.tenant.tenantId!, company_id: companyId, user_id: userId,
      action: 'send', entity: 'sales_invoice', entity_id: id, summary: `Invoice ${invoice.doc_no} dikirim`,
    });
    return updated;
  }

  // ── helpers ────────────────────────────────────────────────

  private async computeItems(items: CreateInvoiceDto['items'], invoiceDate: Date) {
    let subtotal = new Decimal(0);
    let taxTotal = new Decimal(0);
    const computed = [] as {
      product_id?: string; description: string; qty: Decimal; uom: string;
      unit_price: Decimal; discount: Decimal; tax_code_id?: string; tax_amount: Decimal;
      line_total: Decimal; revenue_account_id?: string;
    }[];

    for (const it of items) {
      const qty = new Decimal(it.qty);
      const price = new Decimal(it.unit_price);
      const discount = new Decimal(it.discount ?? 0);
      const base = qty.times(price).minus(discount);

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
      computed.push({
        product_id: it.product_id,
        description: it.description,
        qty,
        uom: it.uom ?? 'pcs',
        unit_price: price,
        discount,
        tax_code_id: it.tax_code_id,
        tax_amount: taxAmount,
        line_total: lineTotal,
        revenue_account_id: it.revenue_account_id,
      });
    }
    return { items: computed, subtotal, taxTotal, total: subtotal.plus(taxTotal) };
  }

  private async writeTaxLines(
    tx: Parameters<Parameters<typeof this.prisma.$transaction>[0]>[0],
    tenantId: string, companyId: string, invoiceId: string,
    items: { id: string; tax_code_id: string | null; tax_amount: Decimal; line_total: Decimal }[],
    direction: 'in' | 'out', docDate: Date,
  ) {
    for (const it of items) {
      if (!it.tax_code_id || it.tax_amount.lte(0)) continue;
      const rate = await this.prisma.tax_rate.findFirst({
        where: { tax_code_id: it.tax_code_id },
        orderBy: { effective_from: 'desc' },
      });
      await tx.tax_transaction_line.create({
        data: {
          tenant_id: tenantId, company_id: companyId,
          doc_type: 'sales_invoice', doc_id: invoiceId, doc_line_id: it.id,
          tax_code_id: it.tax_code_id,
          taxable_base: it.line_total.minus(it.tax_amount),
          rate_snapshot: rate?.rate ?? 0,
          tax_amount: it.tax_amount,
          direction,
          doc_date: docDate,
        },
      });
    }
  }
}
