import { BadRequestException, Body, Controller, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, NoCompany } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { writeAudit } from '../../common/utils/audit';
import { ProvisioningService } from '../accounting/provisioning.service';
import { CoaTemplateDto, CreateCompanyDto, PreferencesDto } from './dto/tenancy.dto';

@ApiTags('onboarding')
@ApiBearerAuth()
@Controller({ path: 'onboarding', version: '1' })
export class OnboardingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly provisioning: ProvisioningService,
  ) {}

  /** Step 1 — create company; caller becomes owner-member; provisions COA/periods/numbering/policy. */
  @NoCompany()
  @Post('company')
  async createCompany(@CurrentUser() user: { id: string }, @Body() dto: CreateCompanyDto) {
    const me = await this.prisma.app_user.findUnique({
      where: { id: user.id },
      select: { tenant_id: true },
    });
    const tenantId = me?.tenant_id;
    if (!tenantId) {
      throw new BadRequestException({ code: 'NO_TENANT', message: 'User belum memiliki tenant — register ulang' });
    }
    const ownerRole = await this.prisma.role.findFirst({
      where: { tenant_id: tenantId, name: 'owner' },
    });
    if (!ownerRole) {
      throw new BadRequestException({ code: 'NO_OWNER_ROLE', message: 'Role owner tidak ditemukan' });
    }

    return this.prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          tenant_id: tenantId,
          name: dto.name,
          legal_name: dto.legal_name,
          npwp: dto.npwp,
          pkp_status: dto.pkp_status ?? false,
          address: dto.address,
        },
      });
      await tx.company_membership.create({
        data: { tenant_id: tenantId, company_id: company.id, user_id: user.id, role_id: ownerRole.id },
      });
      await this.provisioning.provisionCompany(tx, tenantId, company.id);
      await writeAudit(tx, {
        tenant_id: tenantId,
        company_id: company.id,
        user_id: user.id,
        action: 'create',
        entity: 'company',
        entity_id: company.id,
        summary: `Company ${company.name} dibuat`,
      });
      return company;
    });
  }

  /** Step 2 — accounting preferences (basis, inventory method, fiscal year). */
  @Put('preferences')
  async preferences(@Body() dto: PreferencesDto) {
    const companyId = this.tenant.requireCompanyId();
    return this.prisma.$transaction(async (tx) => {
      await tx.accounting_policy.updateMany({
        where: { company_id: companyId },
        data: {
          basis: dto.basis,
          inventory_method: dto.inventory_method,
        },
      });
      if (dto.fiscal_year_start || dto.pkp_status !== undefined) {
        await tx.company.update({
          where: { id: companyId },
          data: {
            fiscal_year_start: dto.fiscal_year_start,
            pkp_status: dto.pkp_status,
          },
        });
      }
      const policy = await tx.accounting_policy.findFirst({ where: { company_id: companyId } });
      return { company_id: companyId, policy };
    });
  }

  /** Step 3 — COA template selection (idempotent; 'standard' is the only template in MVP). */
  @Post('coa-template')
  async coaTemplate(@Body() _dto: CoaTemplateDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    await this.prisma.$transaction(async (tx) => {
      await this.provisioning.createCoa(tx, tenantId, companyId);
    });
    const count = await this.prisma.account.count({ where: { company_id: companyId } });
    return { company_id: companyId, template: 'standard', accounts_created: count };
  }
}
