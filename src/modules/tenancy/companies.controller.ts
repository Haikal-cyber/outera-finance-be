import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { NoCompany, RequirePermissions } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { UpdateCompanyDto } from './dto/tenancy.dto';
import { NotFoundException } from '@nestjs/common';

@ApiTags('companies')
@ApiBearerAuth()
@Controller({ path: 'companies', version: '1' })
export class CompaniesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  /** Companies the current user is a member of (for the X-Company picker). */
  @NoCompany()
  @Get()
  list(@Param() _p: unknown) {
    return this.prisma.company_membership.findMany({
      where: { user_id: this.tenant.userId!, deleted_at: null },
      include: { company: true, role: { select: { name: true } } },
    });
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const companyId = this.tenant.requireCompanyId();
    if (id !== companyId) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company tidak ditemukan' });
    }
    return this.prisma.company.findUnique({ where: { id } });
  }

  @Put(':id')
  @RequirePermissions('settings:company')
  async update(@Param('id') id: string, @Body() dto: UpdateCompanyDto) {
    const companyId = this.tenant.requireCompanyId();
    if (id !== companyId) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Company tidak ditemukan' });
    }
    return this.prisma.company.update({ where: { id }, data: dto });
  }
}
