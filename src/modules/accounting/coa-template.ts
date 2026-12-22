/**
 * Indonesian SMB COA template (digunakan onboarding step 3).
 * Codes referenced by posting engine via ACCOUNT_CODES below — keep in sync.
 */
export interface CoaAccountDef {
  code: string;
  name: string;
  category: string;
  parent?: string;
  is_header?: boolean;
  is_posting?: boolean;
  normal_balance?: 'D' | 'C';
  is_system?: boolean;
}

export const COA_CATEGORIES = [
  { code: 'ASSET', name: 'Aset', normal_balance: 'D', sort_order: 1 },
  { code: 'LIABILITY', name: 'Kewajiban', normal_balance: 'C', sort_order: 2 },
  { code: 'EQUITY', name: 'Ekuitas', normal_balance: 'C', sort_order: 3 },
  { code: 'REVENUE', name: 'Pendapatan', normal_balance: 'C', sort_order: 4 },
  { code: 'COGS', name: 'Harga Pokok Penjualan', normal_balance: 'D', sort_order: 5 },
  { code: 'EXPENSE', name: 'Beban Operasional', normal_balance: 'D', sort_order: 6 },
  { code: 'OTHER_INCOME', name: 'Pendapatan Lain', normal_balance: 'C', sort_order: 7 },
  { code: 'OTHER_EXPENSE', name: 'Beban Lain-lain', normal_balance: 'D', sort_order: 8 },
] as const;

const H = { is_header: true, is_posting: false };

export const COA_TEMPLATE_STANDARD: CoaAccountDef[] = [
  // ── Aset
  { code: '1-1000', name: 'Aset Lancar', category: 'ASSET', ...H },
  { code: '1-1100', name: 'Kas Besar', category: 'ASSET', parent: '1-1000', is_system: true },
  { code: '1-1110', name: 'Bank BCA', category: 'ASSET', parent: '1-1000', is_system: true },
  { code: '1-1120', name: 'Bank Mandiri', category: 'ASSET', parent: '1-1000' },
  { code: '1-1300', name: 'Piutang Usaha', category: 'ASSET', parent: '1-1000', is_system: true },
  { code: '1-1400', name: 'PPN Masukan', category: 'ASSET', parent: '1-1000', is_system: true },
  { code: '1-1500', name: 'Uang Muka Pemasok', category: 'ASSET', parent: '1-1000', is_system: true },
  { code: '1-1600', name: 'Persediaan Barang', category: 'ASSET', parent: '1-1000' },
  { code: '1-1700', name: 'Beban Dibayar Dimuka', category: 'ASSET', parent: '1-1000' },
  { code: '1-2000', name: 'Aset Tetap', category: 'ASSET', ...H },
  { code: '1-2100', name: 'Peralatan & Kendaraan', category: 'ASSET', parent: '1-2000' },
  { code: '1-2200', name: 'Akumulasi Penyusutan', category: 'ASSET', parent: '1-2000', normal_balance: 'C' },

  // ── Kewajiban
  { code: '2-1000', name: 'Kewajiban Lancar', category: 'LIABILITY', ...H },
  { code: '2-1100', name: 'Hutang Usaha', category: 'LIABILITY', parent: '2-1000', is_system: true, normal_balance: 'C' },
  { code: '2-1200', name: 'PPN Keluaran', category: 'LIABILITY', parent: '2-1000', is_system: true, normal_balance: 'C' },
  { code: '2-1300', name: 'Uang Muka Pelanggan', category: 'LIABILITY', parent: '2-1000', is_system: true, normal_balance: 'C' },
  { code: '2-1400', name: 'Hutang PPh', category: 'LIABILITY', parent: '2-1000', normal_balance: 'C' },
  { code: '2-1500', name: 'Hutang Gaji', category: 'LIABILITY', parent: '2-1000', normal_balance: 'C' },
  { code: '2-2000', name: 'Kewajiban Jangka Panjang', category: 'LIABILITY', ...H },
  { code: '2-2100', name: 'Hutang Bank', category: 'LIABILITY', parent: '2-2000', normal_balance: 'C' },

  // ── Ekuitas
  { code: '3-1000', name: 'Ekuitas', category: 'EQUITY', ...H },
  { code: '3-1100', name: 'Modal Disetor', category: 'EQUITY', parent: '3-1000', normal_balance: 'C' },
  { code: '3-1200', name: 'Laba Ditahan', category: 'EQUITY', parent: '3-1000', normal_balance: 'C' },
  { code: '3-1300', name: 'Laba Tahun Berjalan', category: 'EQUITY', parent: '3-1000', normal_balance: 'C' },

  // ── Pendapatan
  { code: '4-1000', name: 'Pendapatan', category: 'REVENUE', ...H },
  { code: '4-1100', name: 'Pendapatan Penjualan', category: 'REVENUE', parent: '4-1000', normal_balance: 'C' },
  { code: '4-1200', name: 'Pendapatan Jasa', category: 'REVENUE', parent: '4-1000', normal_balance: 'C' },
  { code: '4-1300', name: 'Retur & Potongan Penjualan', category: 'REVENUE', parent: '4-1000', normal_balance: 'D' },

  // ── HPP
  { code: '5-1000', name: 'Harga Pokok Penjualan', category: 'COGS', ...H },
  { code: '5-1100', name: 'HPP Penjualan', category: 'COGS', parent: '5-1000' },

  // ── Beban Operasional
  { code: '6-1000', name: 'Beban Operasional', category: 'EXPENSE', ...H },
  { code: '6-1100', name: 'Beban Gaji', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1200', name: 'Beban Sewa', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1300', name: 'Beban Utilitas', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1400', name: 'Beban Transportasi', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1500', name: 'Beban Pemasaran', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1600', name: 'Beban Administrasi & Umum', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1700', name: 'Beban Penyusutan', category: 'EXPENSE', parent: '6-1000' },
  { code: '6-1900', name: 'Beban Operasional Lainnya', category: 'EXPENSE', parent: '6-1000' },

  // ── Lain-lain
  { code: '7-1000', name: 'Pendapatan Lain-lain', category: 'OTHER_INCOME', normal_balance: 'C' },
  { code: '8-1000', name: 'Beban Lain-lain', category: 'OTHER_EXPENSE' },
];

