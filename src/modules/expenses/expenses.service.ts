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
import { CreateExpenseDto } from './dto/expenses.dto';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly numbering: NumberingService,
    private readonly posting: PostingService,
  ) {}

  async list(q: PaginationQuery, filters: { status?: string; category?: string; cash_account_id?: string; from?: string; to?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.cash_account_id ? { cash_account_id: filters.cash_account_id } : {}),
      ...(filters.from || filters.to
        ? { expense_date: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          } }
        : {}),
      ...(q.search
        ? { OR: [
            { doc_no: { contains: q.search, mode: 'insensitive' as const } },
            { notes: { contains: q.search, mode: 'insensitive' as const } },
            { category: { contains: q.search, mode: 'insensitive' as const } },
            { payee: { contains: q.search, mode: 'insensitive' as const } },
            { contact: { name: { contains: q.search, mode: 'insensitive' as const } } },
          ] }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        include: {
          contact: { select: { id: true, name: true } },
          cash_account: { select: { bank_name: true, account_no: true, account: { select: { code: true, name: true } } } },
          items: true,
        },
        orderBy: [{ expense_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.expense.count({ where }),
    ]);

    // Summary bulan berjalan (tidak ikut filter list).
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthWhere = { company_id: companyId, expense_date: { gte: monthStart }, status: { not: 'cancelled' } };
    const [monthAgg, pendingCount, reimbursableAgg] = await Promise.all([
      this.prisma.expense.aggregate({ where: monthWhere, _sum: { total: true } }),
      this.prisma.expense.count({ where: { ...monthWhere, status: 'draft' } }),
      this.prisma.expense.aggregate({ where: { ...monthWhere, is_reimbursable: true }, _sum: { total: true } }),
    ]);
    const monthTotal = monthAgg._sum.total ?? new Decimal(0);
    const dailyAvg = monthTotal.div(new Decimal(now.getDate()));

    return {
      data,
      meta: pageMeta(total, q.page!, q.limit!),
      summary: {
        month_total: monthTotal,
        pending_count: pendingCount,
        reimbursable_total: reimbursableAgg._sum.total ?? 0,
        daily_avg: dailyAvg,
      },
    };
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const expense = await this.prisma.expense.findFirst({
      where: { id, company_id: companyId },
      include: {
        contact: true,
        items: { include: { account: { select: { code: true, name: true } } } },
        cash_account: { include: { account: { select: { code: true, name: true } } } },
        journal_entry: { include: { lines: { include: { account: { select: { code: true, name: true } } } } } },
      },
    });
    if (!expense) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pengeluaran tidak ditemukan' });
    return expense;
  }

  async create(dto: CreateExpenseDto, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    if (!dto.items?.length) {
      throw new BadRequestException({ code: 'NO_ITEMS', message: 'Pengeluaran minimal 1 item' });
    }
    const subtotal = dto.items.reduce((a, i) => a.plus(i.amount), new Decimal(0));
    const taxTotal = new Decimal(dto.tax_total ?? 0);
    const total = subtotal.plus(taxTotal);

    return this.prisma.$transaction(async (tx) => {
      const docNo = await this.numbering.next(tx, companyId, tenantId, 'expense');
      return tx.expense.create({
        data: {
          tenant_id: tenantId, company_id: companyId,
          contact_id: dto.contact_id, doc_no: docNo,
          expense_date: new Date(dto.expense_date),
          subtotal, tax_total: taxTotal, total, status: 'draft',
          payment_method: dto.payment_method ?? 'cash',
          cash_account_id: dto.cash_account_id,
          category: dto.category, payee: dto.payee,
          is_reimbursable: dto.is_reimbursable ?? false,
          notes: dto.notes, created_by: userId,
          items: {
            create: dto.items.map((it, i) => ({ ...it, tenant_id: tenantId, sort_order: i })),
          },
        },
        include: { items: true },
      });
    });
  }

  /** Post expense → Dr Beban (per item) / Cr Kas (cash) atau Cr Hutang (credit). */
  async post(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const expense = await this.prisma.expense.findFirst({
      where: { id, company_id: companyId },
      include: { items: true, cash_account: true },
    });
    if (!expense) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pengeluaran tidak ditemukan' });
    if (expense.status !== 'draft') {
      throw new ConflictException({ code: 'NOT_DRAFT', message: `Pengeluaran ${expense.doc_no} berstatus ${expense.status}` });
    }

    let creditAccountId: string;
    let cashAccount: { id: string; account_id: string } | null = null;
    if (expense.payment_method === 'credit') {
      creditAccountId = (await this.posting.accountByCode(companyId, ACCOUNT_CODES.AP)).id;
    } else {
      cashAccount = expense.cash_account_id
        ? await this.prisma.cash_account.findFirst({ where: { id: expense.cash_account_id, company_id: companyId } })
        : await this.prisma.cash_account.findFirst({ where: { company_id: companyId, is_active: true } });
      if (!cashAccount) {
        throw new BadRequestException({ code: 'NO_CASH_ACCOUNT', message: 'Belum ada akun kas/bank' });
      }
      creditAccountId = cashAccount.account_id;
    }

    return this.prisma.$transaction(async (tx) => {
      const journal = await this.posting.post(tx, {
        tenantId, companyId,
        sourceType: 'expense', sourceId: expense.id,
        txnDate: expense.expense_date,
        description: `Pengeluaran ${expense.doc_no}`,
        createdBy: userId,
        lines: [
          ...expense.items.map((it) => ({ account_id: it.account_id, debit: it.amount, description: it.description })),
          ...(new Decimal(expense.tax_total).gt(0)
            ? [{ account_id: (await this.posting.accountByCode(companyId, ACCOUNT_CODES.PPN_IN)).id, debit: expense.tax_total, description: `PPN Masukan ${expense.doc_no}` }]
            : []),
          { account_id: creditAccountId, credit: expense.total, description: `Pembayaran ${expense.doc_no}` },
        ],
      });
      if (cashAccount) {
        await tx.cash_transaction.create({
          data: {
            tenant_id: tenantId, company_id: companyId,
            cash_account_id: cashAccount.id, doc_no: expense.doc_no,
            txn_date: expense.expense_date, direction: 'out', amount: expense.total,
            contact_id: expense.contact_id, category: 'payment',
            source_type: 'expense', source_id: expense.id,
            description: `Pengeluaran ${expense.doc_no}${expense.payee ? ` — ${expense.payee}` : ''}`,
            journal_id: journal.id, created_by: userId,
          },
        });
      }
      const updated = await tx.expense.update({
        where: { id: expense.id },
        data: { status: 'posted', posted_journal_id: journal.id },
      });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'post', entity: 'expense', entity_id: expense.id,
        summary: `Pengeluaran ${expense.doc_no} diposting → ${journal.doc_no}`,
      });
      return { expense: updated, journal };
    });
  }

  async void(id: string, userId: string) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const expense = await this.prisma.expense.findFirst({ where: { id, company_id: companyId } });
    if (!expense) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pengeluaran tidak ditemukan' });
    if (expense.status === 'cancelled') {
      throw new ConflictException({ code: 'ALREADY_CANCELLED', message: 'Sudah dibatalkan' });
    }
    return this.prisma.$transaction(async (tx) => {
      if (expense.posted_journal_id) await this.posting.reverse(tx, expense.posted_journal_id, userId);
      await tx.cash_transaction.deleteMany({ where: { source_type: 'expense', source_id: id } });
      const updated = await tx.expense.update({ where: { id }, data: { status: 'cancelled' } });
      await writeAudit(tx, {
        tenant_id: tenantId, company_id: companyId, user_id: userId,
        action: 'void', entity: 'expense', entity_id: id, summary: `Pengeluaran ${expense.doc_no} dibatalkan`,
      });
      return updated;
    });
  }
}
