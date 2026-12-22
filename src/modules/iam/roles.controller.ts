import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';

@ApiTags('roles')
@ApiBearerAuth()
@Controller({ path: 'roles', version: '1' })
export class RolesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  list() {
    const tenantId = this.tenant.tenantId;
    return this.prisma.role.findMany({
      where: { tenant_id: tenantId ?? undefined, deleted_at: null },
      include: { permissions: { include: { permission: true } } },
    });
  }
}
