/** Hapus dokumen bertanda [SEED-FREIGHT] (dipakai saat seed gagal di tengah). */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const MARK = "%SEED-FREIGHT%";

const quotes = await prisma.sales_quote.findMany({ where: { notes: { contains: "SEED-FREIGHT" } }, select: { id: true, doc_no: true } });
const orders = await prisma.sales_order.findMany({
  where: { OR: [{ notes: { contains: "SEED-FREIGHT" } }, { quote_id: { in: quotes.map((q) => q.id) } }] },
  select: { id: true, doc_no: true },
});
const soIds = orders.map((o) => o.id);
const deliveries = await prisma.delivery_note.findMany({ where: { order_id: { in: soIds } }, select: { id: true } });
const invs = await prisma.sales_invoice.findMany({ where: { notes: { contains: "SEED-FREIGHT" } }, select: { id: true, doc_no: true } });

await prisma.delivery_note_item.deleteMany({ where: { delivery_id: { in: deliveries.map((d) => d.id) } } });
await prisma.delivery_note.deleteMany({ where: { id: { in: deliveries.map((d) => d.id) } } });
await prisma.sales_order.updateMany({ where: { id: { in: soIds } }, data: { invoice_id: null } });
await prisma.sales_invoice_item.deleteMany({ where: { invoice_id: { in: invs.map((i) => i.id) } } });
await prisma.sales_invoice.deleteMany({ where: { id: { in: invs.map((i) => i.id) } } });
await prisma.sales_order_item.deleteMany({ where: { order_id: { in: soIds } } });
await prisma.sales_order.deleteMany({ where: { id: { in: soIds } } });
await prisma.sales_quote_item.deleteMany({ where: { quote_id: { in: quotes.map((q) => q.id) } } });
await prisma.sales_quote.deleteMany({ where: { id: { in: quotes.map((q) => q.id) } } });

console.log(`hapus: ${quotes.length} quote, ${orders.length} SO, ${deliveries.length} SJ, ${invs.length} invoice`);
await prisma.$disconnect();
