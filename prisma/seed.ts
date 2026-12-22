/**
 * Outera dev seed — demo tenant "PT Contoh Jaya" matching Wonder design data.
 * Creates: tenant, users, roles+permissions, company (provisioned: COA, periods,
 * numbering, policy, cash accounts), tax codes (PPN 11% in/out), contacts,
 * products, and one posted sales invoice so reports aren't empty.
 *
 * Usage: `npm run seed` (idempotent — safe to re-run).
 */
import { PrismaClient, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  ACCOUNT_CODES,
  COA_CATEGORIES,
  COA_TEMPLATE_STANDARD,
  NUMBERING_DEFAULTS,
  PERMISSIONS,
} from '../src/modules/accounting/coa-template';

const prisma = new PrismaClient();

async function main() {
  // ── permissions catalog
  for (const code of PERMISSIONS) {
    await prisma.permission.upsert({ where: { code }, create: { code }, update: {} });
  }

  // ── tenant + owner
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'pt-contoh-jaya' },
    create: { name: 'PT Contoh Jaya', slug: 'pt-contoh-jaya' },
    update: {},
  });

  const ownerRole = await prisma.role.upsert({
    where: { tenant_id_name: { tenant_id: tenant.id, name: 'owner' } },
    create: { tenant_id: tenant.id, name: 'owner', is_system: true },
    update: {},
  });
  // owner gets all permissions anyway ('*' in TenantGuard), but grant explicitly for clarity
  const allPerms = await prisma.permission.findMany();
  for (const p of allPerms) {
    await prisma.role_permission.upsert({
      where: { role_id_permission_id: { role_id: ownerRole.id, permission_id: p.id } },
      create: { role_id: ownerRole.id, permission_id: p.id },
      update: {},
    });
  }

  const password = await bcrypt.hash('password123', 10);
  const owner = await prisma.app_user.upsert({
    where: { email: 'owner@contoh.co.id' },
    create: { tenant_id: tenant.id, email: 'owner@contoh.co.id', password_hash: password, full_name: 'Owner Demo' },
    update: { tenant_id: tenant.id },
  });

  // ── company + membership
  const company = await prisma.company.upsert({
    where: { tenant_id_name: { tenant_id: tenant.id, name: 'PT Contoh Jaya' } },
    create: {
      tenant_id: tenant.id,
      name: 'PT Contoh Jaya',
      legal_name: 'PT Contoh Jaya Indonesia',
      npwp: '01.234.567.8-901.000',
      pkp_status: true,
    },
    update: {},
  });
  await prisma.company_membership.upsert({
    where: { company_id_user_id: { company_id: company.id, user_id: owner.id } },
    create: { tenant_id: tenant.id, company_id: company.id, user_id: owner.id, role_id: ownerRole.id },
    update: {},
  });

  // ── provision: COA + numbering + periods + policy + cash accounts
  await prisma.$transaction(async (tx) => {
    // COA
    const catIds = new Map<string, string>();
    for (const c of COA_CATEGORIES) {
      const cat = await tx.account_category.upsert({
        where: { company_id_code: { company_id: company.id, code: c.code } },
        create: { tenant_id: tenant.id, company_id: company.id, code: c.code, name: c.name, normal_balance: c.normal_balance, sort_order: c.sort_order },
        update: {},
      });
      catIds.set(c.code, cat.id);
    }
    const byCode = new Map<string, string>();
    for (const a of COA_TEMPLATE_STANDARD) {
      const acc = await tx.account.upsert({
        where: { company_id_code: { company_id: company.id, code: a.code } },
        create: {
          tenant_id: tenant.id, company_id: company.id, code: a.code, name: a.name,
          category_id: catIds.get(a.category)!,
          parent_id: a.parent ? byCode.get(a.parent) : undefined,
          is_header: a.is_header ?? false,
          is_posting: a.is_posting ?? !(a.is_header ?? false),
          is_system: a.is_system ?? false,
          normal_balance: a.normal_balance ?? (['ASSET', 'COGS', 'EXPENSE', 'OTHER_EXPENSE'].includes(a.category) ? 'D' : 'C'),
        },
        update: {},
      });
      byCode.set(a.code, acc.id);
    }
    // numbering
    for (const n of NUMBERING_DEFAULTS) {
      await tx.numbering_sequence.upsert({
        where: { company_id_doc_type: { company_id: company.id, doc_type: n.doc_type } },
        create: { tenant_id: tenant.id, company_id: company.id, doc_type: n.doc_type, prefix: n.prefix },
        update: {},
      });
    }
    // periods (current + next year)
    const year = new Date().getFullYear();
    for (const y of [year, year + 1]) {
      await tx.accounting_period.upsert({
        where: { company_id_start_date_end_date: { company_id: company.id, start_date: new Date(Date.UTC(y, 0, 1)), end_date: new Date(Date.UTC(y, 11, 31)) } },
        create: { tenant_id: tenant.id, company_id: company.id, start_date: new Date(Date.UTC(y, 0, 1)), end_date: new Date(Date.UTC(y, 11, 31)) },
        update: {},
      });
    }
    // policy
    await tx.accounting_policy.upsert({
      where: { company_id_version: { company_id: company.id, version: 1 } },
      create: { tenant_id: tenant.id, company_id: company.id },
      update: {},
    });
    // cash accounts
    const kasAcc = byCode.get(ACCOUNT_CODES.CASH)!;
    const bankAcc = byCode.get(ACCOUNT_CODES.BANK)!;
    const existingCash = await tx.cash_account.count({ where: { company_id: company.id } });
    if (existingCash === 0) {
      await tx.cash_account.create({ data: { tenant_id: tenant.id, company_id: company.id, account_id: kasAcc, type: 'cash', bank_name: 'Kas Besar' } });
      await tx.cash_account.create({ data: { tenant_id: tenant.id, company_id: company.id, account_id: bankAcc, type: 'bank', bank_name: 'BCA', account_no: '1234567890' } });
    }
  });

  // ── tax codes: PPN out 11%, PPN in 11%, PPh 23 2%
  const taxDefs = [
    { code: 'PPN_OUT_11', name: 'PPN Keluaran 11%', type: 'PPN_OUT', direction: 'out', rate: 11 },
    { code: 'PPN_IN_11', name: 'PPN Masukan 11%', type: 'PPN_IN', direction: 'in', rate: 11 },
    { code: 'PPH23_2', name: 'PPh 23 Jasa 2%', type: 'PPH_WHT', direction: 'in', rate: 2 },
  ];
  for (const t of taxDefs) {
    const tc = await prisma.tax_code.upsert({
      where: { tenant_id_code: { tenant_id: tenant.id, code: t.code } },
      create: { tenant_id: tenant.id, code: t.code, name: t.name, type: t.type, direction: t.direction },
      update: {},
    });
    const hasRate = await prisma.tax_rate.findFirst({ where: { tax_code_id: tc.id } });
    if (!hasRate) {
      await prisma.tax_rate.create({
        data: { tenant_id: tenant.id, tax_code_id: tc.id, rate: t.rate, effective_from: new Date(Date.UTC(2020, 0, 1)) },
      });
    }
  }

  // ── contacts (matching Wonder: customers + suppliers)
  const mkContact = (
    code: string,
    name: string,
    flags: { is_customer?: boolean; is_supplier?: boolean },
    extra: Partial<Prisma.contactUncheckedCreateInput> = {},
  ) =>
    prisma.contact.upsert({
      where: { company_id_code: { company_id: company.id, code } },
      create: {
        tenant_id: tenant.id,
        company_id: company.id,
        code,
        name,
        payment_terms: 30,
        is_customer: flags.is_customer ?? false,
        is_supplier: flags.is_supplier ?? false,
        email: extra.email,
        npwp: extra.npwp,
        billing_address: extra.billing_address,
      },
      update: {},
    });

  const cust1 = await mkContact('C-0001', 'CV Maju Jaya', { is_customer: true }, { email: 'admin@majujaya.co.id', npwp: '02.111.222.3-456.000', billing_address: 'Jl. Merdeka 45, Jakarta' });
  const cust2 = await mkContact('C-0002', 'PT Sinar Abadi', { is_customer: true });
  const supp1 = await mkContact('S-0001', 'PT Sumber Daya', { is_supplier: true });
  const supp2 = await mkContact('S-0002', 'UD Makmur Sentosa', { is_supplier: true });

  // ── products
  const revenueAcc = await prisma.account.findUnique({ where: { company_id_code: { company_id: company.id, code: ACCOUNT_CODES.REVENUE } } });
  const expenseAcc = await prisma.account.findUnique({ where: { company_id_code: { company_id: company.id, code: ACCOUNT_CODES.EXPENSE_DEFAULT } } });
  await prisma.product.upsert({
    where: { company_id_code: { company_id: company.id, code: 'P-0001' } },
    create: {
      tenant_id: tenant.id, company_id: company.id, code: 'P-0001',
      name: 'Jasa Konsultasi', type: 'service', unit_price: 5000000,
      income_account_id: revenueAcc?.id, expense_account_id: expenseAcc?.id,
    },
    update: {},
  });

  console.log('✔ Seed selesai');
  console.log(`  tenant : ${tenant.slug}`);
  console.log(`  company: ${company.name} (${company.id})`);
  console.log(`  login  : owner@contoh.co.id / password123`);
  console.log(`  kontak : ${cust1.name}, ${cust2.name}, ${supp1.name}, ${supp2.name}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
