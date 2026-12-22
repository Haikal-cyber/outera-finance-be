import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { NumberingService } from '../accounting/numbering.service';

interface QuoteItemInput {
  product_id?: string;
  description: string;
  qty: number;
  unit_price: number;
  discount_pct?: number;
  tax_code_id?: string;
  tax_amount?: number;
}

interface QuoteInput {
  customer_id: string;
  quote_date: string;
  valid_until: string;
  reference?: string;
  payment_terms?: number;
  notes?: string;
  other_cost?: number;
  items: QuoteItemInput[];
  send?: boolean;
}

@Injectable()
export class SalesQuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
  ) {}

  private displayStatus(q: { status: string; valid_until: Date }) {
    if ((q.status === 'draft' || q.status === 'sent') && q.valid_until < new Date()) return 'expired';
    return q.status;
  }

  async list(q: PaginationQuery, filters: { status?: string; from?: string; to?: string; open?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const now = new Date();
    const where = {
      company_id: companyId,
      deleted_at: null,
      ...(filters.status
        ? filters.status === 'expired'
          ? { status: { in: ['draft', 'sent'] }, valid_until: { lt: now } }
          : { status: filters.status }
        : {}),
      ...(filters.open === 'true' ? { status: { in: ['draft', 'sent'] }, valid_until: { gte: now } } : {}),
      ...(filters.from || filters.to
        ? { quote_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { reference: { contains: q.search, mode: 'insensitive' as const } }, { customer: { name: { contains: q.search, mode: 'insensitive' as const } } }] }
        : {}),
    };
    const [data, total, pipeline] = await Promise.all([
      this.prisma.sales_quote.findMany({
        where,
        include: { customer: { select: { id: true, code: true, name: true } } },
        orderBy: [{ quote_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.sales_quote.count({ where }),
      this.prisma.sales_quote.aggregate({
        _sum: { total: true },
        where: { ...where, status: { in: ['draft', 'sent'] }, valid_until: { gte: now } },
      }),
    ]);
    return {
      data: data.map((r) => ({ ...r, display_status: this.displayStatus(r) })),
      meta: pageMeta(total, q.page!, q.limit!),
      pipeline_total: pipeline._sum.total ?? 0,
    };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const q = await this.prisma.sales_quote.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: {
        customer: true,
        items: { orderBy: { sort_order: 'asc' }, include: { product: { select: { id: true, name: true, code: true } }, tax_code: { select: { id: true, code: true, name: true } } } },
        sales_orders: { select: { id: true, doc_no: true, order_date: true, status: true } },
      },
    });
    if (!q) throw new NotFoundException('Penawaran tidak ditemukan');
    let created_by_name: string | null = null;
    if (q.created_by) {
      const u = await this.prisma.app_user.findUnique({ where: { id: q.created_by }, select: { full_name: true } });
      created_by_name = u?.full_name ?? null;
    }
    return { ...q, display_status: this.displayStatus(q), created_by_name };
  }

  private async buildItems(tenantId: string, items: QuoteItemInput[]) {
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

  async create(dto: QuoteInput, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    if (!dto.items?.length) throw new BadRequestException('Minimal satu item');
    const customer = await this.prisma.contact.findFirst({
      where: { id: dto.customer_id, company_id: companyId, is_customer: true, deleted_at: null },
    });
    if (!customer) throw new BadRequestException('Pelanggan tidak ditemukan');
    const { built, subtotal, discount, taxTotal } = await this.buildItems(tenantId, dto.items);
    const other = Number(dto.other_cost) || 0;
    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'sales_quote', 'QUO-');
      const send = !!dto.send;
      const quote = await tx.sales_quote.create({
        data: {
          tenant_id: tenantId, company_id: companyId, customer_id: customer.id, doc_no: docNo,
          quote_date: new Date(dto.quote_date), valid_until: new Date(dto.valid_until),
          reference: dto.reference || null, payment_terms: dto.payment_terms ?? 30,
          status: send ? 'sent' : 'draft', sent_at: send ? new Date() : null,
          subtotal, discount, tax_total: taxTotal, other_cost: other,
          total: subtotal - discount + taxTotal + other,
          notes: dto.notes || null, created_by: userId || null,
          revisions: [{ rev: 1, date: new Date().toISOString().slice(0, 10), note: send ? 'Dibuat & dikirim' : 'Dibuat sebagai draft', by: userId }],
          items: { create: built },
        },
        include: { items: true },
      });
      await writeAudit(tx, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'create', entity: 'sales_quote', entity_id: quote.id, summary: `Penawaran ${docNo} dibuat (${quote.status})` });
      return quote;
    });
  }

  async update(id: string, dto: Partial<QuoteInput>, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const q = await this.prisma.sales_quote.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!q) throw new NotFoundException('Penawaran tidak ditemukan');
    if (!['draft', 'sent', 'accepted'].includes(q.status)) {
      throw new BadRequestException(`Penawaran berstatus ${q.status} tidak dapat diubah`);
    }
    let totals: any = {};
    let itemsCreate: any;
    if (dto.items) {
      if (!dto.items.length) throw new BadRequestException('Minimal satu item');
      const { built, subtotal, discount, taxTotal } = await this.buildItems(tenantId, dto.items);
      const other = dto.other_cost !== undefined ? Number(dto.other_cost) || 0 : Number(q.other_cost);
      totals = { subtotal, discount, tax_total: taxTotal, other_cost: other, total: subtotal - discount + taxTotal + other };
      itemsCreate = { deleteMany: {}, create: built };
    } else if (dto.other_cost !== undefined) {
      const other = Number(dto.other_cost) || 0;
      totals = { other_cost: other, total: Number(q.subtotal) - Number(q.discount) + Number(q.tax_total) + other };
    }
    const wasSent = q.status !== 'draft';
    const rev = wasSent ? q.revision + 1 : q.revision;
    const revisions = [
      ...(Array.isArray(q.revisions) ? (q.revisions as any[]) : []),
      { rev, date: new Date().toISOString().slice(0, 10), note: wasSent ? `Revisi ${rev} — perubahan setelah terkirim` : 'Perbarui draft', by: userId },
    ];
    const updated = await this.prisma.sales_quote.update({
      where: { id },
      data: {
        ...(dto.customer_id ? { customer_id: dto.customer_id } : {}),
        ...(dto.quote_date ? { quote_date: new Date(dto.quote_date) } : {}),
        ...(dto.valid_until ? { valid_until: new Date(dto.valid_until) } : {}),
        ...(dto.reference !== undefined ? { reference: dto.reference || null } : {}),
        ...(dto.payment_terms !== undefined ? { payment_terms: dto.payment_terms } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes || null } : {}),
        ...totals,
        ...(itemsCreate ? { items: itemsCreate } : {}),
        revision: rev,
        revisions,
      },
      include: { items: true },
    });
    await writeAudit(this.prisma, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'update', entity: 'sales_quote', entity_id: id, summary: `Penawaran ${q.doc_no} diubah → Rev ${rev}` });
    return updated;
  }

  private async setStatus(id: string, status: string, extra: Record<string, any> = {}) {
    const companyId = this.tenant.requireCompanyId();
    const q = await this.prisma.sales_quote.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!q) throw new NotFoundException('Penawaran tidak ditemukan');
    return this.prisma.sales_quote.update({ where: { id }, data: { status, ...extra } });
  }

  send(id: string, userId?: string) {
    return this.setStatus(id, 'sent', { sent_at: new Date() });
  }
  accept(id: string) {
    return this.setStatus(id, 'accepted', { responded_at: new Date() });
  }
  reject(id: string) {
    return this.setStatus(id, 'rejected', { responded_at: new Date() });
  }

  async duplicate(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const q = await this.get(id);
    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'sales_quote', 'QUO-');
      const copy = await tx.sales_quote.create({
        data: {
          tenant_id: tenantId, company_id: companyId, customer_id: q.customer_id, doc_no: docNo,
          quote_date: new Date(), valid_until: new Date(Date.now() + 30 * 864e5),
          reference: q.reference, payment_terms: q.payment_terms, status: 'draft',
          subtotal: q.subtotal, discount: q.discount, tax_total: q.tax_total, other_cost: q.other_cost, total: q.total,
          notes: q.notes, created_by: userId || null,
          revisions: [{ rev: 1, date: new Date().toISOString().slice(0, 10), note: `Duplikat dari ${q.doc_no}`, by: userId }],
          items: {
            create: q.items.map((it, i) => ({
              tenant_id: tenantId, product_id: it.product_id, description: it.description, qty: it.qty,
              unit_price: it.unit_price, discount_pct: it.discount_pct, discount: it.discount,
              tax_code_id: it.tax_code_id, tax_amount: it.tax_amount, line_total: it.line_total, sort_order: i,
            })),
          },
        },
      });
      await writeAudit(tx, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'duplicate', entity: 'sales_quote', entity_id: copy.id, summary: `${docNo} duplikat dari ${q.doc_no}` });
      return copy;
    });
  }

  async convert(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const q = await this.get(id);
    if (q.status === 'converted') throw new BadRequestException('Penawaran sudah dikonversi');
    if (!['sent', 'accepted'].includes(q.status)) {
      throw new BadRequestException('Hanya penawaran terkirim/diterima yang dapat dikonversi ke Sales Order');
    }
    const stockIds = new Set(
      (await this.prisma.product.findMany({
        where: { id: { in: q.items.map((i) => i.product_id).filter((x): x is string => Boolean(x)) }, type: 'stock' },
        select: { id: true },
      })).map((p) => p.id),
    );
    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'sales_order', 'SO-');
      const so = await tx.sales_order.create({
        data: {
          tenant_id: tenantId, company_id: companyId, customer_id: q.customer_id, quote_id: q.id,
          doc_no: docNo, order_date: new Date(), status: 'confirmed', confirmed_at: new Date(),
          est_delivery: null, payment_terms: q.payment_terms,
          subtotal: q.subtotal, discount: q.discount, tax_total: q.tax_total,
          other_cost: q.other_cost, total: q.total,
          notes: q.notes, created_by: userId || null,
          items: {
            create: q.items.map((it, i) => ({
              tenant_id: tenantId, product_id: it.product_id, description: it.description, qty: it.qty,
              unit_price: it.unit_price, discount_pct: it.discount_pct, discount: it.discount,
              tax_code_id: it.tax_code_id, tax_amount: it.tax_amount, line_total: it.line_total,
              qty_reserved: it.product_id && stockIds.has(it.product_id) ? it.qty : 0, sort_order: i,
            })),
          },
        },
      });
      await tx.sales_quote.update({ where: { id: q.id }, data: { status: 'converted', responded_at: new Date() } });
      await writeAudit(tx, { tenant_id: tenantId, company_id: companyId, user_id: userId, action: 'convert', entity: 'sales_quote', entity_id: q.id, summary: `${q.doc_no} dikonversi ke ${docNo}` });
      return so;
    });
  }

  async remove(id: string, userId?: string) {
    const companyId = this.tenant.requireCompanyId();
    const q = await this.prisma.sales_quote.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!q) throw new NotFoundException('Penawaran tidak ditemukan');
    if (q.status === 'converted') {
      throw new BadRequestException('Penawaran yang sudah dikonversi ke Sales Order tidak dapat dihapus — tolak atau buat revisi sebagai gantinya');
    }
    await this.prisma.sales_quote.update({ where: { id }, data: { deleted_at: new Date() } });
    await writeAudit(this.prisma, { tenant_id: this.tenant.tenantId!, company_id: companyId, user_id: userId, action: 'delete', entity: 'sales_quote', entity_id: id, summary: `Penawaran ${q.doc_no} dihapus` });
    return { ok: true };
  }
}
