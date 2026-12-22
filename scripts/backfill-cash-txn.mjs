/** Backfill cash_transaction untuk pembayaran & pengeluaran lama (pra-fix). Idempotent. */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const existing = new Set(
  (await prisma.cash_transaction.findMany({ select: { source_type: true, source_id: true } }))
    .map((t) => `${t.source_type}:${t.source_id}`),
);
let n = 0;

const custPays = await prisma.customer_payment.findMany({
  where: { cash_account_id: { not: null }, status: { not: "cancelled" } },
  include: { customer: { select: { name: true } } },
});
for (const p of custPays) {
  if (existing.has(`customer_payment:${p.id}`)) continue;
  await prisma.cash_transaction.create({
    data: {
      tenant_id: p.tenant_id, company_id: p.company_id,
      cash_account_id: p.cash_account_id, doc_no: p.doc_no,
      txn_date: p.payment_date, direction: "in", amount: p.amount,
      contact_id: p.customer_id, category: "payment",
      source_type: "customer_payment", source_id: p.id,
      reference: p.reference, description: `Pembayaran ${p.doc_no} — ${p.customer.name}`,
      journal_id: p.journal_id, created_by: p.created_by,
    },
  });
  n++;
}

const suppPays = await prisma.supplier_payment.findMany({
  where: { cash_account_id: { not: null }, status: { not: "cancelled" } },
  include: { supplier: { select: { name: true } } },
});
for (const p of suppPays) {
  if (existing.has(`supplier_payment:${p.id}`)) continue;
  await prisma.cash_transaction.create({
    data: {
      tenant_id: p.tenant_id, company_id: p.company_id,
      cash_account_id: p.cash_account_id, doc_no: p.doc_no,
      txn_date: p.payment_date, direction: "out", amount: p.amount,
      contact_id: p.supplier_id, category: "payment",
      source_type: "supplier_payment", source_id: p.id,
      reference: p.reference, description: `Bayar ${p.doc_no} — ${p.supplier.name}`,
      journal_id: p.journal_id, created_by: p.created_by,
    },
  });
  n++;
}

const expenses = await prisma.expense.findMany({
  where: { cash_account_id: { not: null }, payment_method: { not: "credit" }, status: "posted" },
});
for (const e of expenses) {
  if (existing.has(`expense:${e.id}`)) continue;
  await prisma.cash_transaction.create({
    data: {
      tenant_id: e.tenant_id, company_id: e.company_id,
      cash_account_id: e.cash_account_id, doc_no: e.doc_no,
      txn_date: e.expense_date, direction: "out", amount: e.total,
      contact_id: e.contact_id, category: "payment",
      source_type: "expense", source_id: e.id,
      description: `Pengeluaran ${e.doc_no}${e.payee ? ` — ${e.payee}` : ""}`,
      journal_id: e.posted_journal_id, created_by: e.created_by,
    },
  });
  n++;
}

console.log(`backfill: ${n} cash_transaction dibuat (${custPays.length} cust_pay, ${suppPays.length} supp_pay, ${expenses.length} expense dicek)`);
await prisma.$disconnect();
