import { Injectable, NotFoundException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';

/** Kartu Piutang — customer statement with running balance + aging strip (screen `geo`). */
@Injectable()
export class StatementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async statement(customerId: string, from?: string, to?: string) {
    const companyId = this.tenant.requireCompanyId();
    const customer = await this.prisma.contact.findFirst({
      where: { id: customerId, company_id: companyId, is_customer: true, deleted_at: null },
    });
    if (!customer) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pelanggan tidak ditemukan' });

    const fromDate = from ? new Date(from) : new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
    const toDate = to ? new Date(to) : new Date();

    const invoices = await this.prisma.sales_invoice.findMany({
      where: { company_id: companyId, customer_id: customerId, status: { in: ['posted', 'partial', 'paid'] } },
      select: { id: true, doc_no: true, invoice_date: true, total: true },
    });
    const payments = await this.prisma.payment_allocation.findMany({
      where: { invoice: { company_id: companyId, customer_id: customerId }, payment: { status: 'confirmed' } },
      include: {
        payment: {
          select: {
            id: true, doc_no: true, payment_date: true, method: true,
            cash_account: { select: { bank_name: true, account_no: true } },
          },
        },
        invoice: { select: { doc_no: true } },
      },
    });

    const methodNote = (method: string | null, bank?: string | null) => {
      const label =
        method === 'transfer' ? 'Transfer' : method === 'cash' ? 'Tunai' : method === 'giro' ? 'Cek/Giro' : method === 'other' ? 'QRIS' : 'Pembayaran';
      return `${label}${bank ? ` ${bank}` : ''}`;
    };

    type Row = { date: Date; kind: 'invoice' | 'payment' | 'saldo'; doc: string; doc_id: string | null; note: string; debit: Decimal; credit: Decimal };
    const rows: Row[] = [
      ...invoices.map((i) => ({
        date: i.invoice_date, kind: 'invoice' as const, doc: i.doc_no, doc_id: i.id,
        note: 'Invoice penjualan', debit: i.total, credit: new Decimal(0),
      })),
      ...payments.map((a) => ({
        date: a.payment.payment_date, kind: 'payment' as const, doc: a.payment.doc_no, doc_id: a.payment.id,
        note: `Pembayaran · ${methodNote(a.payment.method, a.payment.cash_account?.bank_name)}`,
        debit: new Decimal(0), credit: a.amount,
      })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());

    const opening = rows
      .filter((r) => r.date < fromDate)
      .reduce((acc, r) => acc.plus(r.debit).minus(r.credit), new Decimal(0));
    const inRange = rows.filter((r) => r.date >= fromDate && r.date <= toDate);

    let balance = opening;
    const transactions = inRange.map((r, i) => {
      balance = balance.plus(r.debit).minus(r.credit);
      return { no: i + 1, date: r.date, kind: r.kind, doc: r.doc, doc_id: r.doc_id, note: r.note, debit: r.debit, credit: r.credit, balance };
    });
    const closing = balance;

    const open = await this.prisma.receivable.findMany({
      where: { company_id: companyId, customer_id: customerId, outstanding: { gt: 0 } },
      select: { outstanding: true, due_date: true },
    });
    const now = new Date();
    const bucketOf = (due: Date) => {
      const days = Math.floor((now.getTime() - due.getTime()) / 86400000);
      return days <= 0 ? 'current' : days <= 30 ? 'b1_30' : days <= 60 ? 'b31_60' : 'over60';
    };
    const aging = { current: new Decimal(0), b1_30: new Decimal(0), b31_60: new Decimal(0), over60: new Decimal(0) };
    for (const r of open) aging[bucketOf(r.due_date)] = aging[bucketOf(r.due_date)].plus(r.outstanding);

    return {
      customer: { id: customer.id, code: customer.code, name: customer.name, npwp: customer.npwp },
      period: { from: fromDate, to: toDate },
      opening_balance: opening,
      billed: inRange.reduce((a, r) => a.plus(r.debit), new Decimal(0)),
      received: inRange.reduce((a, r) => a.plus(r.credit), new Decimal(0)),
      closing_balance: closing,
      transactions,
      aging,
    };
  }
}
