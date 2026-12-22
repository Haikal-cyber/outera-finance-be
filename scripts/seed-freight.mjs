/**
 * Seed dummy data bisnis freight forwarding (logistik) ke company demo.
 * Semua dokumen dibuat lewat API/service layer → numbering, jurnal, saldo valid.
 * Idempotent per-dokumen: job dicek lewat reference/notes sebelum dibuat.
 *
 * Usage: node scripts/seed-freight.mjs  (backend harus jalan di :3000)
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000/api/v1";
const COMPANY = "46fe418e-d147-48a4-91ca-af647b0520c3";
const EMAIL = process.env.SEED_EMAIL ?? "owner@contoh.co.id";
const PASS = process.env.SEED_PASS ?? "password123";
const MARK = "[SEED-FREIGHT]";

let TOKEN = "";
const H = () => ({
  "content-type": "application/json",
  authorization: `Bearer ${TOKEN}`,
  "x-company": COMPANY,
});

async function api(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, { headers: H(), ...opts });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) {
    const msg = body?.message ?? text;
    throw new Error(`${opts.method ?? "GET"} ${path} → ${res.status}: ${typeof msg === "object" ? JSON.stringify(msg) : msg}`);
  }
  return body;
}
const get = (p) => api(p);
const post = (p, data) => api(p, { method: "POST", body: JSON.stringify(data ?? {}) });
const list = async (p) => { const d = await get(p); return Array.isArray(d) ? d : d?.data ?? []; };

const log = (s) => console.log(`  ${s}`);
const ok = (s) => console.log(`✓ ${s}`);

async function main() {
  // ── auth
  const auth = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASS }),
  }).then((r) => r.json());
  TOKEN = auth.access_token;
  if (!TOKEN) throw new Error("Login gagal");
  ok("Login");

  // ── COA tambahan untuk freight forwarding ────────────────────────────
  console.log("\n— Akun GL —");
  const existingAcc = new Map((await list("/accounts?limit=100")).map((a) => [a.code, a]));
  const ACCOUNTS = [
    { code: "4-1210", name: "Pendapatan Freight Laut", category_code: "REVENUE", parent_code: "4-1000" },
    { code: "4-1220", name: "Pendapatan Freight Udara", category_code: "REVENUE", parent_code: "4-1000" },
    { code: "4-1230", name: "Pendapatan Trucking & Distribusi", category_code: "REVENUE", parent_code: "4-1000" },
    { code: "4-1240", name: "Pendapatan Kepabeanan & Lainnya", category_code: "REVENUE", parent_code: "4-1000" },
    { code: "4-1250", name: "Pendapatan Gudang & Handling", category_code: "REVENUE", parent_code: "4-1000" },
    { code: "5-1210", name: "Beban Freight Vendor", category_code: "COGS", parent_code: "5-1000" },
    { code: "5-1220", name: "Beban Trucking Vendor", category_code: "COGS", parent_code: "5-1000" },
    { code: "5-1230", name: "Beban Kepabeanan & Dokumen", category_code: "COGS", parent_code: "5-1000" },
    { code: "5-1240", name: "Beban Gudang & Bongkar Muat", category_code: "COGS", parent_code: "5-1000" },
    { code: "6-1410", name: "Beban BBM & Operasional Armada", category_code: "EXPENSE", parent_code: "6-1000" },
  ];
  const acc = {};
  for (const a of ACCOUNTS) {
    if (existingAcc.has(a.code)) { acc[a.code] = existingAcc.get(a.code); log(`${a.code} ada`); continue; }
    acc[a.code] = await post("/accounts", { ...a, normal_balance: a.category_code === "REVENUE" ? "C" : "D" });
    ok(`${a.code} ${a.name}`);
  }

  // ── referensi ────────────────────────────────────────────────────────
  const taxes = await list("/tax-codes");
  const PPN_OUT = taxes.find((t) => t.code === "PPN_OUT_11")?.id;
  const PPN_IN = taxes.find((t) => t.code === "PPN_IN_11")?.id;
  const cash = await list("/cash-bank/accounts");
  const kas = cash.find((c) => c.account?.code === "1-1100")?.id;
  const bca = cash.find((c) => c.account?.code === "1-1110")?.id;
  const mandiri = cash.find((c) => c.account?.code === "1-1120")?.id;

  // ── kontak ───────────────────────────────────────────────────────────
  console.log("\n— Kontak —");
  const existingContacts = new Map((await list("/contacts?limit=100")).map((c) => [c.name, c]));
  const CONTACTS = [
    { name: "PT Nusantara Importindo", is_customer: true, npwp: "02.345.678.9-012.000", email: "ap@nusantara-import.co.id", phone: "021-5550192", billing_address: "Jl. Raya Pelabuhan No. 88, Tanjung Priok, Jakarta Utara", pic_name: "Budi Santoso", payment_terms: 30 },
    { name: "CV Sumber Makmur Abadi", is_customer: true, npwp: "03.456.789.0-624.000", email: "finance@sumbermakmur.id", phone: "031-7781234", billing_address: "Jl. Margomulyo Indah II No. 12, Surabaya", pic_name: "Rina Wijaya", payment_terms: 30 },
    { name: "PT Karya Ekspor Nusantara", is_customer: true, npwp: "04.567.890.1-442.000", email: "export@karyaekspor.co.id", phone: "0291-595123", billing_address: "Jl. Raya Tahunan KM 4, Jepara, Jawa Tengah", pic_name: "Hartono Lim", payment_terms: 45 },
    { name: "PT Indo Agro Lestari", is_customer: true, npwp: "05.678.901.2-117.000", email: "logistik@indoagro.id", phone: "061-4552087", billing_address: "Jl. Yos Sudarso KM 10.5, Medan", pic_name: "Sari Panggabean", payment_terms: 30 },
    { name: "PT Samudra Lines Indonesia", is_supplier: true, npwp: "06.789.012.3-093.000", email: "billing@samudralines.co.id", phone: "021-4301882", billing_address: "Gedung Maritim Tower Lt 12, Jakarta Utara", pic_name: "Andi Kurnia", payment_terms: 14 },
    { name: "CV Armada Trans Nusantara", is_supplier: true, npwp: "07.890.123.4-551.000", email: "invoice@armadatrans.id", phone: "021-8842190", billing_address: "Jl. Cakung Cilincing KM 3, Jakarta Timur", pic_name: "Dedi Rahman", payment_terms: 14 },
    { name: "PT Aero Kargo Services", is_supplier: true, npwp: "08.901.234.5-441.000", email: "cs@aerokargo.co.id", phone: "021-5591876", billing_address: "Area Kargo Bandara Soetta Blok D-15, Tangerang", pic_name: "Yoga Pratama", payment_terms: 7 },
    { name: "PT Pabean Solusi Jaya", is_supplier: true, npwp: "09.012.345.6-098.000", email: "finance@pabeansolusi.id", phone: "021-6902334", billing_address: "Jl. Enggano No. 21, Tanjung Priok, Jakarta Utara", pic_name: "Maya Kartika", payment_terms: 14 },
    { name: "PT Gudang Prima Sejahtera", is_supplier: true, npwp: "10.123.456.7-220.000", email: "ar@gudangprima.co.id", phone: "021-4601122", billing_address: "Kawasan Industri MM2100 Blok F-9, Cikarang", pic_name: "Fajar Nugroho", payment_terms: 30 },
  ];
  const ct = {};
  for (const c of CONTACTS) {
    if (existingContacts.has(c.name)) { ct[c.name] = existingContacts.get(c.name); log(`${c.name} ada`); continue; }
    ct[c.name] = await post("/contacts", c);
    ok(`${c.name}`);
  }

  // ── produk jasa ──────────────────────────────────────────────────────
  console.log("\n— Produk jasa —");
  const existingProds = new Map((await list("/products?limit=100")).map((p) => [p.code, p]));
  const PRODUCTS = [
    { code: "J-FRT-F20", name: "Ocean Freight FCL 20'", unit: "container", unit_price: 9500000, purchase_price: 7800000, inc: "4-1210", exp: "5-1210" },
    { code: "J-FRT-F40", name: "Ocean Freight FCL 40'", unit: "container", unit_price: 14000000, purchase_price: 11500000, inc: "4-1210", exp: "5-1210" },
    { code: "J-FRT-LCL", name: "Ocean Freight LCL", unit: "cbm", unit_price: 850000, purchase_price: 600000, inc: "4-1210", exp: "5-1210" },
    { code: "J-FRT-AIR", name: "Air Freight (General Cargo)", unit: "kg", unit_price: 65000, purchase_price: 48000, inc: "4-1220", exp: "5-1210" },
    { code: "J-FRT-CDD", name: "Trucking CDD (Jabodetabek–Jateng)", unit: "trip", unit_price: 2300000, purchase_price: 1800000, inc: "4-1230", exp: "5-1220" },
    { code: "J-FRT-FUSO", name: "Trucking Fuso/Wingbox (Jawa–Sumatera)", unit: "trip", unit_price: 3800000, purchase_price: 2900000, inc: "4-1230", exp: "5-1220" },
    { code: "J-FRT-PIB", name: "Jasa Kepabeanan PIB (Impor)", unit: "doc", unit_price: 1750000, purchase_price: 900000, inc: "4-1240", exp: "5-1230" },
    { code: "J-FRT-PEB", name: "Jasa Kepabeanan PEB (Ekspor)", unit: "doc", unit_price: 1500000, purchase_price: 800000, inc: "4-1240", exp: "5-1230" },
    { code: "J-FRT-HND", name: "Handling Bongkar Muat", unit: "cbm", unit_price: 175000, purchase_price: 110000, inc: "4-1250", exp: "5-1240" },
    { code: "J-FRT-GDG", name: "Sewa Gudang", unit: "pallet/bln", unit_price: 120000, purchase_price: 75000, inc: "4-1250", exp: "5-1240" },
    { code: "J-FRT-ASR", name: "Asuransi Kargo", unit: "shipment", unit_price: 250000, purchase_price: 150000, inc: "4-1240", exp: "5-1230" },
  ];
  const pr = {};
  for (const p of PRODUCTS) {
    if (existingProds.has(p.code)) { pr[p.code] = existingProds.get(p.code); log(`${p.code} ada`); continue; }
    pr[p.code] = await post("/products", {
      code: p.code, name: p.name, type: "service", unit: p.unit,
      unit_price: p.unit_price, purchase_price: p.purchase_price,
      income_account_id: acc[p.inc]?.id, expense_account_id: acc[p.exp]?.id,
    });
    ok(`${p.code} ${p.name}`);
  }
  const item = (code, qty, price, extra = {}) => ({
    product_id: pr[code]?.id, description: pr[code]?.name ?? code,
    qty, uom: pr[code]?.unit ?? "pcs", unit_price: price,
    tax_code_id: PPN_OUT, ...extra,
  });

  // ── dokumen penjualan ────────────────────────────────────────────────
  console.log("\n— Dokumen penjualan (job pengiriman) —");
  const invList = () => list("/sales-invoices?limit=100");
  const findInv = async (job) => (await invList()).find((i) => i.notes?.includes(job));
  const payInvoice = async (inv, { date, amount, account, ref }) => {
    await post("/customer-payments", {
      customer_id: inv.customer_id ?? inv.customer?.id, payment_date: date, amount,
      method: "transfer", cash_account_id: account ?? bca,
      reference: ref, notes: `${MARK} Pelunasan ${inv.doc_no}`,
      allocations: [{ invoice_id: inv.id, amount }],
    });
    ok(`${inv.doc_no} dibayar Rp ${amount.toLocaleString("id-ID")}`);
  };

  /** QUO → accept → convert SO → deliver all → invoice → post */
  async function fullFlow({ customer, quoteDate, validUntil, reference, items, otherCost, notes }) {
    const q = await post("/sales-quotes", {
      customer_id: ct[customer].id, quote_date: quoteDate, valid_until: validUntil,
      reference, payment_terms: ct[customer].payment_terms ?? 30,
      notes: `${MARK} ${reference}${notes ? " · " + notes : ""}`, other_cost: otherCost, items, send: true,
    });
    await post(`/sales-quotes/${q.id}/accept`);
    const so = await post(`/sales-quotes/${q.id}/convert`);
    const soFull = await get(`/sales-orders/${so.id}`);
    await post(`/sales-orders/${so.id}/deliveries`, {
      items: soFull.items.map((i) => ({ order_item_id: i.id, qty: Number(i.qty) })),
      notes: `${MARK} Pengiriman ${reference}`,
    });
    const inv = await post(`/sales-orders/${so.id}/invoice`);
    await post(`/sales-invoices/${inv.id}/post`);
    ok(`${q.doc_no} → ${so.doc_no} → ${inv.doc_no} (posted)`);
    return inv;
  }

  // JOB-101: import elektronik Shanghai→Jakarta — lunas
  {
    let inv = await findInv("JOB-2026-1101");
    if (!inv) {
      inv = await fullFlow({
        customer: "PT Nusantara Importindo",
        quoteDate: "2026-11-02", validUntil: "2026-11-16",
        reference: "JOB-2026-1101 · B/L COSU6312345 · SHA→JKT",
        otherCost: 350000,
        items: [
          item("J-FRT-F40", 1, 14000000, { description: "Ocean Freight FCL 40' — Shanghai → Jakarta (B/L COSU6312345)" }),
          item("J-FRT-PIB", 1, 1750000),
          item("J-FRT-CDD", 2, 2300000, { description: "Trucking CDD — Pelabuhan Priok → Gudang Cikarang" }),
          item("J-FRT-HND", 18, 175000),
        ],
      });
    }
    const full = await get(`/sales-invoices/${inv.id}`);
    if (Number(full.outstanding) > 0 && full.status !== "draft") {
      await payInvoice(full, { date: "2026-12-01", amount: Number(full.outstanding), ref: "JOB-2026-1101" });
    } else log(`${full.doc_no} sudah lunas/draft — skip pembayaran`);
  }

  // JOB-102: distribusi FMCG JKT→SBY — bayar sebagian 60%
  {
    let inv = await findInv("JOB-2026-1102");
    if (!inv) {
      inv = await fullFlow({
        customer: "CV Sumber Makmur Abadi",
        quoteDate: "2026-11-10", validUntil: "2026-11-24",
        reference: "JOB-2026-1102 · DO-SBY-4471",
        items: [
          item("J-FRT-FUSO", 3, 3800000, { description: "Trucking Fuso/Wingbox — Jakarta → Surabaya (3 trip)" }),
          item("J-FRT-HND", 15, 175000),
          item("J-FRT-GDG", 10, 120000, { description: "Sewa Gudang — transit Surabaya (10 pallet/bln)" }),
        ],
      });
    }
    const full = await get(`/sales-invoices/${inv.id}`);
    const partial = Math.round(Number(full.total) * 0.6);
    if (Number(full.outstanding) > 0 && Number(full.outstanding) >= partial && full.status !== "draft") {
      await payInvoice(full, { date: "2026-12-02", amount: partial, account: mandiri ?? bca, ref: "JOB-2026-1102" });
    } else log(`${full.doc_no} sudah dibayar/draft — skip`);
  }

  // JOB-1087: ekspor furniture JKT→Rotterdam — invoice backdated, overdue
  if (!(await findInv("JOB-2026-1087"))) {
    const inv = await post("/sales-invoices", {
      customer_id: ct["PT Karya Ekspor Nusantara"].id,
      invoice_date: "2026-10-12", due_date: "2026-11-11",
      notes: `${MARK} JOB-2026-1087 · PEB 004521 · JKT→RTM`,
      other_cost: 250000,
      items: [
        item("J-FRT-F20", 2, 9500000, { description: "Ocean Freight FCL 20' ×2 — Jakarta → Rotterdam" }),
        item("J-FRT-PEB", 1, 1500000),
        item("J-FRT-ASR", 1, 250000),
      ],
    });
    await post(`/sales-invoices/${inv.id}/post`);
    ok(`${inv.doc_no} posted — jatuh tempo 11 Nov (overdue)`);
  } else log("JOB-2026-1087 ada");

  // JOB-1115: air freight — posted, belum dibayar
  if (!(await findInv("JOB-2026-1115"))) {
    const inv = await post("/sales-invoices", {
      customer_id: ct["PT Indo Agro Lestari"].id,
      invoice_date: "2026-11-25", due_date: "2026-12-25",
      notes: `${MARK} JOB-2026-1115 · AWB 777-88231 · KNO→CGK`,
      items: [
        item("J-FRT-AIR", 450, 65000, { description: "Air Freight — Kualanamu → Soetta (450 kg general cargo)" }),
        item("J-FRT-ASR", 1, 250000),
      ],
    });
    await post(`/sales-invoices/${inv.id}/post`);
    ok(`${inv.doc_no} posted — belum dibayar`);
  } else log("JOB-2026-1115 ada");

  // JOB-1124: draft invoice trucking tambahan
  if (!(await findInv("JOB-2026-1124"))) {
    const inv = await post("/sales-invoices", {
      customer_id: ct["PT Nusantara Importindo"].id,
      invoice_date: "2026-12-03",
      notes: `${MARK} JOB-2026-1124`,
      items: [item("J-FRT-CDD", 1, 2300000)],
    });
    ok(`${inv.doc_no} draft`);
  } else log("JOB-2026-1124 ada");

  // Penawaran pipeline
  const quoteList = await list("/sales-quotes?limit=100");
  if (!quoteList.some((q) => q.reference?.includes("JOB-2026-1130"))) {
    const q = await post("/sales-quotes", {
      customer_id: ct["CV Sumber Makmur Abadi"].id,
      quote_date: "2026-12-01", valid_until: "2026-12-31",
      reference: "JOB-2026-1130 · LCL JKT→DPS",
      notes: `${MARK} Penawaran distribusi Bali`,
      items: [item("J-FRT-LCL", 12, 850000), item("J-FRT-HND", 12, 175000)],
      send: true,
    });
    ok(`${q.doc_no} terkirim (pipeline)`);
  } else log("JOB-2026-1130 ada");
  if (!quoteList.some((q) => q.reference?.includes("JOB-2026-1131"))) {
    const q = await post("/sales-quotes", {
      customer_id: ct["PT Indo Agro Lestari"].id,
      quote_date: "2026-12-02", valid_until: "2027-01-02",
      reference: "JOB-2026-1131 · FCL 40' Belawan→JKT",
      notes: `${MARK} Penawaran rutin bulanan`,
      items: [item("J-FRT-F40", 1, 14000000)],
    });
    ok(`${q.doc_no} draft`);
  } else log("JOB-2026-1131 ada");

  // ── tagihan vendor ───────────────────────────────────────────────────
  console.log("\n— Tagihan vendor (purchase) —");
  const billItem = (code, qty, price, desc) => ({
    product_id: pr[code]?.id, description: desc ?? pr[code]?.name,
    qty, unit_price: price, tax_code_id: PPN_IN,
    account_id: acc[PRODUCTS.find((p) => p.code === code)?.exp ?? "5-1210"]?.id,
  });
  const bills = await list("/purchase-invoices?limit=100");
  const findBill = (suppInvNo) => bills.find((b) => b.supplier_invoice_no === suppInvNo);

  if (!findBill("SLI-INV-88412")) {
    const b = await post("/purchase-invoices", {
      supplier_id: ct["PT Samudra Lines Indonesia"].id,
      invoice_date: "2026-11-14", due_date: "2026-11-28",
      supplier_invoice_no: "SLI-INV-88412",
      notes: `${MARK} Freight JOB-2026-1101 & 1087`,
      items: [
        billItem("J-FRT-F40", 1, 11500000, "Ocean freight FCL 40' SHA→JKT (vendor)"),
        billItem("J-FRT-F20", 2, 7800000, "Ocean freight FCL 20' ×2 JKT→RTM (vendor)"),
      ],
    });
    await post(`/purchase-invoices/${b.id}/post`);
    const bFull = await get(`/purchase-invoices/${b.id}`);
    const part = Math.round(Number(bFull.total) * 0.5);
    await post("/supplier-payments", {
      supplier_id: ct["PT Samudra Lines Indonesia"].id, payment_date: "2026-11-28",
      amount: part, method: "transfer", cash_account_id: bca,
      reference: "JOB-1101/1087", notes: `${MARK} Bayar sebagian ${b.doc_no}`,
      allocations: [{ invoice_id: b.id, amount: part }],
    });
    ok(`${b.doc_no} posted + dibayar sebagian Rp ${part.toLocaleString("id-ID")}`);
  } else log("SLI-INV-88412 ada");

  if (!findBill("ATN-2026-1107")) {
    const b = await post("/purchase-invoices", {
      supplier_id: ct["CV Armada Trans Nusantara"].id,
      invoice_date: "2026-11-05", due_date: "2026-11-19",
      supplier_invoice_no: "ATN-2026-1107",
      notes: `${MARK} Trucking JOB-1101/1102`,
      items: [
        billItem("J-FRT-CDD", 2, 1800000, "Sewa CDD Priok→Cikarang ×2"),
        billItem("J-FRT-FUSO", 3, 2900000, "Sewa Fuso JKT→SBY ×3"),
      ],
    });
    await post(`/purchase-invoices/${b.id}/post`);
    ok(`${b.doc_no} posted — belum dibayar (overdue)`);
  } else log("ATN-2026-1107 ada");

  if (!findBill("PSJ-INV-2210")) {
    const b = await post("/purchase-invoices", {
      supplier_id: ct["PT Pabean Solusi Jaya"].id,
      invoice_date: "2026-11-08", due_date: "2026-11-22",
      supplier_invoice_no: "PSJ-INV-2210",
      notes: `${MARK} PPJK JOB-1101/1087`,
      items: [
        billItem("J-FRT-PIB", 1, 900000, "Fee PPJK PIB impor"),
        billItem("J-FRT-PEB", 1, 800000, "Fee PPJK PEB ekspor"),
      ],
    });
    await post(`/purchase-invoices/${b.id}/post`);
    const bFull = await get(`/purchase-invoices/${b.id}`);
    const amt = Number(bFull.total);
    await post("/supplier-payments", {
      supplier_id: ct["PT Pabean Solusi Jaya"].id, payment_date: "2026-11-20",
      amount: amt, method: "transfer", cash_account_id: bca,
      reference: "PPJK Nov", notes: `${MARK} Pelunasan ${b.doc_no}`,
      allocations: [{ invoice_id: b.id, amount: amt }],
    });
    ok(`${b.doc_no} posted + dilunasi`);
  } else log("PSJ-INV-2210 ada");

  if (!findBill("GPS-INV-3310")) {
    const b = await post("/purchase-invoices", {
      supplier_id: ct["PT Gudang Prima Sejahtera"].id,
      invoice_date: "2026-12-01", due_date: "2026-12-31",
      supplier_invoice_no: "GPS-INV-3310",
      notes: `${MARK} Sewa gudang Des 2026`,
      items: [billItem("J-FRT-GDG", 40, 75000, "Sewa gudang — 40 pallet Des 2026")],
    });
    ok(`${b.doc_no} draft`);
  } else log("GPS-INV-3310 ada");

  // ── biaya operasional & mutasi kas ───────────────────────────────────
  console.log("\n— Biaya & mutasi kas —");
  const expenses = await list("/expenses?limit=100");
  if (!expenses.some((e) => e.notes?.includes("SEED-FREIGHT"))) {
    await post("/expenses", {
      expense_date: "2026-12-01", payment_method: "cash", cash_account_id: kas,
      payee: "Pool Armada", notes: `${MARK} Operasional armada`,
      items: [
        { account_id: acc["6-1410"].id, description: "BBM solar armada minggu ke-1", amount: 850000 },
        { account_id: acc["6-1410"].id, description: "Tol & parkir Jabodetabek", amount: 210000 },
      ],
    });
    ok("Biaya BBM & tol (kas besar)");
  } else log("Biaya armada ada");

  const transfers = await list("/cash-bank/transfers?limit=100");
  if (!transfers.some((t) => t.reference === "PC-1201")) {
    await post("/cash-bank/transfers", {
      from_account_id: bca, to_account_id: kas, amount: 2000000,
      txn_date: "2026-12-01", reference: "PC-1201", description: `${MARK} Top-up kas kecil`,
    });
    ok("Transfer BCA → Kas Besar Rp 2.000.000");
  } else log("Transfer PC-1201 ada");

  console.log("\nSelesai. Cek /app/sales/quotes, /app/sales/orders, /app/sales/invoices, /app/purchases/bills, /app/reports/*");
}

main().catch((e) => { console.error("\n✗ GAGAL:", e.message); process.exit(1); });
