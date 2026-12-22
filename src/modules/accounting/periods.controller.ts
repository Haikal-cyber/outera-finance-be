import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { CreatePeriodDto } from './dto/accounting.dto';

@ApiTags('accounting-periods')
@ApiBearerAuth()
@Controller({ path: 'accounting-periods', version: '1' })
export class PeriodsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  async list() {
    const companyId = this.tenant.requireCompanyId();
    const periods = await this.prisma.accounting_period.findMany({
      where: { company_id: companyId },
      orderBy: { start_date: 'desc' },
    });
    // jumlah jurnal posted per rentang periode
    const counts = await Promise.all(
      periods.map((p) =>
        this.prisma.journal_entry.count({
          where: { company_id: companyId, posting_date: { gte: p.start_date, lte: p.end_date } },
        }),
      ),
    );
    return periods.map((p, i) => ({ ...p, journal_count: counts[i] }));
  }

  @Post()
  @RequirePermissions('accounting:period')
  create(@Body() dto: CreatePeriodDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    return this.prisma.accounting_period.create({
      data: {
        tenant_id: tenantId,
        company_id: companyId,
        start_date: new Date(dto.start_date),
        end_date: new Date(dto.end_date),
      },
    });
  }

  @Post(':id/close')
  @RequirePermissions('accounting:period')
  async close(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    const companyId = this.tenant.requireCompanyId();
    const period = await this.prisma.accounting_period.findFirst({ where: { id, company_id: companyId } });
    if (!period) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Periode tidak ditemukan' });
    if (period.status !== 'open') {
      throw new BadRequestException({ code: 'NOT_OPEN', message: 'Periode sudah tidak open' });
    }
    return this.prisma.$transaction(async (tx) => {
      const closed = await tx.accounting_period.update({
        where: { id },
        data: { status: 'hard', closed_by: user.id, closed_at: new Date() },
      });
      await writeAudit(tx, {
        tenant_id: this.tenant.tenantId!,
        company_id: companyId,
        user_id: user.id,
        action: 'close',
        entity: 'accounting_period',
        entity_id: id,
        summary: `Tutup periode ${period.start_date.toISOString().slice(0, 10)} – ${period.end_date.toISOString().slice(0, 10)}`,
      });
      return closed;
    });
  }

  @Post(':id/reopen')
  @RequirePermissions('accounting:period')
  async reopen(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    const companyId = this.tenant.requireCompanyId();
    const period = await this.prisma.accounting_period.findFirst({ where: { id, company_id: companyId } });
    if (!period) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Periode tidak ditemukan' });
    return this.prisma.$transaction(async (tx) => {
      const reopened = await tx.accounting_period.update({ where: { id }, data: { status: 'open', closed_at: null, closed_by: null } });
      await writeAudit(tx, {
        tenant_id: this.tenant.tenantId!,
        company_id: companyId,
        user_id: user.id,
        action: 'reopen',
        entity: 'accounting_period',
        entity_id: id,
        summary: `Buka ulang periode ${period.start_date.toISOString().slice(0, 10)} – ${period.end_date.toISOString().slice(0, 10)}`,
      });
      return reopened;
    });
  }
}
