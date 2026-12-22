import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { PostingService } from './posting.service';
import { CreateJournalDto } from './dto/accounting.dto';

@ApiTags('journal-entries')
@ApiBearerAuth()
@Controller({ path: 'journal-entries', version: '1' })
export class JournalController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly posting: PostingService,
  ) {}

  @Get()
  async list(
    @Query() q: PaginationQuery,
    @Query('source_type') sourceType?: string,
    @Query('status') status?: string,
    @Query('reference') reference?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(sourceType ? { source_type: sourceType } : {}),
      ...(status ? { status } : {}),
      ...(reference ? { reference: { contains: reference, mode: 'insensitive' as const } } : {}),
      ...(q.search ? { OR: [{ doc_no: { contains: q.search } }, { description: { contains: q.search, mode: 'insensitive' as const } }, { reference: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
      ...(from || to
        ? { posting_date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.journal_entry.findMany({
        where,
        include: { lines: { include: { account: { select: { code: true, name: true } } } } },
        orderBy: [{ posting_date: 'desc' }, { doc_no: 'desc' }],
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.journal_entry.count({ where }),
    ]);
    return { data, meta: pageMeta(total, q.page!, q.limit!) };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const companyId = this.tenant.requireCompanyId();
    const journal = await this.prisma.journal_entry.findFirst({
      where: { id, company_id: companyId },
      include: {
        lines: { include: { account: { select: { id: true, code: true, name: true } } }, orderBy: { sort_order: 'asc' } },
        reversals: { select: { id: true, doc_no: true, posting_date: true } },
        reversal_of: { select: { id: true, doc_no: true } },
      },
    });
    if (!journal) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Jurnal tidak ditemukan' });
    const creator = journal.created_by
      ? await this.prisma.app_user.findUnique({ where: { id: journal.created_by }, select: { full_name: true } })
      : null;
    // Resolve dokumen sumber untuk kartu "Dokumen Terkait"
    const SOURCE_MODELS: Record<string, string> = {
      sales_invoice: 'sales_invoice', purchase_invoice: 'purchase_invoice',
      customer_payment: 'customer_payment', supplier_payment: 'supplier_payment',
      expense: 'expense', cash_transaction: 'cash_transaction', bank_transfer: 'bank_transfer',
    };
    const srcModel = journal.source_type ? SOURCE_MODELS[journal.source_type] : null;
    let source_doc: { doc_no: string; type: string } | null = null;
    if (srcModel && journal.source_id) {
      const row = await (this.prisma as unknown as Record<string, { findFirst: (a: unknown) => Promise<{ doc_no: string } | null> }>)[srcModel]
        .findFirst({ where: { id: journal.source_id, company_id: companyId }, select: { doc_no: true } });
      if (row) source_doc = { doc_no: row.doc_no, type: journal.source_type! };
    }
    return { ...journal, created_by_name: creator?.full_name ?? null, source_doc };
  }

  @Post()
  @RequirePermissions('accounting:journal')
  async create(@Body() dto: CreateJournalDto, @CurrentUser() user: { id: string }) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const sourceId = crypto.randomUUID();

    return this.prisma.$transaction(async (tx) => {
      const journal = await this.posting.post(tx, {
        tenantId,
        companyId,
        sourceType: 'manual',
        sourceId,
        txnDate: new Date(dto.txn_date),
        description: dto.description,
        reference: dto.reference,
        journalType: 'manual',
        createdBy: user.id,
        lines: dto.lines,
      });
      await writeAudit(tx, {
        tenant_id: tenantId,
        company_id: companyId,
        user_id: user.id,
        action: 'post',
        entity: 'journal_entry',
        entity_id: journal.id,
        summary: `Jurnal manual ${journal.doc_no}`,
      });
      return journal;
    });
  }

  @Post(':id/reverse')
  @RequirePermissions('accounting:reverse')
  async reverse(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const journal = await this.prisma.journal_entry.findFirst({ where: { id, company_id: companyId } });
    if (!journal) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Jurnal tidak ditemukan' });
    if (journal.source_type === 'journal_reversal') {
      throw new BadRequestException({ code: 'IS_REVERSAL', message: 'Jurnal reversal tidak bisa di-reverse' });
    }

    return this.prisma.$transaction(async (tx) => {
      const reversal = await this.posting.reverse(tx, journal.id, user.id);
      await writeAudit(tx, {
        tenant_id: tenantId,
        company_id: companyId,
        user_id: user.id,
        action: 'reverse',
        entity: 'journal_entry',
        entity_id: journal.id,
        summary: `Reversal ${journal.doc_no} → ${reversal.doc_no}`,
      });
      return reversal;
    });
  }
}
