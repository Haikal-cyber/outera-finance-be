import { Body, Controller, ForbiddenException, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { RequirePermissions } from '../../common/auth/decorators';
import { InviteUserDto, UpdateMembershipDto } from './dto/auth.dto';

@ApiTags('users')
@ApiBearerAuth()
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  @RequirePermissions('settings:users')
  async list() {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.company_membership.findMany({
      where: { company_id: companyId, deleted_at: null },
      include: { user: { select: { id: true, email: true, full_name: true, status: true, last_login_at: true } }, role: true },
    });
  }

  @Post('invite')
  @RequirePermissions('settings:users')
  async invite(@Body() dto: InviteUserDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const user = await this.prisma.app_user.findUnique({ where: { email: dto.email } });
    if (!user) {
      // MVP: user must register first; invitation email flow is out of scope.
      throw new ForbiddenException({
        code: 'USER_NOT_REGISTERED',
        message: 'Email belum terdaftar — minta user register dulu',
      });
    }
    const existing = await this.prisma.company_membership.findFirst({
      where: { company_id: companyId, user_id: user.id, deleted_at: null },
    });
    if (existing) {
      throw new ForbiddenException({ code: 'ALREADY_MEMBER', message: 'User sudah menjadi anggota' });
    }
    return this.prisma.company_membership.create({
      data: { tenant_id: tenantId, company_id: companyId, user_id: user.id, role_id: dto.role_id },
      include: { user: { select: { id: true, email: true, full_name: true } }, role: true },
    });
  }

  @Patch(':membershipId')
  @RequirePermissions('settings:users')
  async update(@Param('membershipId') membershipId: string, @Body() dto: UpdateMembershipDto) {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.company_membership.update({
      where: { id: membershipId, company_id: companyId },
      data: {
        role_id: dto.role_id,
        deleted_at: dto.status === 'disabled' ? new Date() : undefined,
      },
      include: { user: { select: { id: true, email: true, full_name: true } }, role: true },
    });
  }
}
