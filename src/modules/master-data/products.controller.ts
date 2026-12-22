import {
  Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/auth/decorators';
import { PaginationQuery, pageMeta } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { CreateProductDto, ProductDto } from './dto/products.dto';

@ApiTags('products')
@ApiBearerAuth()
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  @Get()
  async list(
    @Query() q: PaginationQuery,
    @Query('type') type?: string,
    @Query('is_active') isActive?: string,
  ) {
    const companyId = this.tenant.requireCompanyId();
    const where = {
      company_id: companyId,
      deleted_at: null,
      ...(type ? { type } : {}),
      ...(isActive !== undefined ? { is_active: isActive === 'true' } : {}),
      ...(q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' as const } }, { code: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (q.page! - 1) * q.limit!,
        take: q.limit,
        include: {
          income_account: { select: { code: true, name: true } },
          inventory_account: { select: { code: true, name: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    return { data, meta: pageMeta(total, q.page!, q.limit!) };
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const companyId = this.tenant.requireCompanyId();
    const product = await this.prisma.product.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!product) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produk tidak ditemukan' });
    return product;
  }

  @Post()
  @RequirePermissions('contacts:write')
  async create(@Body() dto: CreateProductDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const count = await this.prisma.product.count({ where: { company_id: companyId } });
    return this.prisma.product.create({
      data: {
        ...dto,
        code: dto.code ?? `P-${String(count + 1).padStart(4, '0')}`,
        tenant_id: tenantId,
        company_id: companyId,
      },
    });
  }

  @Patch(':id')
  @RequirePermissions('contacts:write')
  async update(@Param('id') id: string, @Body() dto: ProductDto) {
    const companyId = this.tenant.requireCompanyId();
    const product = await this.prisma.product.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!product) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produk tidak ditemukan' });
    return this.prisma.product.update({ where: { id }, data: dto });
  }

  @Delete(':id')
  @RequirePermissions('contacts:write')
  async remove(@Param('id') id: string) {
    const companyId = this.tenant.requireCompanyId();
    const product = await this.prisma.product.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!product) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produk tidak ditemukan' });
    return this.prisma.product.update({ where: { id }, data: { deleted_at: new Date() } });
  }
}