/** Journal-posting defaults resolved by account code (system accounts above). */
export const ACCOUNT_CODES = {
  CASH: '1-1100',
  BANK: '1-1110',
  AR: '1-1300',
  PPN_IN: '1-1400',
  SUPPLIER_ADVANCE: '1-1500',
  INVENTORY: '1-1600',
  AP: '2-1100',
  PPN_OUT: '2-1200',
  CUSTOMER_ADVANCE: '2-1300',
  REVENUE: '4-1100',
  COGS: '5-1100',
  EXPENSE_DEFAULT: '6-1900',
  OTHER_INCOME: '7-1000',
  OTHER_EXPENSE: '8-1000',
} as const;

/** Default document numbering (prefix per doc_type per company). */
export const NUMBERING_DEFAULTS: { doc_type: string; prefix: string }[] = [
  { doc_type: 'sales_invoice', prefix: 'INV-2025-' },
  { doc_type: 'purchase_invoice', prefix: 'BILL-2025-' },
  { doc_type: 'customer_payment', prefix: 'PAY-2025-' },
  { doc_type: 'supplier_payment', prefix: 'PAY-SUP-2025-' },
  { doc_type: 'journal_entry', prefix: 'JE-2025-' },
  { doc_type: 'expense', prefix: 'EXP-2025-' },
  { doc_type: 'cash_transaction', prefix: 'TRX-2025-' },
  { doc_type: 'bank_transfer', prefix: 'TRF-2025-' },
  { doc_type: 'credit_note', prefix: 'CN-2025-' },
  { doc_type: 'debit_note', prefix: 'DN-2025-' },
  { doc_type: 'contact', prefix: 'C-' },
  { doc_type: 'stock_movement', prefix: 'MOV-2025-' },
  { doc_type: 'stock_opname', prefix: 'OPN-2025-' },
];

/** Permission catalog — seeded globally; roles get subsets. */
export const PERMISSIONS = [
  'accounting:coa',
  'accounting:journal',
  'accounting:post',
  'accounting:reverse',
  'accounting:period',
  'sales:read',
  'sales:write',
  'sales:post',
  'purchasing:read',
  'purchasing:write',
  'purchasing:post',
  'expenses:read',
  'expenses:write',
  'cashbank:read',
  'cashbank:write',
  'contacts:read',
  'contacts:write',
  'reports:read',
  'tax:read',
  'tax:write',
  'settings:company',
  'settings:users',
  'settings:accounting',
  'audit:read',
] as const;
