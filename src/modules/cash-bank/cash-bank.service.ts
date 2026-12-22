import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  Injectable,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { ACCOUNT_CODES } from '../accounting/coa-template';
import { NumberingService } from '../accounting/numbering.service';
import { PostingService } from '../accounting/posting.service';
import { CreateCashAccountDto, CreateCashTransactionDto, CreateTransferDto } from './dto/cashbank.dto';

@Injectable()
export class CashBankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
  ) {}

  // ── accounts ──────────────────────────────────────────────

  async listAccounts() {
    const companyId = this.tenant.requireCompanyId();
    const accounts = await this.prisma.cash_account.findMany({
      where: { company_id: companyId, deleted_at: null },
      include: { account: { select: { id: true, code: true, name: true } } },
      orderBy: { created_at: 'asc' },
    });
    // running balance per cash account from journal lines
    const balances = await this.prisma.journal_line.groupBy({
      by: ['account_id'],
      where: { journal: { company_id: companyId, status: 'posted' }, account_id: { in: accounts.map((a) => a.account_id) } },
      _sum: { debit: true, credit: true },
    });
    const map = new Map(balances.map((b) => [b.account_id, new Decimal(b._sum.debit ?? 0).minus(b._sum.credit ?? 0)]));
    // tanggal mutasi terakhir per cash account
    const lastTxns = await this.prisma.cash_transaction.groupBy({
      by: ['cash_account_id'],
      where: { company_id: companyId, cash_account_id: { in: accounts.map((a) => a.id) } },
      _max: { txn_date: true },
    });
    const lastMap = new Map(lastTxns.map((t) => [t.cash_account_id, t._max.txn_date]));
    return accounts.map((a) => ({
      ...a,
      balance: map.get(a.account_id) ?? new Decimal(0),
      last_txn_date: lastMap.get(a.id) ?? null,
    }));
  }

  /** Ringkasan untuk stat cards halaman Akun Kas & Bank. */
  async summary() {
    const companyId = this.tenant.requireCompanyId();
    const accounts = await this.prisma.cash_account.findMany({
      where: { company_id: companyId, deleted_at: null },
      select: { id: true, type: true, account_id: true },
    });
    const balances = await this.prisma.journal_line.groupBy({
      by: ['account_id'],
      where: { journal: { company_id: companyId, status: 'posted' }, account_id: { in: accounts.map((a) => a.account_id) } },
      _sum: { debit: true, credit: true },
    });
    const balMap = new Map(balances.map((b) => [b.account_id, new Decimal(b._sum.debit ?? 0).minus(b._sum.credit ?? 0)]));
    const total = accounts.reduce((acc, a) => acc.plus(balMap.get(a.account_id) ?? new Decimal(0)), new Decimal(0));
    const unrecon = await this.prisma.cash_transaction.aggregate({
      where: { company_id: companyId, reconciled_status: 'unrecon' },
      _sum: { amount: true },
    });
    return {
      total,
      bank_count: accounts.filter((a) => a.type === 'bank').length,
      cash_count: accounts.filter((a) => a.type === 'cash').length,
      unreconciled_total: unrecon._sum.amount ?? 0,
    };
  }

  async createAccount(dto: CreateCashAccountDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const gl = await this.prisma.account.findFirst({ where: { id: dto.account_id, company_id: companyId, is_posting: true } });
    if (!gl) throw new BadRequestException({ code: 'ACCOUNT_NOT_FOUND', message: 'Akun GL tidak valid' });
    if (!gl.code.startsWith('1-11')) {
      throw new BadRequestException({ code: 'NOT_CASH_ACCOUNT', message: `Akun ${gl.code} ${gl.name} bukan akun kas/bank (harus di range 1-11xx)` });
    }
    const used = await this.prisma.cash_account.findFirst({
      where: { company_id: companyId, account_id: gl.id },
    });
    if (used && !used.deleted_at) {
      throw new BadRequestException({ code: 'ACCOUNT_ALREADY_USED', message: `Akun ${gl.code} ${gl.name} sudah dipakai akun kas/bank lain` });
    }
    if (dto.account_no) {
      const dupNo = await this.prisma.cash_account.findFirst({
        where: { company_id: companyId, account_no: dto.account_no, deleted_at: null },
      });
      if (dupNo) {
        throw new BadRequestException({ code: 'ACCOUNT_NO_USED', message: `No. rekening ${dto.account_no} sudah dipakai akun kas/bank lain` });
      }
    }
    if (used) {
      // Unique (company_id, account_id) juga berlaku untuk baris terhapus —
      // hidupkan kembali soft-delete daripada insert baru, riwayat tetap tertaut.
      return this.prisma.cash_account.update({
        where: { id: used.id },
        data: { ...dto, deleted_at: null, is_active: true },
        include: { account: { select: { code: true, name: true } } },
      });
    }
    return this.prisma.cash_account.create({
      data: { tenant_id: tenantId, company_id: companyId, ...dto },
      include: { account: { select: { code: true, name: true } } },
    });
  }

  async updateAccount(id: string, dto: { is_active?: boolean; bank_name?: string; account_no?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const acc = await this.prisma.cash_account.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!acc) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Akun kas/bank tidak ditemukan' });
    return this.prisma.cash_account.update({
      where: { id },
      data: {
        ...(dto.is_active !== undefined ? { is_active: dto.is_active } : {}),
        ...(dto.bank_name !== undefined ? { bank_name: dto.bank_name || null } : {}),
        ...(dto.account_no !== undefined ? { account_no: dto.account_no || null } : {}),
      },
      include: { account: { select: { code: true, name: true } } },
    });
  }

  async removeAccount(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const acc = await this.prisma.cash_account.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: { account: { select: { code: true, name: true } } },
    });
    if (!acc) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Akun kas/bank tidak ditemukan' });
    const [txns, custPays, suppPays, exps, trOut, trIn] = await Promise.all([
      this.prisma.cash_transaction.count({ where: { cash_account_id: id } }),
      this.prisma.customer_payment.count({ where: { cash_account_id: id } }),
      this.prisma.supplier_payment.count({ where: { cash_account_id: id } }),
      this.prisma.expense.count({ where: { cash_account_id: id } }),
      this.prisma.bank_transfer.count({ where: { from_account_id: id } }),
      this.prisma.bank_transfer.count({ where: { to_account_id: id } }),
    ]);
    const used = txns + custPays + suppPays + exps + trOut + trIn;
    if (used > 0) {
      throw new ConflictException({
        code: 'ACCOUNT_HAS_TRANSACTIONS',
        message: `Akun ${acc.account.code} ${acc.account.name} memiliki ${used} riwayat transaksi — nonaktifkan saja agar histori tidak rusak`,
      });
    }
    await this.prisma.cash_account.update({ where: { id }, data: { deleted_at: new Date() } });
    return { deleted: true };
  }

  // ── transactions ──────────────────────────────────────────

  async listTransactions(q: PaginationQuery, filters: { cash_account_id?: string; direction?: string; recon?: string; from?: string; to?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(filters.cash_account_id ? { cash_account_id: filters.cash_account_id } : {}),
      ...(filters.direction ? { direction: filters.direction } : {}),
      ...(filters.recon ? { reconciled_status: filters.recon } : {}),
      ...(filters.from || filters.to
        ? { txn_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search ? { OR: [{ doc_no: { contains: q.search, mode: 'insensitive' as const } }, { description: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.cash_transaction.findMany({
        where,
        include: {
          cash_account: { include: { account: { select: { code: true, name: true } } } },
          contact: { select: { id: true, name: true } },
        },
        orderBy: [{ txn_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.cash_transaction.count({ where }),
    ]);
    return { data, meta: pageMeta(total, q.page!, q.limit!) };
  }

  /**
   * Cash transaction — posted immediately:
   *   in:  Dr Kas / Cr offset account (default Pendapatan Lain)
   *   out: Dr offset account (default Beban Lain) / Cr Kas
   */
  async createTransaction(dto: CreateCashTransactionDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const cashAccount = await this.prisma.cash_account.findFirst({
      where: { id: dto.cash_account_id, company_id: companyId },
    });
    if (!cashAccount) throw new BadRequestException({ code: 'CASH_ACCOUNT_NOT_FOUND', message: 'Akun kas tidak ditemukan' });

    const defaultCode = dto.direction === 'in' ? ACCOUNT_CODES.OTHER_INCOME : ACCOUNT_CODES.OTHER_EXPENSE;
    const offsetAccount = dto.account_id
      ? await this.prisma.account.findFirst({ where: { id: dto.account_id, company_id: companyId, is_posting: true } })
      : await this.posting.accountByCode(companyId, defaultCode);
    if (!offsetAccount) throw new BadRequestException({ code: 'OFFSET_NOT_FOUND', message: 'Akun lawan tidak valid' });

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'cash_transaction');
      const trx = await tx.cash_transaction.create({
        data: {
          tenant_id: tenantId, company_id: companyId,
          cash_account_id: cashAccount.id, doc_no: docNo,
          txn_date: new Date(dto.txn_date), direction: dto.direction,
          amount: dto.amount, contact_id: dto.contact_id,
          account_id: offsetAccount.id, description: dto.description,
          reference: dto.reference, created_by: userId,
        },
      });
      const journal = await this.posting.post(tx, {
        tenantId, companyId,
        sourceType: 'cash_transaction', sourceId: trx.id,
        txnDate: new Date(dto.txn_date),
        description: dto.description ?? `Mutasi ${docNo}`,
        createdBy: userId,
        lines:
          dto.direction === 'in'
            ? [
                { account_id: cashAccount.account_id, debit: dto.amount, description: `Terima ${docNo}` },
                { account_id: offsetAccount.id, credit: dto.amount, description: dto.description },
              ]
            : [
                { account_id: offsetAccount.id, debit: dto.amount, description: dto.description },
                { account_id: cashAccount.account_id, credit: dto.amount, description: `Keluar ${docNo}` },
              ],
      });
      const updated = await tx.cash_transaction.update({ where: { id: trx.id }, data: { journal_id: journal.id } });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'cash_transaction', entity_id: trx.id,
        summary: `Mutasi ${docNo} ${dto.direction} Rp ${dto.amount} → ${journal.doc_no}`,
      });
      return updated;
    });
  }

  /** Bank transfer → Dr Kas tujuan / Cr Kas asal + paired cash_transaction rows. */
  async createTransfer(dto: CreateTransferDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    if (dto.from_account_id === dto.to_account_id) {
      throw new BadRequestException({ code: 'SAME_ACCOUNT', message: 'Akun asal dan tujuan harus berbeda' });
    }
    const [from, to] = await Promise.all([
      this.prisma.cash_account.findFirst({ where: { id: dto.from_account_id, company_id: companyId } }),
      this.prisma.cash_account.findFirst({ where: { id: dto.to_account_id, company_id: companyId } }),
    ]);
    if (!from || !to) throw new BadRequestException({ code: 'CASH_ACCOUNT_NOT_FOUND', message: 'Akun kas tidak ditemukan' });

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'bank_transfer');
      const transfer = await tx.bank_transfer.create({
        data: {
          tenant_id: tenantId, company_id: companyId,
          from_account_id: from.id, to_account_id: to.id,
          doc_no: docNo, amount: dto.amount, txn_date: new Date(dto.txn_date),
          reference: dto.reference, description: dto.description,
        },
      });
      const journal = await this.posting.post(tx, {
        tenantId, companyId,
        sourceType: 'bank_transfer', sourceId: transfer.id,
        txnDate: new Date(dto.txn_date),
        description: dto.description ?? `Transfer ${docNo} ${from.bank_name ?? ''} → ${to.bank_name ?? ''}`,
        createdBy: userId,
        lines: [
          { account_id: to.account_id, debit: dto.amount, description: `Masuk ${docNo}` },
          { account_id: from.account_id, credit: dto.amount, description: `Keluar ${docNo}` },
        ],
      });
      const [outTrx, inTrx] = await Promise.all([
        tx.cash_transaction.create({
          data: {
            tenant_id: tenantId, company_id: companyId, cash_account_id: from.id,
            doc_no: `${docNo}-OUT`, txn_date: new Date(dto.txn_date), direction: 'out',
            amount: dto.amount, category: 'transfer', source_type: 'bank_transfer', source_id: transfer.id,
            description: dto.description ?? `Transfer ke ${to.bank_name ?? to.account_no}`,
            reference: dto.reference, journal_id: journal.id,
          },
        }),
        tx.cash_transaction.create({
          data: {
            tenant_id: tenantId, company_id: companyId, cash_account_id: to.id,
            doc_no: `${docNo}-IN`, txn_date: new Date(dto.txn_date), direction: 'in',
            amount: dto.amount, category: 'transfer', source_type: 'bank_transfer', source_id: transfer.id,
            description: dto.description ?? `Transfer dari ${from.bank_name ?? from.account_no}`,
            reference: dto.reference, journal_id: journal.id,
          },
        }),
      ]);
      const updated = await tx.bank_transfer.update({ where: { id: transfer.id }, data: { journal_id: journal.id } });
      void outTrx; void inTrx;
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'bank_transfer', entity_id: transfer.id,
        summary: `Transfer ${docNo} Rp ${dto.amount} → ${journal.doc_no}`,
      });
      return updated;
    });
  }

  listTransfers(q: PaginationQuery) {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.bank_transfer.findMany({
      where: { company_id: companyId },
      include: { from_account: true, to_account: true },
      orderBy: { txn_date: 'desc' },
      skip: (q.page! - 1) * q.limit!,
      take: q.limit,
    });
  }
}
