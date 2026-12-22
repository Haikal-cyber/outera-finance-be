import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  ACCOUNT_CODES,
  COA_CATEGORIES,
  COA_TEMPLATE_STANDARD,
  NUMBERING_DEFAULTS,
  PERMISSIONS,
} from './coa-template';

type Tx = Prisma.TransactionClient;

/**
 * Company provisioning — seeds a new company's accounting structures:
 * COA (from template), numbering sequences, accounting periods (current + next year),
 * accounting policy, default cash accounts, permissions + default roles.
 * Idempotent: skips COA creation if the company already has accounts.
 */
@Injectable()
export class ProvisioningService {
  constructor(private readonly prisma: PrismaService) {}

  /** Seed the global permission catalog (idempotent). */
  async seedPermissions() {
    for (const code of PERMISSIONS) {
      await this.prisma.permission.upsert({ where: { code }, create: { code }, update: {} });
    }
  }

  async provisionCompany(tx: Tx, tenantId: string, companyId: string) {
    await this.createCoa(tx, tenantId, companyId);
    await this.createNumbering(tx, tenantId, companyId);
    await this.createPeriods(tx, tenantId, companyId);
    await tx.accounting_policy.upsert({
      where: { company_id_version: { company_id: companyId, version: 1 } },
      create: { tenant_id: tenantId, company_id: companyId },
      update: {},
    });
    await this.createDefaultCashAccounts(tx, tenantId, companyId);
  }

  async createCoa(tx: Tx, tenantId: string, companyId: string) {
    const existing = await tx.account.count({ where: { company_id: companyId } });
    if (existing > 0) return; // idempotent

    const categoryIds = new Map<string, string>();
    for (const c of COA_CATEGORIES) {
      const cat = await tx.account_category.upsert({
        where: { company_id_code: { company_id: companyId, code: c.code } },
        create: {
          tenant_id: tenantId,
          company_id: companyId,
          code: c.code,
          name: c.name,
          normal_balance: c.normal_balance,
          sort_order: c.sort_order,
        },
        update: {},
      });
      categoryIds.set(c.code, cat.id);
    }

    const byCode = new Map<string, string>();
    for (const a of COA_TEMPLATE_STANDARD) {
      const account = await tx.account.create({
        data: {
          tenant_id: tenantId,
          company_id: companyId,
          code: a.code,
          name: a.name,
          category_id: categoryIds.get(a.category)!,
          parent_id: a.parent ? byCode.get(a.parent) : undefined,
          is_header: a.is_header ?? false,
          is_posting: a.is_posting ?? !(a.is_header ?? false),
          is_system: a.is_system ?? false,
          normal_balance: a.normal_balance ?? (a.category === 'ASSET' || a.category === 'COGS' || a.category === 'EXPENSE' || a.category === 'OTHER_EXPENSE' ? 'D' : 'C'),
        },
      });
      byCode.set(a.code, account.id);
    }
  }

  private async createNumbering(tx: Tx, tenantId: string, companyId: string) {
    for (const n of NUMBERING_DEFAULTS) {
      await tx.numbering_sequence.upsert({
        where: { company_id_doc_type: { company_id: companyId, doc_type: n.doc_type } },
        create: { tenant_id: tenantId, company_id: companyId, doc_type: n.doc_type, prefix: n.prefix },
        update: {},
      });
    }
  }

  private async createPeriods(tx: Tx, tenantId: string, companyId: string) {
    const year = new Date().getFullYear();
    for (const y of [year, year + 1]) {
      await tx.accounting_period.upsert({
        where: {
          company_id_start_date_end_date: {
            company_id: companyId,
            start_date: new Date(Date.UTC(y, 0, 1)),
            end_date: new Date(Date.UTC(y, 11, 31)),
          },
        },
        create: {
          tenant_id: tenantId,
          company_id: companyId,
          start_date: new Date(Date.UTC(y, 0, 1)),
          end_date: new Date(Date.UTC(y, 11, 31)),
        },
        update: {},
      });
    }
  }

  private async createDefaultCashAccounts(tx: Tx, tenantId: string, companyId: string) {
    const count = await tx.cash_account.count({ where: { company_id: companyId } });
    if (count > 0) return;
    const kas = await tx.account.findUnique({ where: { company_id_code: { company_id: companyId, code: ACCOUNT_CODES.CASH } } });
    const bank = await tx.account.findUnique({ where: { company_id_code: { company_id: companyId, code: ACCOUNT_CODES.BANK } } });
    if (kas) {
      await tx.cash_account.create({
        data: { tenant_id: tenantId, company_id: companyId, account_id: kas.id, type: 'cash', bank_name: 'Kas Besar' },
      });
    }
    if (bank) {
      await tx.cash_account.create({
        data: { tenant_id: tenantId, company_id: companyId, account_id: bank.id, type: 'bank', bank_name: 'BCA', account_no: '1234567890' },
      });
    }
  }
}
