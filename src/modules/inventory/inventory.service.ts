import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { ACCOUNT_CODES } from '../accounting/coa-template';
import { NumberingService } from '../accounting/numbering.service';
import { PostingService } from '../accounting/posting.service';
import { CreateStockOpnameDto } from './dto/inventory.dto';

type Tx = Prisma.TransactionClient;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
  ) {}

  async listMovements(
    q: PaginationQuery,
    filters: { product_id?: string; type?: string; from?: string; to?: string },
  ) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(filters.product_id ? { product_id: filters.product_id } : {}),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.from || filters.to
        ? {
            txn_date: {
              ...(filters.from ? { gte: new Date(filters.from) } : {}),
              ...(filters.to ? { lte: new Date(filters.to) } : {}),
            },
          }
        : {}),
      ...(q.search
        ? {
            OR: [
              { doc_no: { contains: q.search, mode: 'insensitive' as const } },
              { source_doc_no: { contains: q.search, mode: 'insensitive' as const } },
              { product: { name: { contains: q.search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.stock_movement.findMany({
        where,
        orderBy: [{ txn_date: 'desc' }, { created_at: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
        include: { product: { select: { id: true, code: true, name: true, unit: true } } },
      }),
      this.prisma.stock_movement.count({ where }),
    ]);
    return { data, meta: pageMeta(total, q.page!, q.limit!) };
  }

  /**
   * Catat mutasi stok untuk item dokumen (invoice/bill) — dipanggil di dalam
   * transaksi posting dokumen. Hanya produk type 'stock' yang dimutasi.
   */
  async recordDocumentMovements(
    tx: Tx,
    params: {
      tenantId: string;
      companyId: string;
      txnDate: Date;
      type: 'sale' | 'purchase';
      sourceType: string;
      sourceId: string;
      sourceDocNo: string;
      /** true saat void → arah mutasi dibalik (stok dikembalikan). */
      reverse?: boolean;
      items: { product_id: string | null; qty: Decimal | number }[];
    },
  ) {
    const { tenantId, companyId } = params;
    const productIds = [...new Set(params.items.map((i) => i.product_id).filter((x): x is string => Boolean(x)))];
    if (productIds.length === 0) return;

    const products = await tx.product.findMany({
      where: { id: { in: productIds }, company_id: companyId, type: 'stock' },
    });
    if (products.length === 0) return;
    const byId = new Map(products.map((p) => [p.id, p]));

    for (const item of params.items) {
      const product = item.product_id ? byId.get(item.product_id) : undefined;
      if (!product) continue;
      const qty = new Decimal(item.qty);
      if (qty.lte(0)) continue;
      let signed = params.type === 'purchase' ? qty : qty.neg();
      if (params.reverse) signed = signed.neg();
      const balanceAfter = new Decimal(product.stock).plus(signed);
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'stock_movement', 'MOV-2025-');
      await tx.stock_movement.create({
        data: {
          tenant_id: tenantId,
          company_id: companyId,
          doc_no: docNo,
          txn_date: params.txnDate,
          product_id: product.id,
          type: params.type,
          qty: signed,
          balance_after: balanceAfter,
          source_type: params.sourceType,
          source_id: params.sourceId,
          source_doc_no: params.sourceDocNo,
        },
      });
      const updated = await tx.product.update({ where: { id: product.id }, data: { stock: balanceAfter } });
      product.stock = updated.stock;
    }
  }

  /**
   * Stok opname → mutasi 'opname' per selisih + jurnal penyesuaian:
   *   selisih kurang: Dr Beban Lain-lain / Cr Persediaan
   *   selisih lebih:  Dr Persediaan / Cr Pendapatan Lain-lain
   * Nilai selisih = diff qty × purchase_price produk.
   */
  async createOpname(dto: CreateStockOpnameDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    if (!dto.items?.length) {
      throw new BadRequestException({ code: 'EMPTY_ITEMS', message: 'Minimal satu produk dihitung' });
    }

    const productIds = [...new Set(dto.items.map((i) => i.product_id))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, company_id: companyId, deleted_at: null },
    });
    if (products.length !== productIds.length) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Sebagian produk tidak ditemukan' });
    }
    const byId = new Map(products.map((p) => [p.id, p]));
    const opnameDate = new Date(dto.opname_date);

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'stock_opname', 'OPN-2025-');
      const defaultInventory = await this.posting.accountByCode(companyId, ACCOUNT_CODES.INVENTORY);
      const shrinkAccount = await this.posting.accountByCode(companyId, ACCOUNT_CODES.OTHER_EXPENSE);
      const surplusAccount = await this.posting.accountByCode(companyId, ACCOUNT_CODES.OTHER_INCOME);

      const journalLines: { account_id: string; debit?: Decimal; credit?: Decimal; description: string }[] = [];
      const itemRows: {
        product_id: string; system_qty: Decimal; physical_qty: Decimal; diff: Decimal; unit_cost: Decimal;
      }[] = [];

      for (const it of dto.items) {
        const product = byId.get(it.product_id)!;
        const system = new Decimal(product.stock);
        const physical = new Decimal(it.physical_qty);
        const diff = physical.minus(system);
        itemRows.push({
          product_id: product.id, system_qty: system, physical_qty: physical,
          diff, unit_cost: new Decimal(product.purchase_price),
        });
        if (diff.isZero()) continue;

        const value = diff.abs().times(product.purchase_price);
        const invAccountId = product.inventory_account_id ?? defaultInventory.id;
        if (diff.lt(0)) {
          journalLines.push(
            { account_id: shrinkAccount.id, debit: value, description: `Selisih opname ${product.name} ${docNo}` },
            { account_id: invAccountId, credit: value, description: `Persediaan ${product.name} ${docNo}` },
          );
        } else {
          journalLines.push(
            { account_id: invAccountId, debit: value, description: `Persediaan ${product.name} ${docNo}` },
            { account_id: surplusAccount.id, credit: value, description: `Selisih opname ${product.name} ${docNo}` },
          );
        }
      }

      // jurnal hanya bila ada selisih bernilai
      const journal = journalLines.length
        ? await this.posting.post(tx, {
            tenantId, companyId,
            sourceType: 'stock_opname',
            sourceId: docNo,
            txnDate: opnameDate,
            description: `Stok opname ${docNo}`,
            createdBy: userId,
            lines: journalLines,
          })
        : null;

      const opname = await tx.stock_opname.create({
        data: {
          tenant_id: tenantId, company_id: companyId, doc_no: docNo,
          opname_date: opnameDate, notes: dto.notes, journal_id: journal?.id, created_by: userId,
          items: { create: itemRows },
        },
        include: { items: true },
      });

      for (const r of itemRows) {
        if (r.diff.isZero()) continue;
        const movDocNo = await this.numbering.next(tx, companyId, tenantId, 'stock_movement', 'MOV-2025-');
        await tx.stock_movement.create({
          data: {
            tenant_id: tenantId, company_id: companyId, doc_no: movDocNo,
            txn_date: opnameDate, product_id: r.product_id, type: 'opname',
            qty: r.diff, balance_after: r.physical_qty,
            source_type: 'stock_opname', source_id: opname.id, source_doc_no: docNo,
          },
        });
        await tx.product.update({ where: { id: r.product_id }, data: { stock: r.physical_qty } });
      }

      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'create', entity: 'stock_opname', entity_id: opname.id,
        summary: `Opname ${docNo} diposting${journal ? ` → ${journal.doc_no}` : ' (tanpa selisih)'}`,
      });
      return { opname, journal };
    });
  }
}
