import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/tenant/tenant-context.service';
import { CreateAccountDto, UpdateAccountDto } from './dto/accounting.dto';

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  async list(query: { search?: string; category?: string; posting_only?: string }) {
    const companyId = this.tenant.requireCompanyId();
    const accounts = await this.prisma.account.findMany({
      where: {
        company_id: companyId,
        ...(query.category ? { category: { code: query.category } } : {}),
        ...(query.posting_only === 'true' ? { is_posting: true, is_active: true } : {}),
        ...(query.search
          ? {
              OR: [
                { code: { contains: query.search } },
                { name: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { category: true, parent: { select: { code: true, name: true } } },
      orderBy: { code: 'asc' },
    });
    // Saldo per akun dari journal line posted (signed sesuai normal_balance)
    const balances = await this.prisma.journal_line.groupBy({
      by: ['account_id'],
      where: { journal: { company_id: companyId, status: 'posted' }, account_id: { in: accounts.map((a) => a.id) } },
      _sum: { debit: true, credit: true },
    });
    const balMap = new Map(balances.map((b) => [b.account_id, b]));
    return accounts.map((a) => {
      const b = balMap.get(a.id);
      const debit = b?._sum.debit ?? 0;
      const credit = b?._sum.credit ?? 0;
      const balance =
        a.normal_balance === 'C'
          ? Number(credit) - Number(debit)
          : Number(debit) - Number(credit);
      return { ...a, balance };
    });
  }

  async get(id: string) {
    const companyId = this.tenant.requireCompanyId();
    const account = await this.prisma.account.findFirst({
      where: { id, company_id: companyId },
      include: { category: true, parent: true, children: true },
    });
    if (!account) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Akun tidak ditemukan' });
    return account;
  }

  async create(dto: CreateAccountDto) {
    const companyId = this.tenant.requireCompanyId();
    const tenantId = this.tenant.tenantId!;
    const category = await this.prisma.account_category.findUnique({
      where: { company_id_code: { company_id: companyId, code: dto.category_code } },
    });
    if (!category) {
      throw new BadRequestException({ code: 'CATEGORY_NOT_FOUND', message: `Kategori ${dto.category_code} tidak ada` });
    }
    const parent = dto.parent_code
      ? await this.prisma.account.findUnique({
          where: { company_id_code: { company_id: companyId, code: dto.parent_code } },
        })
      : null;
    if (dto.parent_code && !parent) {
      throw new BadRequestException({ code: 'PARENT_NOT_FOUND', message: `Akun induk ${dto.parent_code} tidak ditemukan` });
    }
    if (parent && parent.category_id !== category.id) {
      throw new BadRequestException({
        code: 'PARENT_CATEGORY_MISMATCH',
        message: `Akun induk ${parent.code} ${parent.name} bukan kategori ${dto.category_code}`,
      });
    }
    if (parent && !parent.is_header) {
      throw new BadRequestException({
        code: 'PARENT_NOT_HEADER',
        message: `Akun induk ${parent.code} ${parent.name} bukan akun header`,
      });
    }

    return this.prisma.account.create({
      data: {
        tenant_id: tenantId,
        company_id: companyId,
        code: dto.code,
        name: dto.name,
        category_id: category.id,
        parent_id: parent?.id,
        is_header: dto.is_header ?? false,
        is_posting: !(dto.is_header ?? false),
        normal_balance: dto.normal_balance ?? category.normal_balance,
        description: dto.description,
      },
      include: { category: true },
    });
  }

  async update(id: string, dto: UpdateAccountDto) {
    const companyId = this.tenant.requireCompanyId();
    const account = await this.prisma.account.findFirst({ where: { id, company_id: companyId } });
    if (!account) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Akun tidak ditemukan' });
    if (account.is_system && dto.is_active === false) {
      throw new BadRequestException({ code: 'SYSTEM_ACCOUNT', message: 'Akun sistem tidak bisa dinonaktifkan' });
    }
    return this.prisma.account.update({
      where: { id },
      data: { name: dto.name, is_active: dto.is_active, description: dto.description },
      include: { category: true },
    });
  }
}
