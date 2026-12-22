import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller({ path: 'audit-logs', version: '1' })
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('audit:read')
  async list(
    @Query() q: PaginationQuery,
    @Query('entity') entity?: string,
    @Query('action') action?: string,
    @Query('user_id') userId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      ...(entity ? { entity } : {}),
      ...(action ? { action } : {}),
      ...(userId ? { user_id: userId } : {}),
      ...(from || to
        ? { created_at: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
        : {}),
      ...(q.search ? { summary: { contains: q.search, mode: 'insensitive' as const } } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.audit_log.findMany({
        where,
        include: { user: { select: { id: true, email: true, full_name: true } } },
        orderBy: { created_at: 'desc' },
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
      }),
      this.prisma.audit_log.count({ where }),
    ]);
    return { data, meta: pageMeta(total, q.page!, q.limit!) };
  }
}
