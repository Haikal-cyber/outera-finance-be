import {
  BadRequestException,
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

interface OrderItemInput {
  product_id?: string;
  description: string;
  qty: number;
  unit_price: number;
  discount_pct?: number;
  tax_code_id?: string;
  tax_amount?: number;
}

interface OrderInput {
  customer_id: string;
  quote_id?: string;
  order_date: string;
  est_delivery?: string;
  payment_terms?: number;
  notes?: string;
  other_cost?: number;
  items: OrderItemInput[];
  confirm?: boolean;
}

@Injectable()
export class SalesOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
    private readonly inventory: InventoryService,
  ) {}

  private progress(items: { qty: Decimal | number; qty_delivered: Decimal | number }[]) {
    const total = items.reduce((a, i) => a + Number(i.qty), 0);
    const delivered = items.reduce((a, i) => a + Number(i.qty_delivered), 0);
    return { total_qty: total, delivered_qty: delivered, pct: total > 0 ? Math.round((delivered / total) * 100) : 0 };
  }

  async list(q: PaginationQuery, filters: { status?: string; from?: string; to?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      deleted_at: null,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.from || filters.to
        ? { order_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { customer: { name: { contains: q.search, mode: 'insensitive' as const } } }] }
        : {}),
    };
    const [data, total, awaiting] = await Promise.all([
      this.prisma.sales_order.findMany({
        where,
        include: {
          customer: { select: { id: true, code: true, name: true } },
          quote: { select: { doc_no: true } },
          items: { select: { qty: true, qty_delivered: true } },
        },
        orderBy: [{ order_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.sales_order.count({ where }),
      this.prisma.sales_order.count({ where: { ...where, status: { in: ['confirmed', 'partial'] } } }),
    ]);
    return {
      data: data.map((r) => {
        const { items, ...rest } = r;
        return { ...rest, progress: this.progress(items) };
      }),
      meta: pageMeta(total, q.page!, q.limit!),
      awaiting_delivery: awaiting,
    };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const so = await this.prisma.sales_order.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: {
        customer: true,
        quote: { select: { id: true, doc_no: true } },
        invoice: { select: { id: true, doc_no: true, status: true } },
        items: {
          orderBy: { sort_order: 'asc' },
          include: {
            product: { select: { id: true, name: true, code: true, type: true, stock: true } },
            tax_code: { select: { id: true, code: true, name: true } },
          },
        },
        deliveries: {
          orderBy: { delivery_date: 'desc' },
          include: { items: true },
        },
      },
    });
    if (!so) throw new NotFoundException('Sales Order tidak ditemukan');
    let created_by_name: string | null = null;
    if (so.created_by) {
      const u = await this.prisma.app_user.findUnique({ where: { id: so.created_by }, select: { full_name: true } });
      created_by_name = u?.full_name ?? null;
    }
    return { ...so, progress: this.progress(so.items), created_by_name };
  }

  private async buildItems(tenantId: string, items: OrderItemInput[]) {
    let subtotal = 0, discount = 0, taxTotal = 0;
    const built = [] as any[];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.description?.trim()) throw new BadRequestException(`Baris ${i + 1}: deskripsi wajib diisi`);
      const qty = Number(it.qty) || 0;
      const price = Number(it.unit_price) || 0;
      if (qty <= 0) throw new BadRequestException(`Baris ${i + 1}: qty harus > 0`);
      const gross = qty * price;
      const discAmt = gross * (Number(it.discount_pct) || 0) / 100;
      let taxAmt = Number(it.tax_amount) || 0;
      if (it.tax_code_id && !taxAmt) {
        const code = await this.prisma.tax_code.findFirst({ where: { id: it.tax_code_id, tenant_id: tenantId }, include: { rates: { orderBy: { effective_from: 'desc' }, take: 1 } } });
        if (code?.rates?.[0]) taxAmt = (gross - discAmt) * Number(code.rates[0].rate) / 100;
      }
      const lineTotal = gross - discAmt + taxAmt;
      subtotal += gross; discount += discAmt; taxTotal += taxAmt;
      built.push({
        tenant_id: tenantId, product_id: it.product_id || null, description: it.description.trim(),
        qty, unit_price: price, discount_pct: Number(it.discount_pct) || 0, discount: discAmt,
        tax_code_id: it.tax_code_id || null, tax_amount: taxAmt, line_total: lineTotal, sort_order: i,
      });
    }
    return { built, subtotal, discount, taxTotal };
  }

  private async reserve(tx: any, orderId: string) {
    // Reservasi stok: qty_reserved = qty untuk produk bertipe stock
    const items = await tx.sales_order_item.findMany({
      where: { order_id: orderId },
      include: { product: { select: { type: true } } },
    });
    for (const it of items) {
      const reserve = it.product?.type === 'stock' ? it.qty : new Decimal(0);
      await tx.sales_order_item.update({ where: { id: it.id }, data: { qty_reserved: reserve } });
    }
    return items.filter((i) => i.product?.type === 'stock').reduce((a, i) => a + Number(i.qty), 0);
  }

  async create(dto: OrderInput, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    if (!dto.items?.length) throw new BadRequestException('Minimal satu item');
    const customer = await this.prisma.contact.findFirst({
      where: { id: dto.customer_id, company_id: companyId, is_customer: true, deleted_at: null },
    });
    if (!customer) throw new BadRequestException('Pelanggan tidak ditemukan');
    if (dto.quote_id) {
      const q = await this.prisma.sales_quote.findFirst({ where: { id: dto.quote_id, company_id: companyId, deleted_at: null } });
      if (!q) throw new BadRequestException('Penawaran tidak ditemukan');
    }
    const { built, subtotal, discount, taxTotal } = await this.buildItems(tenantId, dto.items);
    const other = Number(dto.other_cost) || 0;
    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'sales_order', 'SO-');
      const confirm = !!dto.confirm;
      const so = await tx.sales_order.create({
        data: {
          tenant_id: tenantId, company_id: companyId, customer_id: customer.id, doc_no: docNo,
          quote_id: dto.quote_id || null,
          order_date: new Date(dto.order_date),
          est_delivery: dto.est_delivery ? new Date(dto.est_delivery) : null,
          payment_terms: dto.payment_terms ?? 30,
          status: confirm ? 'confirmed' : 'draft',
          confirmed_at: confirm ? new Date() : null,
          subtotal, discount, tax_total: taxTotal, other_cost: other,
          total: subtotal - discount + taxTotal + other,
          notes: dto.notes || null, created_by: userId || null,
          items: { create: built },
        },
        include: { items: true },
      });
      if (confirm) await this.reserve(tx, so.id);
      await writeAudit(tx, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'create', entity: 'sales_order', entity_id: so.id, summary: `Sales Order ${docNo} dibuat (${so.status})` });
      return so;
    });
  }

  async update(id: string, dto: Partial<OrderInput>, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const so = await this.prisma.sales_order.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!so) throw new NotFoundException('Sales Order tidak ditemukan');
    if (so.status !== 'draft') throw new BadRequestException('Hanya SO berstatus draft yang dapat diubah');
    let totals: any = {};
    let itemsCreate: any;
    if (dto.items) {
      if (!dto.items.length) throw new BadRequestException('Minimal satu item');
      const { built, subtotal, discount, taxTotal } = await this.buildItems(tenantId, dto.items);
      const other = dto.other_cost !== undefined ? Number(dto.other_cost) || 0 : Number(so.other_cost);
      totals = { subtotal, discount, tax_total: taxTotal, other_cost: other, total: subtotal - discount + taxTotal + other };
      itemsCreate = { deleteMany: {}, create: built };
    } else if (dto.other_cost !== undefined) {
      const other = Number(dto.other_cost) || 0;
      totals = { other_cost: other, total: Number(so.subtotal) - Number(so.discount) + Number(so.tax_total) + other };
    }
    const updated = await this.prisma.sales_order.update({
      where: { id },
      data: {
        ...(dto.customer_id ? { customer_id: dto.customer_id } : {}),
        ...(dto.quote_id !== undefined ? { quote_id: dto.quote_id || null } : {}),
        ...(dto.order_date ? { order_date: new Date(dto.order_date) } : {}),
        ...(dto.est_delivery !== undefined ? { est_delivery: dto.est_delivery ? new Date(dto.est_delivery) : null } : {}),
        ...(dto.payment_terms !== undefined ? { payment_terms: dto.payment_terms } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes || null } : {}),
        ...totals,
        ...(itemsCreate ? { items: itemsCreate } : {}),
      },
      include: { items: true },
    });
    await writeAudit(this.prisma, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'update', entity: 'sales_order', entity_id: id, summary: `Sales Order ${so.doc_no} diubah` });
    return updated;
  }

  async confirm(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const so = await this.prisma.sales_order.findFirst({ where: { id, company_id: companyId, deleted_at: null }, include: { items: true } });
    if (!so) throw new NotFoundException('Sales Order tidak ditemukan');
    if (so.status !== 'draft') throw new BadRequestException('Hanya SO draft yang dapat dikonfirmasi');
    return this.prisma.$transaction(async (tx) => {
      const reserved = await this.reserve(tx, so.id);
      const updated = await tx.sales_order.update({
        where: { id }, data: { status: 'confirmed', confirmed_at: new Date() },
      });
      await writeAudit(tx, { tenant_id: this.tenant.tenantId!, company_id: companyId, user_id: userId, action: 'confirm', entity: 'sales_order', entity_id: id, summary: `SO ${so.doc_no} dikonfirmasi — ${reserved} unit direservasi` });
      return updated;
    });
  }

  async send(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const so = await this.prisma.sales_order.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!so) throw new NotFoundException('Sales Order tidak ditemukan');
    return this.prisma.sales_order.update({ where: { id }, data: { sent_at: new Date() } });
  }

  async cancel(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const so = await this.get(id);
    if (so.status === 'cancelled') throw new BadRequestException('SO sudah dibatalkan');
    if (so.status === 'fulfilled') throw new BadRequestException('SO yang sudah terkirim penuh tidak dapat dibatalkan');
    return this.prisma.$transaction(async (tx) => {
      await tx.sales_order_item.updateMany({ where: { order_id: so.id }, data: { qty_reserved: 0 } });
      const updated = await tx.sales_order.update({
        where: { id: so.id }, data: { status: 'cancelled', cancelled_at: new Date() },
      });
      await writeAudit(tx, { tenant_id: this.tenant.tenantId!, company_id: companyId, user_id: userId, action: 'cancel', entity: 'sales_order', entity_id: id, summary: `SO ${so.doc_no} dibatalkan — reservasi dilepas` });
      return updated;
    });
  }

  async deliver(id: string, dto: { delivery_date?: string; notes?: string; items: { order_item_id: string; qty: number }[] }, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const so = await this.get(id);
    if (!['confirmed', 'partial'].includes(so.status)) {
      throw new BadRequestException('Hanya SO dikonfirmasi yang dapat dibuat pengiriman');
    }
    if (!dto.items?.length) throw new BadRequestException('Minimal satu item pengiriman');
    const itemById = new Map(so.items.map((i) => [i.id, i]));
    const txnDate = dto.delivery_date ? new Date(dto.delivery_date) : new Date();
    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'delivery_note', 'SJ-');
      const delivery = await tx.delivery_note.create({
        data: {
          tenant_id: tenantId, company_id: companyId, order_id: so.id, doc_no: docNo,
          delivery_date: txnDate, status: 'shipped', notes: dto.notes || null, created_by: userId || null,
        },
      });
      const movementItems: { product_id: string | null; qty: number }[] = [];
      let cogs = new Decimal(0);
      for (const d of dto.items) {
        const it = itemById.get(d.order_item_id);
        if (!it) throw new BadRequestException('Item tidak ditemukan di SO');
        const qty = new Decimal(d.qty);
        const remaining = new Decimal(it.qty).minus(it.qty_delivered);
        if (qty.lte(0) || qty.gt(remaining)) {
          throw new BadRequestException(`Qty ${it.description}: maks ${remaining.toString()}`);
        }
        await tx.delivery_note_item.create({
          data: {
            tenant_id: tenantId, delivery_id: delivery.id, order_item_id: it.id,
            product_id: it.product_id, description: it.description, qty,
          },
        });
        const newDelivered = new Decimal(it.qty_delivered).plus(qty);
        const newReserved = Decimal.max(new Decimal(it.qty_reserved).minus(qty), 0);
        await tx.sales_order_item.update({
          where: { id: it.id },
          data: { qty_delivered: newDelivered, qty_reserved: newReserved },
        });
        if (it.product_id) {
          movementItems.push({ product_id: it.product_id, qty: qty.toNumber() });
          if (it.product?.type === 'stock') {
            const prod = await tx.product.findUniqueOrThrow({ where: { id: it.product_id } });
            cogs = cogs.plus(qty.mul(prod.purchase_price));
          }
        }
      }
      await this.inventory.recordDocumentMovements(tx, {
        tenantId, companyId, txnDate, type: 'sale',
        sourceType: 'delivery_note', sourceId: delivery.id, sourceDocNo: docNo,
        items: movementItems,
      });
      if (cogs.gt(0)) {
        const cogsAcc = await this.posting.accountByCode(companyId, ACCOUNT_CODES.COGS);
        const invAcc = await this.posting.accountByCode(companyId, ACCOUNT_CODES.INVENTORY);
        const journal = await this.posting.post(tx, {
          tenantId, companyId, sourceType: 'delivery_note', sourceId: delivery.id,
          txnDate, description: `HPP pengiriman ${docNo} (${so.doc_no})`, reference: so.doc_no,
          lines: [
            { account_id: cogsAcc.id, debit: cogs, description: `HPP ${docNo}` },
            { account_id: invAcc.id, credit: cogs, description: `Persediaan ${docNo}` },
          ],
          createdBy: userId,
        });
        await tx.delivery_note.update({ where: { id: delivery.id }, data: { posted_journal_id: journal.id } });
      }
      const items = await tx.sales_order_item.findMany({ where: { order_id: so.id } });
      const allDelivered = items.every((i) => new Decimal(i.qty_delivered).gte(i.qty));
      await tx.sales_order.update({
        where: { id: so.id },
        data: { status: allDelivered ? 'fulfilled' : 'partial' },
      });
      await writeAudit(tx, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'create', entity: 'delivery_note', entity_id: delivery.id, summary: `Pengiriman ${docNo} untuk ${so.doc_no}` });
      return delivery;
    });
  }

  async createInvoice(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const so = await this.get(id);
    if (so.invoice) return so.invoice;
    if (!['confirmed', 'partial', 'fulfilled'].includes(so.status)) {
      throw new BadRequestException('Konfirmasi SO terlebih dahulu sebelum membuat invoice');
    }
    const billable = so.items.filter((i) => Number(i.qty_delivered) > 0);
    const itemsToBill = billable.length > 0 ? billable : so.items;
    if (billable.length === 0 && so.status !== 'fulfilled') {
      throw new BadRequestException('Belum ada item terkirim — buat pengiriman terlebih dahulu');
    }
    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'sales_invoice');
      const due = new Date(Date.now() + (so.payment_terms ?? 30) * 864e5);
      const invoice = await tx.sales_invoice.create({
        data: {
          tenant_id: tenantId, company_id: companyId, customer_id: so.customer_id, doc_no: docNo,
          invoice_date: new Date(), due_date: due,
          subtotal: so.subtotal, tax_total: so.tax_total,
          other_cost: so.other_cost,
          total: so.total, outstanding: 0, status: 'draft',
          notes: `Dari Sales Order ${so.doc_no}${so.notes ? `\n${so.notes}` : ''}`,
          created_by: userId || null,
          items: {
            create: itemsToBill.map((it, i) => ({
              tenant_id: tenantId,
              product_id: it.product_id, description: it.description,
              qty: billable.length > 0 ? it.qty_delivered : it.qty,
              unit_price: it.unit_price, discount: it.discount,
              tax_code_id: it.tax_code_id, tax_amount: it.tax_amount,
              line_total: it.line_total, sort_order: i,
            })),
          },
        },
      });
      await tx.sales_order.update({ where: { id: so.id }, data: { invoice_id: invoice.id } });
      await writeAudit(tx, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'create', entity: 'sales_invoice', entity_id: invoice.id, summary: `Invoice ${docNo} dari ${so.doc_no}` });
      return invoice;
    });
  }

  async remove(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const so = await this.get(id);
    if (so.deliveries.length > 0) {
      throw new BadRequestException('SO yang sudah memiliki pengiriman dibatalkan, bukan dihapus');
    }
    if (so.status === 'confirmed' || so.status === 'partial') {
      // Lepas reservasi saat dihapus — sesuai catatan di desain modal hapus
      await this.prisma.sales_order_item.updateMany({ where: { order_id: so.id }, data: { qty_reserved: 0 } });
    }
    if (so.status === 'fulfilled') throw new BadRequestException('SO terpenuhi tidak dapat dihapus');
    await this.prisma.sales_order.update({ where: { id }, data: { deleted_at: new Date() } });
    await writeAudit(this.prisma, { tenant_id: this.tenant.tenantId!, company_id: companyId, user_id: userId, action: 'delete', entity: 'sales_order', entity_id: id, summary: `SO ${so.doc_no} dihapus — reservasi dilepas` });
    return { ok: true };
  }
}
