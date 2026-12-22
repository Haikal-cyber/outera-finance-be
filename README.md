# Outera Backend

NestJS + Prisma + PostgreSQL — REST API untuk Outera Accounting SaaS (MVP scope).
Mengimplementasikan spec di `../research/` (database-design, architecture, accounting-rules).

## Quickstart

```bash
cp .env.example .env
docker compose up -d          # postgres:16 + redis:7
npm install
npx prisma migrate dev        # buat schema
npm run seed                  # demo tenant "PT Contoh Jaya"
npm run start:dev             # http://localhost:3000
```

Swagger: **http://localhost:3000/docs**

Login seed: `owner@contoh.co.id` / `password123`
Gunakan `X-Company: <company_id>` header pada request ber-scope company
(company id dicetak saat seed / `GET /v1/auth/me`).

## Modul (MVP)

| Modul | Endpoint utama |
|---|---|
| auth | `POST /v1/auth/register|login|refresh`, `GET /v1/auth/me` |
| onboarding | `POST /v1/onboarding/company|coa-template`, `PUT /v1/onboarding/preferences` |
| dashboard | `GET /v1/dashboard/summary` |
| COA | `GET/POST /v1/accounts`, `PATCH /v1/accounts/:id` |
| jurnal | `GET/POST /v1/journal-entries`, `POST /v1/journal-entries/:id/reverse` |
| periode | `GET/POST /v1/accounting-periods`, `POST /v1/accounting-periods/:id/close|reopen` |
| sales | `GET/POST /v1/sales-invoices`, `POST :id/post|void|send` |
| AR | `GET/POST /v1/customer-payments` (+allocations), `GET /v1/receivables?customer_id=`, `GET /v1/customers/:id/statement` (kartu piutang) |
| purchasing | `GET/POST /v1/purchase-invoices`, `POST :id/post|void` |
| AP | `GET/POST /v1/supplier-payments`, `GET /v1/payables?supplier_id=` |
| expenses | `GET/POST /v1/expenses`, `POST :id/post|void` |
| cash & bank | `GET/POST /v1/cash-bank/accounts|transactions|transfers` |
| reports | `GET /v1/reports/trial-balance|general-ledger|balance-sheet|income-statement|ar-aging|ap-aging|tax-summary` |
| tax | `GET/POST /v1/tax-codes`, `POST :id/rates`, `GET /v1/tax-transactions` |
| settings | `GET/PUT /v1/settings/accounting-policy`, `GET/PUT /v1/settings/numbering` |
| audit | `GET /v1/audit-logs` |
| kontak/produk | `GET/POST/PATCH/DELETE /v1/contacts`, `/v1/products` |
| users/roles | `GET/POST /v1/users`, `GET /v1/roles` |

## Journal Engine (`src/modules/accounting/posting.service.ts`)

Validasi per `JOURNAL_ENGINE_SPECIFICATION` — V-01 balance, V-02 ≥2 baris,
V-03 akun posting, V-04 periode terbuka, V-05 XOR debit/kredit,
V-06 idempoten via `posting_registry` (1 sumber → 1 jurnal), V-08 immutable
(koreksi hanya via reversal). Posting + dokumen + subledger + `account_balance`
projection atomic dalam satu transaksi DB.

Journal mapping:
- invoice → Dr Piutang Usaha / Cr Pendapatan / Cr PPN Keluaran
- payment → Dr Kas·Bank / Cr Piutang (+Cr Uang Muka Pelanggan utk overpayment→advance)
- bill → Dr Beban·Aset / Dr PPN Masukan / Cr Hutang Usaha
- supplier payment → Dr Hutang Usaha (+Dr Uang Muka Pemasok) / Cr Kas·Bank
- expense → Dr Beban / Cr Kas atau Hutang
- transfer → Dr Kas tujuan / Cr Kas asal

## Konvensi API (API_ARCHITECTURE)

- Prefix `/v1`; JWT Bearer; header `X-Company` wajib utk endpoint company-scoped.
- `Idempotency-Key` pada POST finansial → replay response tersimpan.
- Error shape `{code, message, details, trace_id}`.
- Money = Decimal (serialize sebagai number via TransformInterceptor).
- List = offset pagination (`page`, `limit` → `{data, meta}`); GL = cursor (`next_cursor`).

## Default OPEN DECISIONs (untuk direview)

- IDR-only (kolom currency/fx ada, fx_rate=1).
- RLS Postgres off — isolasi via `tenant_id`/`company_id` di application layer.
- Auto-post dok operasional; approval workflow belum diaktifkan (flag disiapkan).
- Retur / credit note / debit note: tabel ada, reversal via jurnal — flow UI belum.
- Inventory, fixed assets, rekonsiliasi bank, laporan arus kas: **F2/F3 — out of scope**.
- Aging/outstanding dihitung live dari subledger (belum materialized `aging_projection`).

## Tests

```bash
npm test          # unit: posting engine (V-01..V-06, reversal)
```
