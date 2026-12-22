import { Injectable } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';

const IS_CATS = ['REVENUE', 'COGS', 'EXPENSE', 'OTHER_INCOME', 'OTHER_EXPENSE'] as const;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  /** Trial Balance — per account: period movement + ending balance. */
  async trialBalance(year: number, month?: number) {
    const companyId = this.tenant.requireCompanyId();
    const rows = await this.prisma.account_balance.findMany({
      where: { company_id: companyId, year, ...(month ? { month } : {}) },
      include: { account: { include: { category: true } } },
    });
    const byAccount = new Map<string, { account: any; debit: Decimal; credit: Decimal; balance: Decimal }>();
    for (const r of rows) {
      const cur = byAccount.get(r.account_id) ?? { account: r.account, debit: new Decimal(0), credit: new Decimal(0), balance: new Decimal(0) };
      cur.debit = cur.debit.plus(r.debit);
      cur.credit = cur.credit.plus(r.credit);
      cur.balance = cur.balance.plus(r.balance);
      byAccount.set(r.account_id, cur);
    }
    const data = [...byAccount.values()]
      .map((v) => ({
        account_id: v.account.id,
        code: v.account.code,
        name: v.account.name,
        category: v.account.category.code,
        normal_balance: v.account.normal_balance,
        debit: v.debit,
        credit: v.credit,
        balance: v.balance,
      }))
      .sort((a, b) => a.code.localeCompare(b.code));
    return {
      period: { year, month: month ?? null },
      data,
      totals: {
        debit: data.reduce((a, r) => a.plus(r.debit), new Decimal(0)),
        credit: data.reduce((a, r) => a.plus(r.credit), new Decimal(0)),
      },
    };
  }

  /** General Ledger — running balance per account, cursor pagination by (posting_date, id). */
  async generalLedger(params: { account_id: string; from?: string; to?: string; cursor?: string; limit?: number }) {
    const companyId = this.tenant.requireCompanyId();
    const limit = Math.min(params.limit ?? 50, 200);
    const cursor = params.cursor ? (JSON.parse(Buffer.from(params.cursor, 'base64').toString()) as { d: string; id: string }) : null;

    const lines = await this.prisma.journal_line.findMany({
      where: {
        account_id: params.account_id,
        journal: {
          company_id: companyId,
          status: 'posted',
          ...(params.from || params.to
            ? { posting_date: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {}),
              } }
            : {}),
          ...(cursor
            ? {
                OR: [
                  { posting_date: { gt: new Date(cursor.d) } },
                  { posting_date: new Date(cursor.d), id: { gt: cursor.id } },
                ],
              }
            : {}),
        },
      },
      include: {
        journal: { select: { id: true, doc_no: true, posting_date: true, description: true, source_type: true, source_id: true } },
      },
      orderBy: [{ journal: { posting_date: 'asc' } }, { id: 'asc' }],
      take: limit + 1,
    });

    const account = await this.prisma.account.findUniqueOrThrow({
      where: { id: params.account_id },
      include: { category: true },
    });

    const openingLines = await this.prisma.journal_line.aggregate({
      where: {
        account_id: params.account_id,
        journal: {
          company_id: companyId,
          status: 'posted',
          posting_date: { lt: params.from ? new Date(params.from) : cursor ? new Date(cursor.d) : new Date(0) },
        },
      },
      _sum: { debit: true, credit: true },
    });
    let running = account.normal_balance === 'C'
      ? new Decimal(openingLines._sum.credit ?? 0).minus(openingLines._sum.debit ?? 0)
      : new Decimal(openingLines._sum.debit ?? 0).minus(openingLines._sum.credit ?? 0);

    const hasMore = lines.length > limit;
    const page = hasMore ? lines.slice(0, limit) : lines;
    const data = page.map((l) => {
      const delta = account.normal_balance === 'C' ? l.credit.minus(l.debit) : l.debit.minus(l.credit);
      running = running.plus(delta);
      return {
        journal_line_id: l.id,
        date: l.journal.posting_date,
        doc_no: l.journal.doc_no,
        description: l.description ?? l.journal.description,
        source_type: l.journal.source_type,
        source_id: l.journal.source_id,
        debit: l.debit,
        credit: l.credit,
        balance: running,
      };
    });

    const last = page[page.length - 1];
    const nextCursor = hasMore && last
      ? Buffer.from(JSON.stringify({ d: last.journal.posting_date.toISOString(), id: last.id })).toString('base64')
      : null;

    return {
      account: { id: account.id, code: account.code, name: account.name, category: account.category.code },
      opening_balance: data.length ? data[0].balance.minus(account.normal_balance === 'C' ? data[0].credit.minus(data[0].debit) : data[0].debit.minus(data[0].credit)) : running,
      data,
      next_cursor: nextCursor,
    };
  }

  /** Balance Sheet — grouped by category; current earnings plugged into equity. */
  async balanceSheet(asOf?: string) {
    const companyId = this.tenant.requireCompanyId();
    const to = asOf ? new Date(asOf) : new Date();
    const groups = await this.prisma.journal_line.groupBy({
      by: ['account_id'],
      where: { journal: { company_id: companyId, status: 'posted', posting_date: { lte: to } } },
      _sum: { debit: true, credit: true },
    });
    const accounts = await this.prisma.account.findMany({
      where: { company_id: companyId, is_posting: true },
      include: { category: true },
    });
    const bal = new Map(groups.map((g) => [g.account_id, { d: new Decimal(g._sum.debit ?? 0), c: new Decimal(g._sum.credit ?? 0) }]));

    let currentEarnings = new Decimal(0);
    const section = (cats: readonly string[]) => {
      const rows = accounts
        .filter((a) => (cats as string[]).includes(a.category.code))
        .map((a) => {
          const s = bal.get(a.id) ?? { d: new Decimal(0), c: new Decimal(0) };
          const balance = a.normal_balance === 'C' ? s.c.minus(s.d) : s.d.minus(s.c);
          return { code: a.code, name: a.name, balance };
        })
        .filter((r) => !r.balance.equals(0));
      const total = rows.reduce((a, r) => a.plus(r.balance), new Decimal(0));
      return { rows, total };
    };

    const assets = section(['ASSET']);
    const liabilities = section(['LIABILITY']);
    const equity = section(['EQUITY']);
    // Current earnings = revenue+other_income − cogs−expenses−other_expenses (period to date)
    const earnings = accounts
      .filter((a) => (IS_CATS as readonly string[]).includes(a.category.code))
      .reduce((acc, a) => {
        const s = bal.get(a.id) ?? { d: new Decimal(0), c: new Decimal(0) };
        return a.normal_balance === 'C' ? acc.plus(s.c.minus(s.d)) : acc.minus(s.d.minus(s.c));
      }, new Decimal(0));
    currentEarnings = earnings;

    return {
      as_of: to,
      assets: { ...assets, total: assets.total },
      liabilities: { ...liabilities, total: liabilities.total },
      equity: {
        rows: [...equity.rows, { code: '—', name: 'Laba Tahun Berjalan', balance: currentEarnings }],
        total: equity.total.plus(currentEarnings),
      },
      balanced: assets.total.equals(liabilities.total.plus(equity.total).plus(currentEarnings)),
    };
  }

  /** Income Statement — revenue → cogs → expenses → net, for a period. */
  async incomeStatement(from?: string, to?: string) {
    const companyId = this.tenant.requireCompanyId();
    const year = new Date().getUTCFullYear();
    const fromDate = from ? new Date(from) : new Date(Date.UTC(year, 0, 1));
    const toDate = to ? new Date(to) : new Date();
    const groups = await this.prisma.journal_line.groupBy({
      by: ['account_id'],
      where: { journal: { company_id: companyId, status: 'posted', posting_date: { gte: fromDate, lte: toDate } } },
      _sum: { debit: true, credit: true },
    });
    const accounts = await this.prisma.account.findMany({
      where: { company_id: companyId, is_posting: true },
      include: { category: true },
    });
    const bal = new Map(groups.map((g) => [g.account_id, { d: new Decimal(g._sum.debit ?? 0), c: new Decimal(g._sum.credit ?? 0) }]));
    const section = (cats: readonly string[], sign: 'C' | 'D') => {
      const rows = accounts
        .filter((a) => (cats as string[]).includes(a.category.code))
        .map((a) => {
          const s = bal.get(a.id) ?? { d: new Decimal(0), c: new Decimal(0) };
          const balance = sign === 'C' ? s.c.minus(s.d) : s.d.minus(s.c);
          return { code: a.code, name: a.name, balance };
        })
        .filter((r) => !r.balance.equals(0));
      return { rows, total: rows.reduce((a, r) => a.plus(r.balance), new Decimal(0)) };
    };
    const revenue = section(['REVENUE'], 'C');
    const other_income = section(['OTHER_INCOME'], 'C');
    const cogs = section(['COGS'], 'D');
    const expenses = section(['EXPENSE'], 'D');
    const other_expenses = section(['OTHER_EXPENSE'], 'D');
    const net = revenue.total.plus(other_income.total).minus(cogs.total).minus(expenses.total).minus(other_expenses.total);
    return {
      period: { from: fromDate, to: toDate },
      revenue,
      cogs,
      gross_profit: revenue.total.minus(cogs.total),
      expenses,
      operating_income: revenue.total.minus(cogs.total).minus(expenses.total),
      other_income,
      other_expenses,
      other_net: other_income.total.minus(other_expenses.total),
      net_income: net,
    };
  }

  /** Cash Flow — klasifikasi mutasi kas/bank dari jurnal berdasarkan akun lawan. */
  async cashFlow(from?: string, to?: string) {
    const companyId = this.tenant.requireCompanyId();
    const now = new Date();
    const fromDate = from ? new Date(from) : new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const toDate = to ? new Date(to) : now;

    const cashAccounts = await this.prisma.cash_account.findMany({
      where: { company_id: companyId, account_id: { not: undefined }, is_active: true },
      select: { account_id: true },
    });
    const cashAccountIds = new Set(cashAccounts.map((c) => c.account_id!));
    if (cashAccountIds.size === 0) {
      return { period: { from: fromDate, to: toDate }, operating: { rows: [], total: 0 }, investing: { rows: [], total: 0 }, financing: { rows: [], total: 0 }, net_change: 0, opening_cash: 0, closing_cash: 0 };
    }

    // Saldo kas awal = Σ(debit-credit) baris jurnal posted sebelum `from`.
    const opening = await this.prisma.journal_line.aggregate({
      where: { account_id: { in: [...cashAccountIds] }, journal: { company_id: companyId, status: 'posted', posting_date: { lt: fromDate } } },
      _sum: { debit: true, credit: true },
    });
    const openingCash = new Decimal(opening._sum.debit ?? 0).minus(opening._sum.credit ?? 0);

    // Semua jurnal posted dalam periode yang menyentuh akun kas.
    const entries = await this.prisma.journal_entry.findMany({
      where: { company_id: companyId, status: 'posted', posting_date: { gte: fromDate, lte: toDate }, lines: { some: { account_id: { in: [...cashAccountIds] } } } },
      include: { lines: { include: { account: { select: { code: true, name: true } } } } },
    });

    const buckets = new Map<string, { section: 'operating' | 'investing' | 'financing'; label: string; amount: Decimal }>();
    const add = (section: 'operating' | 'investing' | 'financing', label: string, amount: Decimal) => {
      const key = `${section}:${label}`;
      const cur = buckets.get(key) ?? { section, label, amount: new Decimal(0) };
      cur.amount = cur.amount.plus(amount);
      buckets.set(key, cur);
    };

    for (const je of entries) {
      const cashDelta = je.lines
        .filter((l) => cashAccountIds.has(l.account_id))
        .reduce((a, l) => a.plus(l.debit).minus(l.credit), new Decimal(0));
      if (cashDelta.equals(0)) continue; // transfer antar kas — netto 0
      const others = je.lines.filter((l) => !cashAccountIds.has(l.account_id));
      if (others.length === 0) continue;
      // Akun lawan dominan = baris non-kas bernilai terbesar.
      const counter = others.reduce((max, l) => (l.debit.plus(l.credit).gt(max.debit.plus(max.credit)) ? l : max), others[0]);
      const code = counter.account.code;

      if (/^1-2/.test(code)) {
        add('investing', cashDelta.gt(0) ? 'Pelepasan Aset' : 'Pembelian Aset', cashDelta);
      } else if (/^2-2/.test(code)) {
        add('financing', cashDelta.gt(0) ? 'Penerimaan Pinjaman' : 'Pembayaran Utang Bank', cashDelta);
      } else if (/^3-/.test(code)) {
        add('financing', cashDelta.gt(0) ? 'Setoran Modal' : 'Penarikan/Distribusi Modal', cashDelta);
      } else if (/^(1-1400|2-12|2-14)/.test(code)) {
        add('operating', 'Pembayaran Pajak', cashDelta);
      } else if (/^(1-1300|4-)/.test(code)) {
        add('operating', 'Penerimaan dari Pelanggan', cashDelta);
      } else if (/^(2-1100|1-1500|1-16)/.test(code)) {
        add('operating', 'Pembayaran ke Pemasok', cashDelta);
      } else if (/^(5-|6-|8-)/.test(code)) {
        add('operating', 'Pembayaran Beban', cashDelta);
      } else {
        add('operating', 'Operasional Lainnya', cashDelta);
      }
    }

    const section = (name: 'operating' | 'investing' | 'financing') => {
      const rows = [...buckets.values()]
        .filter((b) => b.section === name)
        .map((b) => ({ label: b.label, amount: b.amount }))
        .filter((r) => !r.amount.equals(0));
      return { rows, total: rows.reduce((a, r) => a.plus(r.amount), new Decimal(0)) };
    };
    const operating = section('operating');
    const investing = section('investing');
    const financing = section('financing');
    const netChange = operating.total.plus(investing.total).plus(financing.total);
    return {
      period: { from: fromDate, to: toDate },
      operating,
      investing,
      financing,
      net_change: netChange,
      opening_cash: openingCash,
      closing_cash: openingCash.plus(netChange),
    };
  }

  /** AR Aging — receivables grouped by customer into buckets by due_date (screen `wun`). */
  async arAging(asOf?: string) {
    const companyId = this.tenant.requireCompanyId();
    const to = asOf ? new Date(asOf) : new Date();
    return this.aging('receivable', companyId, to);
  }

  /** AP Aging — payables grouped by supplier into buckets (screen `vet`). */
  async apAging(asOf?: string) {
    const companyId = this.tenant.requireCompanyId();
    const to = asOf ? new Date(asOf) : new Date();
    return this.aging('payable', companyId, to);
  }

  private async aging(kind: 'receivable' | 'payable', companyId: string, asOf: Date) {
    const isAR = kind === 'receivable';
    const rows: Array<{
      outstanding: Decimal; due_date: Date;
      customer?: { id: string; code: string; name: string };
      supplier?: { id: string; code: string; name: string };
    }> = isAR
      ? await this.prisma.receivable.findMany({
          where: { company_id: companyId, outstanding: { gt: 0 } },
          include: { customer: { select: { id: true, code: true, name: true } }, invoice: { select: { doc_no: true } } },
        })
      : await this.prisma.payable.findMany({
          where: { company_id: companyId, outstanding: { gt: 0 } },
          include: { supplier: { select: { id: true, code: true, name: true } }, invoice: { select: { doc_no: true } } },
        });
    const bucketOf = (due: Date) => {
      const days = Math.floor((asOf.getTime() - due.getTime()) / 86400000);
      return days <= 0 ? 'current' : days <= 30 ? 'b1_30' : days <= 60 ? 'b31_60' : days <= 90 ? 'b61_90' : 'over90';
    };
    const zero = () => ({ current: new Decimal(0), b1_30: new Decimal(0), b31_60: new Decimal(0), b61_90: new Decimal(0), over90: new Decimal(0), total: new Decimal(0) });
    const byContact = new Map<string, { contact: { id: string; code: string; name: string }; buckets: ReturnType<typeof zero> }>();
    for (const r of rows) {
      const contact = (r as any).customer ?? (r as any).supplier;
      const cur = byContact.get(contact.id) ?? { contact, buckets: zero() };
      cur.buckets[bucketOf(r.due_date)] = cur.buckets[bucketOf(r.due_date)].plus(r.outstanding);
      cur.buckets.total = cur.buckets.total.plus(r.outstanding);
      byContact.set(contact.id, cur);
    }
    const totals = zero();
    const data = [...byContact.values()].map((v) => {
      for (const k of ['current', 'b1_30', 'b31_60', 'b61_90', 'over90', 'total'] as const) {
        totals[k] = totals[k].plus(v.buckets[k]);
      }
      return { contact: v.contact, ...v.buckets };
    });
    return { as_of: asOf, data, totals };
  }

  /** Tax summary — per tax code per month (screen Tax Summary). */
  async taxSummary(year?: number, month?: number) {
    const companyId = this.tenant.requireCompanyId();
    const lines = await this.prisma.tax_transaction_line.findMany({
      where: {
        company_id: companyId,
        ...(year ? { doc_date: { gte: new Date(Date.UTC(year, (month ?? 1) - 1, 1)), lt: month ? new Date(Date.UTC(year, month, 1)) : new Date(Date.UTC(year + 1, 0, 1)) } } : {}),
      },
      include: { tax_code: true },
    });
    const byCode = new Map<string, { code: string; name: string; type: string; direction: string; base: Decimal; tax: Decimal }>();
    for (const l of lines) {
      const cur = byCode.get(l.tax_code_id) ?? {
        code: l.tax_code.code, name: l.tax_code.name, type: l.tax_code.type, direction: l.direction,
        base: new Decimal(0), tax: new Decimal(0),
      };
      cur.base = cur.base.plus(l.taxable_base);
      cur.tax = cur.tax.plus(l.tax_amount);
      byCode.set(l.tax_code_id, cur);
    }
    const data = [...byCode.values()];
    const ppnOut = data.filter((d) => d.direction === 'out').reduce((a, d) => a.plus(d.tax), new Decimal(0));
    const ppnIn = data.filter((d) => d.direction === 'in').reduce((a, d) => a.plus(d.tax), new Decimal(0));
    return {
      period: { year: year ?? null, month: month ?? null },
      data,
      ppn: { keluaran: ppnOut, masukan: ppnIn, kurang_bayar: ppnOut.minus(ppnIn) },
    };
  }

  /** Dashboard KPI — screen SCR-DASH-001. */
  async dashboard() {
    const companyId = this.tenant.requireCompanyId();
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * 86400000);
    const [ar, ap, arDueSoon, apDueSoon, cashAccounts, recentInvoices, openCounts] = await Promise.all([
      this.prisma.receivable.aggregate({ where: { company_id: companyId, outstanding: { gt: 0 } }, _sum: { outstanding: true } }),
      this.prisma.payable.aggregate({ where: { company_id: companyId, outstanding: { gt: 0 } }, _sum: { outstanding: true } }),
      this.prisma.receivable.findMany({
        where: { company_id: companyId, outstanding: { gt: 0 }, due_date: { lte: soon } },
        include: { customer: { select: { name: true } }, invoice: { select: { doc_no: true } } },
        orderBy: { due_date: 'asc' }, take: 5,
      }),
      this.prisma.payable.findMany({
        where: { company_id: companyId, outstanding: { gt: 0 }, due_date: { lte: soon } },
        include: { supplier: { select: { name: true } }, invoice: { select: { doc_no: true } } },
        orderBy: { due_date: 'asc' }, take: 5,
      }),
      this.prisma.cash_account.findMany({
        where: { company_id: companyId, is_active: true },
        include: { account: { select: { code: true, name: true } } },
      }),
      this.prisma.sales_invoice.findMany({
        where: { company_id: companyId },
        include: { customer: { select: { name: true } } },
        orderBy: { created_at: 'desc' }, take: 5,
      }),
      Promise.all([
        this.prisma.sales_invoice.count({ where: { company_id: companyId, status: 'draft' } }),
        this.prisma.purchase_invoice.count({ where: { company_id: companyId, status: 'draft' } }),
      ]),
    ]);
    const cashBalances = await this.prisma.journal_line.groupBy({
      by: ['account_id'],
      where: { journal: { company_id: companyId, status: 'posted' }, account_id: { in: cashAccounts.map((c) => c.account_id) } },
      _sum: { debit: true, credit: true },
    });
    const balMap = new Map(cashBalances.map((b) => [b.account_id, new Decimal(b._sum.debit ?? 0).minus(b._sum.credit ?? 0)]));
    return {
      ar_outstanding: ar._sum.outstanding ?? 0,
      ap_outstanding: ap._sum.outstanding ?? 0,
      cash_accounts: cashAccounts.map((c) => ({ id: c.id, name: c.bank_name ?? c.account.name, type: c.type, balance: balMap.get(c.account_id) ?? 0 })),
      ar_due_soon: arDueSoon.map((r) => ({ doc_no: r.invoice.doc_no, contact: r.customer.name, due_date: r.due_date, outstanding: r.outstanding })),
      ap_due_soon: apDueSoon.map((r) => ({ doc_no: r.invoice.doc_no, contact: r.supplier.name, due_date: r.due_date, outstanding: r.outstanding })),
      recent_invoices: recentInvoices.map((i) => ({ id: i.id, doc_no: i.doc_no, customer: i.customer.name, total: i.total, status: i.status, invoice_date: i.invoice_date })),
      drafts: { sales_invoices: openCounts[0], purchase_invoices: openCounts[1] },
    };
  }
}
