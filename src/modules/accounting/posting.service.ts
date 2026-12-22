import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { Prisma, journal_entry } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NumberingService } from './numbering.service';

type Tx = Prisma.TransactionClient;

export interface PostingLine {
  account_id: string;
  debit?: Decimal | number | string;
  credit?: Decimal | number | string;
  description?: string;
  contact_id?: string;
}

export interface PostingParams {
  tenantId: string;
  companyId: string;
  sourceType: string; // sales_invoice | customer_payment | purchase_invoice | supplier_payment | expense | cash_transaction | bank_transfer | manual
  sourceId: string;
  txnDate: Date;
  description?: string;
  reference?: string;
  lines: PostingLine[];
  journalType?: 'manual' | 'auto' | 'reversal';
  createdBy?: string;
}

/**
 * Journal Engine — JOURNAL_ENGINE_SPECIFICATION.
 * - V-01 balance ΣD=ΣC, V-02 ≥2 lines, V-03 posting accounts only,
 *   V-04 open period, V-05 positive XOR debit/credit,
 *   V-06 idempotent via posting_registry (one source → one journal),
 *   V-08 posted entries immutable (corrections via reversal only).
 * All writes happen in the caller's transaction for atomicity (EC-11).
 */
@Injectable()
export class PostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
  ) {}

  /**
   * Post a balanced journal for a source document inside `tx`.
   * Idempotent: if the source already has a journal, returns it unchanged.
   */
  async post(tx: Tx, params: PostingParams): Promise<journal_entry> {
    const { tenantId, companyId, sourceType, sourceId } = params;

    // V-06 — already posted → return existing (idempotent retry-safe)
    const existing = await tx.posting_registry.findUnique({
      where: {
        company_id_source_type_source_id: {
          company_id: companyId,
          source_type: sourceType,
          source_id: sourceId,
        },
      },
    });
    if (existing) {
      const journal = await tx.journal_entry.findUniqueOrThrow({
        where: { id: existing.journal_id },
        include: { lines: true },
      });
      return journal;
    }

    const lines = await this.validateLines(tx, companyId, params.lines);
    const period = await this.requireOpenPeriod(tx, companyId, params.txnDate);

    const totalDebit = lines.reduce((acc, l) => acc.plus(l.debit), new Decimal(0));
    const docNo = await this.numbering.next(tx, companyId, tenantId, 'journal_entry');

    const journal = await tx.journal_entry.create({
      data: {
        tenant_id: tenantId,
        company_id: companyId,
        doc_no: docNo,
        journal_type: params.journalType ?? 'auto',
        txn_date: params.txnDate,
        posting_date: params.txnDate,
        period_id: period.id,
        description: params.description,
        reference: params.reference,
        source_type: sourceType,
        source_id: sourceId,
        status: 'posted',
        total_debit: totalDebit,
        total_credit: totalDebit,
        created_by: params.createdBy,
        posted_by: params.createdBy,
        posted_at: new Date(),
        lines: {
          create: lines.map((l, i) => ({
            tenant_id: tenantId,
            account_id: l.account_id,
            debit: l.debit,
            credit: l.credit,
            description: l.description,
            contact_id: l.contact_id,
            sort_order: i,
          })),
        },
      },
      include: { lines: true },
    });

    await tx.posting_registry.create({
      data: {
        tenant_id: tenantId,
        company_id: companyId,
        source_type: sourceType,
        source_id: sourceId,
        journal_id: journal.id,
      },
    });

    await this.applyToBalance(tx, tenantId, companyId, journal.posting_date, lines);
    return journal;
  }

  /**
   * Reverse a posted journal — creates a full mirror journal linked via reversal_of_id.
   * The original is marked 'reversed' (immutable otherwise).
   */
  async reverse(tx: Tx, journalId: string, userId?: string): Promise<journal_entry> {
    const original = await tx.journal_entry.findUnique({
      where: { id: journalId },
      include: { lines: true },
    });
    if (!original) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Jurnal tidak ditemukan' });
    if (original.status !== 'posted') {
      throw new ConflictException({ code: 'NOT_POSTED', message: 'Hanya jurnal posted yang bisa di-reverse' });
    }
    if (original.reversed_by_id) {
      throw new ConflictException({ code: 'ALREADY_REVERSED', message: 'Jurnal sudah di-reverse' });
    }

    const reversal = await this.post(tx, {
      tenantId: original.tenant_id,
      companyId: original.company_id,
      sourceType: 'journal_reversal',
      sourceId: original.id,
      txnDate: new Date(),
      description: `Reversal ${original.doc_no}${original.description ? ` — ${original.description}` : ''}`,
      journalType: 'reversal',
      createdBy: userId,
      lines: original.lines.map((l) => ({
        account_id: l.account_id,
        debit: l.credit,
        credit: l.debit,
        description: l.description ?? undefined,
        contact_id: l.contact_id ?? undefined,
      })),
    });

    await tx.journal_entry.update({
      where: { id: original.id },
      data: { status: 'reversed', reversed_by_id: reversal.id },
    });
    await tx.journal_entry.update({ where: { id: reversal.id }, data: { reversal_of_id: original.id } });
    return reversal;
  }

  /** Resolve an account by its code within the company (used for system default mappings). */
  async accountByCode(companyId: string, code: string) {
    const account = await this.prisma.account.findUnique({
      where: { company_id_code: { company_id: companyId, code } },
    });
    if (!account) {
      throw new BadRequestException({
        code: 'ACCOUNT_NOT_FOUND',
        message: `Akun default ${code} tidak ditemukan — cek COA company`,
      });
    }
    return account;
  }

  // ── internals ──────────────────────────────────────────────

  private async validateLines(tx: Tx, companyId: string, raw: PostingLine[]) {
    if (!raw || raw.length < 2) {
      throw new BadRequestException({ code: 'V02_MIN_LINES', message: 'Jurnal minimal 2 baris' });
    }

    const lines = raw.map((l) => ({
      account_id: l.account_id,
      debit: new Decimal(l.debit ?? 0),
      credit: new Decimal(l.credit ?? 0),
      description: l.description,
      contact_id: l.contact_id,
    }));

    // V-05: positive, never both sides on one line
    for (const l of lines) {
      const d = l.debit.gt(0);
      const c = l.credit.gt(0);
      if (d === c) {
        throw new BadRequestException({
          code: 'V05_INVALID_AMOUNT',
          message: 'Setiap baris harus punya debit XOR kredit > 0',
        });
      }
    }

    // V-01: balanced
    const totalD = lines.reduce((a, l) => a.plus(l.debit), new Decimal(0));
    const totalC = lines.reduce((a, l) => a.plus(l.credit), new Decimal(0));
    if (!totalD.equals(totalC)) {
      throw new BadRequestException({
        code: 'V01_UNBALANCED',
        message: `Jurnal tidak seimbang: debit ${totalD} != kredit ${totalC}`,
      });
    }

    // V-03: accounts exist, active, posting-type
    const accountIds = [...new Set(lines.map((l) => l.account_id))];
    const accounts = await tx.account.findMany({
      where: { id: { in: accountIds }, company_id: companyId },
    });
    if (accounts.length !== accountIds.length) {
      throw new BadRequestException({ code: 'V03_ACCOUNT_NOT_FOUND', message: 'Ada akun yang tidak ditemukan' });
    }
    const invalid = accounts.find((a) => !a.is_posting || !a.is_active);
    if (invalid) {
      throw new BadRequestException({
        code: 'V03_ACCOUNT_NOT_POSTING',
        message: `Akun ${invalid.code} ${invalid.name} tidak bisa menerima posting`,
      });
    }
    return lines;
  }

  private async requireOpenPeriod(tx: Tx, companyId: string, date: Date) {
    const period = await tx.accounting_period.findFirst({
      where: { company_id: companyId, start_date: { lte: date }, end_date: { gte: date } },
      orderBy: { start_date: 'desc' },
    });
    if (!period) {
      throw new BadRequestException({
        code: 'V04_NO_PERIOD',
        message: `Tidak ada periode akuntansi untuk tanggal ${date.toISOString().slice(0, 10)}`,
      });
    }
    if (period.status !== 'open') {
      throw new BadRequestException({
        code: 'V04_PERIOD_CLOSED',
        message: `Periode ${period.start_date.toISOString().slice(0, 10)} – ${period.end_date.toISOString().slice(0, 10)} sudah ${period.status}`,
      });
    }
    return period;
  }

  private async applyToBalance(
    tx: Tx,
    tenantId: string,
    companyId: string,
    postingDate: Date,
    lines: { account_id: string; debit: Decimal; credit: Decimal }[],
  ) {
    const year = postingDate.getUTCFullYear();
    const month = postingDate.getUTCMonth() + 1;
    const accounts = await tx.account.findMany({
      where: { id: { in: lines.map((l) => l.account_id) } },
      select: { id: true, normal_balance: true },
    });
    const normal = new Map(accounts.map((a) => [a.id, a.normal_balance]));

    for (const l of lines) {
      const signed = normal.get(l.account_id) === 'C'
        ? l.credit.minus(l.debit)
        : l.debit.minus(l.credit);
      await tx.account_balance.upsert({
        where: {
          company_id_account_id_year_month: {
            company_id: companyId,
            account_id: l.account_id,
            year,
            month,
          },
        },
        create: {
          tenant_id: tenantId,
          company_id: companyId,
          account_id: l.account_id,
          year,
          month,
          debit: l.debit,
          credit: l.credit,
          balance: signed,
        },
        update: {
          debit: { increment: l.debit },
          credit: { increment: l.credit },
          balance: { increment: signed },
        },
      });
    }
  }
}
