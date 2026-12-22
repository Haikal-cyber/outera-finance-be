-- CreateTable
CREATE TABLE "tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'trial',
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "base_currency" TEXT NOT NULL DEFAULT 'IDR',
    "fiscal_year_start" INTEGER NOT NULL DEFAULT 1,
    "npwp" TEXT,
    "pkp_status" BOOLEAN NOT NULL DEFAULT false,
    "address" TEXT,
    "logo_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_user" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_token" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permission" (
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,

    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "company_membership" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "branch_scope" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "company_membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_category" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normal_balance" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "account_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "parent_id" TEXT,
    "is_header" BOOLEAN NOT NULL DEFAULT false,
    "is_posting" BOOLEAN NOT NULL DEFAULT true,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "normal_balance" TEXT NOT NULL DEFAULT 'D',
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_policy" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "basis" TEXT NOT NULL DEFAULT 'accrual',
    "inventory_method" TEXT NOT NULL DEFAULT 'FIFO',
    "depreciation_method" TEXT NOT NULL DEFAULT 'straight_line',
    "revenue_policy" TEXT NOT NULL DEFAULT 'on_invoice',
    "rounding" TEXT NOT NULL DEFAULT 'half_up',
    "locked_after_tx" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_period" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "closed_by" TEXT,
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_period_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entry" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "journal_type" TEXT NOT NULL DEFAULT 'manual',
    "txn_date" DATE NOT NULL,
    "posting_date" DATE NOT NULL,
    "period_id" TEXT,
    "description" TEXT,
    "reference" TEXT,
    "source_type" TEXT,
    "source_id" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "fx_rate" DECIMAL(20,8) NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "reversal_of_id" TEXT,
    "reversed_by_id" TEXT,
    "total_debit" DECIMAL(20,2) NOT NULL,
    "total_credit" DECIMAL(20,2) NOT NULL,
    "created_by" TEXT,
    "posted_by" TEXT,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_line" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "journal_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "debit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "description" TEXT,
    "contact_id" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "journal_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "posting_registry" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "journal_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "posting_registry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_balance" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "period_id" TEXT,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "debit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "balance" DECIMAL(20,2) NOT NULL DEFAULT 0,

    CONSTRAINT "account_balance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "numbering_sequence" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 5,
    "reset_policy" TEXT NOT NULL DEFAULT 'none',

    CONSTRAINT "numbering_sequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_code" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "gl_account_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tax_code_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rate" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "tax_code_id" TEXT NOT NULL,
    "rate" DECIMAL(10,4) NOT NULL,
    "inclusive" BOOLEAN NOT NULL DEFAULT false,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "regulation_ref" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',

    CONSTRAINT "tax_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_transaction_line" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "doc_id" TEXT NOT NULL,
    "doc_line_id" TEXT,
    "tax_code_id" TEXT NOT NULL,
    "taxable_base" DECIMAL(20,2) NOT NULL,
    "rate_snapshot" DECIMAL(10,4) NOT NULL,
    "tax_amount" DECIMAL(20,2) NOT NULL,
    "direction" TEXT NOT NULL,
    "doc_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_transaction_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "currency" (
    "code" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "decimals" INTEGER NOT NULL DEFAULT 2,

    CONSTRAINT "currency_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "exchange_rate" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "from_ccy" TEXT NOT NULL,
    "to_ccy" TEXT NOT NULL,
    "rate" DECIMAL(20,8) NOT NULL,
    "rate_date" DATE NOT NULL,
    "source" TEXT,

    CONSTRAINT "exchange_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_customer" BOOLEAN NOT NULL DEFAULT false,
    "is_supplier" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT,
    "phone" TEXT,
    "npwp" TEXT,
    "pkp_status" BOOLEAN NOT NULL DEFAULT false,
    "billing_address" TEXT,
    "shipping_address" TEXT,
    "pic_name" TEXT,
    "payment_terms" INTEGER NOT NULL DEFAULT 30,
    "credit_limit" DECIMAL(20,2),
    "ar_account_id" TEXT,
    "ap_account_id" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'service',
    "description" TEXT,
    "unit_price" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "purchase_price" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "income_account_id" TEXT,
    "expense_account_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "subtotal" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(20,2) NOT NULL,
    "outstanding" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "fx_rate" DECIMAL(20,8) NOT NULL DEFAULT 1,
    "posted_journal_id" TEXT,
    "notes" TEXT,
    "sent_at" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_item" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "product_id" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(20,4) NOT NULL DEFAULT 1,
    "uom" TEXT NOT NULL DEFAULT 'pcs',
    "unit_price" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_code_id" TEXT,
    "tax_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(20,2) NOT NULL,
    "revenue_account_id" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sales_invoice_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_payment" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "allocated_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "unallocated" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "method" TEXT NOT NULL DEFAULT 'transfer',
    "cash_account_id" TEXT,
    "reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "journal_id" TEXT,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocation" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "receivable_id" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "allocation_date" DATE NOT NULL,

    CONSTRAINT "payment_allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receivable" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "paid_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "returned_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "writtenoff_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "outstanding" DECIMAL(20,2) NOT NULL,
    "due_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receivable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_advance" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "applied_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "remaining" DECIMAL(20,2) NOT NULL,
    "source_payment_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "journal_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_advance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_note" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "invoice_id" TEXT,
    "doc_no" TEXT NOT NULL,
    "reason" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "applied_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "journal_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "supplier_invoice_no" TEXT,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "subtotal" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(20,2) NOT NULL,
    "outstanding" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "fx_rate" DECIMAL(20,8) NOT NULL DEFAULT 1,
    "posted_journal_id" TEXT,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_item" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "product_id" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(20,4) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_code_id" TEXT,
    "tax_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(20,2) NOT NULL,
    "account_id" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_invoice_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payment" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "allocated_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "unallocated" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "method" TEXT NOT NULL DEFAULT 'transfer',
    "cash_account_id" TEXT,
    "reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "journal_id" TEXT,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payable_allocation" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "payable_id" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "allocation_date" DATE NOT NULL,

    CONSTRAINT "payable_allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payable" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "paid_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "returned_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "writtenoff_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "outstanding" DECIMAL(20,2) NOT NULL,
    "due_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_advance" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "applied_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "remaining" DECIMAL(20,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "journal_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_advance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debit_note" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "invoice_id" TEXT,
    "doc_no" TEXT NOT NULL,
    "reason" TEXT,
    "amount" DECIMAL(20,2) NOT NULL,
    "applied_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "journal_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debit_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "contact_id" TEXT,
    "doc_no" TEXT NOT NULL,
    "expense_date" DATE NOT NULL,
    "subtotal" DECIMAL(20,2) NOT NULL,
    "tax_total" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(20,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "payment_method" TEXT NOT NULL DEFAULT 'cash',
    "cash_account_id" TEXT,
    "posted_journal_id" TEXT,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_item" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "expense_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "expense_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_account" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'bank',
    "bank_name" TEXT,
    "account_no" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "cash_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_transaction" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "cash_account_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "txn_date" DATE NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "contact_id" TEXT,
    "category" TEXT,
    "account_id" TEXT,
    "source_type" TEXT,
    "source_id" TEXT,
    "description" TEXT,
    "journal_id" TEXT,
    "reconciled_status" TEXT NOT NULL DEFAULT 'unrecon',
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_transfer" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "from_account_id" TEXT NOT NULL,
    "to_account_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "txn_date" DATE NOT NULL,
    "description" TEXT,
    "journal_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "summary" TEXT,
    "changes" JSONB,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_key" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT,
    "key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status_code" INTEGER,
    "response" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachment" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT,
    "size" INTEGER,
    "url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenant_slug_key" ON "tenant"("slug");

-- CreateIndex
CREATE INDEX "company_tenant_id_idx" ON "company"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "company_tenant_id_name_key" ON "company"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "branch_tenant_id_idx" ON "branch"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "branch_company_id_code_key" ON "branch"("company_id", "code");

-- CreateIndex
CREATE INDEX "warehouse_tenant_id_idx" ON "warehouse"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_company_id_code_key" ON "warehouse"("company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "app_user_email_key" ON "app_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_token_token_hash_key" ON "refresh_token"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_token_user_id_idx" ON "refresh_token"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_tenant_id_name_key" ON "role"("tenant_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "permission_code_key" ON "permission"("code");

-- CreateIndex
CREATE INDEX "company_membership_tenant_id_idx" ON "company_membership"("tenant_id");

-- CreateIndex
CREATE INDEX "company_membership_user_id_idx" ON "company_membership"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "company_membership_company_id_user_id_key" ON "company_membership"("company_id", "user_id");

-- CreateIndex
CREATE INDEX "account_category_tenant_id_idx" ON "account_category"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_category_company_id_code_key" ON "account_category"("company_id", "code");

-- CreateIndex
CREATE INDEX "account_tenant_id_idx" ON "account"("tenant_id");

-- CreateIndex
CREATE INDEX "account_category_id_idx" ON "account"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_company_id_code_key" ON "account"("company_id", "code");

-- CreateIndex
CREATE INDEX "accounting_policy_tenant_id_idx" ON "accounting_policy"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_policy_company_id_version_key" ON "accounting_policy"("company_id", "version");

-- CreateIndex
CREATE INDEX "accounting_period_tenant_id_idx" ON "accounting_period"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_period_company_id_start_date_end_date_key" ON "accounting_period"("company_id", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "journal_entry_tenant_id_idx" ON "journal_entry"("tenant_id");

-- CreateIndex
CREATE INDEX "journal_entry_company_id_posting_date_idx" ON "journal_entry"("company_id", "posting_date");

-- CreateIndex
CREATE INDEX "journal_entry_company_id_source_type_source_id_idx" ON "journal_entry"("company_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "journal_entry_company_id_status_idx" ON "journal_entry"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entry_company_id_doc_no_key" ON "journal_entry"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "journal_line_tenant_id_idx" ON "journal_line"("tenant_id");

-- CreateIndex
CREATE INDEX "journal_line_journal_id_idx" ON "journal_line"("journal_id");

-- CreateIndex
CREATE INDEX "journal_line_account_id_idx" ON "journal_line"("account_id");

-- CreateIndex
CREATE INDEX "posting_registry_tenant_id_idx" ON "posting_registry"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "posting_registry_company_id_source_type_source_id_key" ON "posting_registry"("company_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "account_balance_tenant_id_idx" ON "account_balance"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_balance_company_id_account_id_year_month_key" ON "account_balance"("company_id", "account_id", "year", "month");

-- CreateIndex
CREATE INDEX "numbering_sequence_tenant_id_idx" ON "numbering_sequence"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "numbering_sequence_company_id_doc_type_key" ON "numbering_sequence"("company_id", "doc_type");

-- CreateIndex
CREATE UNIQUE INDEX "tax_code_tenant_id_code_key" ON "tax_code"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "tax_rate_tenant_id_idx" ON "tax_rate"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "tax_rate_tax_code_id_effective_from_key" ON "tax_rate"("tax_code_id", "effective_from");

-- CreateIndex
CREATE INDEX "tax_transaction_line_tenant_id_idx" ON "tax_transaction_line"("tenant_id");

-- CreateIndex
CREATE INDEX "tax_transaction_line_company_id_doc_type_doc_id_idx" ON "tax_transaction_line"("company_id", "doc_type", "doc_id");

-- CreateIndex
CREATE UNIQUE INDEX "exchange_rate_tenant_id_from_ccy_to_ccy_rate_date_key" ON "exchange_rate"("tenant_id", "from_ccy", "to_ccy", "rate_date");

-- CreateIndex
CREATE INDEX "contact_tenant_id_idx" ON "contact"("tenant_id");

-- CreateIndex
CREATE INDEX "contact_company_id_is_customer_idx" ON "contact"("company_id", "is_customer");

-- CreateIndex
CREATE INDEX "contact_company_id_is_supplier_idx" ON "contact"("company_id", "is_supplier");

-- CreateIndex
CREATE UNIQUE INDEX "contact_company_id_code_key" ON "contact"("company_id", "code");

-- CreateIndex
CREATE INDEX "product_tenant_id_idx" ON "product"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_company_id_code_key" ON "product"("company_id", "code");

-- CreateIndex
CREATE INDEX "sales_invoice_tenant_id_idx" ON "sales_invoice"("tenant_id");

-- CreateIndex
CREATE INDEX "sales_invoice_company_id_status_idx" ON "sales_invoice"("company_id", "status");

-- CreateIndex
CREATE INDEX "sales_invoice_company_id_invoice_date_idx" ON "sales_invoice"("company_id", "invoice_date");

-- CreateIndex
CREATE INDEX "sales_invoice_customer_id_idx" ON "sales_invoice"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoice_company_id_doc_no_key" ON "sales_invoice"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "sales_invoice_item_tenant_id_idx" ON "sales_invoice_item"("tenant_id");

-- CreateIndex
CREATE INDEX "sales_invoice_item_invoice_id_idx" ON "sales_invoice_item"("invoice_id");

-- CreateIndex
CREATE INDEX "customer_payment_tenant_id_idx" ON "customer_payment"("tenant_id");

-- CreateIndex
CREATE INDEX "customer_payment_company_id_payment_date_idx" ON "customer_payment"("company_id", "payment_date");

-- CreateIndex
CREATE INDEX "customer_payment_customer_id_idx" ON "customer_payment"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_payment_company_id_doc_no_key" ON "customer_payment"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "payment_allocation_tenant_id_idx" ON "payment_allocation"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_allocation_invoice_id_idx" ON "payment_allocation"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocation_payment_id_invoice_id_key" ON "payment_allocation"("payment_id", "invoice_id");

-- CreateIndex
CREATE INDEX "receivable_tenant_id_idx" ON "receivable"("tenant_id");

-- CreateIndex
CREATE INDEX "receivable_company_id_status_idx" ON "receivable"("company_id", "status");

-- CreateIndex
CREATE INDEX "receivable_customer_id_idx" ON "receivable"("customer_id");

-- CreateIndex
CREATE INDEX "receivable_due_date_idx" ON "receivable"("due_date");

-- CreateIndex
CREATE UNIQUE INDEX "receivable_invoice_id_key" ON "receivable"("invoice_id");

-- CreateIndex
CREATE INDEX "customer_advance_tenant_id_idx" ON "customer_advance"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_advance_company_id_doc_no_key" ON "customer_advance"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "credit_note_tenant_id_idx" ON "credit_note"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_note_company_id_doc_no_key" ON "credit_note"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "purchase_invoice_tenant_id_idx" ON "purchase_invoice"("tenant_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_company_id_status_idx" ON "purchase_invoice"("company_id", "status");

-- CreateIndex
CREATE INDEX "purchase_invoice_company_id_invoice_date_idx" ON "purchase_invoice"("company_id", "invoice_date");

-- CreateIndex
CREATE INDEX "purchase_invoice_supplier_id_idx" ON "purchase_invoice"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoice_company_id_doc_no_key" ON "purchase_invoice"("company_id", "doc_no");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoice_company_id_supplier_id_supplier_invoice_no_key" ON "purchase_invoice"("company_id", "supplier_id", "supplier_invoice_no");

-- CreateIndex
CREATE INDEX "purchase_invoice_item_tenant_id_idx" ON "purchase_invoice_item"("tenant_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_item_invoice_id_idx" ON "purchase_invoice_item"("invoice_id");

-- CreateIndex
CREATE INDEX "supplier_payment_tenant_id_idx" ON "supplier_payment"("tenant_id");

-- CreateIndex
CREATE INDEX "supplier_payment_company_id_payment_date_idx" ON "supplier_payment"("company_id", "payment_date");

-- CreateIndex
CREATE INDEX "supplier_payment_supplier_id_idx" ON "supplier_payment"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payment_company_id_doc_no_key" ON "supplier_payment"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "payable_allocation_tenant_id_idx" ON "payable_allocation"("tenant_id");

-- CreateIndex
CREATE INDEX "payable_allocation_invoice_id_idx" ON "payable_allocation"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "payable_allocation_payment_id_invoice_id_key" ON "payable_allocation"("payment_id", "invoice_id");

-- CreateIndex
CREATE INDEX "payable_tenant_id_idx" ON "payable"("tenant_id");

-- CreateIndex
CREATE INDEX "payable_company_id_status_idx" ON "payable"("company_id", "status");

-- CreateIndex
CREATE INDEX "payable_supplier_id_idx" ON "payable"("supplier_id");

-- CreateIndex
CREATE INDEX "payable_due_date_idx" ON "payable"("due_date");

-- CreateIndex
CREATE UNIQUE INDEX "payable_invoice_id_key" ON "payable"("invoice_id");

-- CreateIndex
CREATE INDEX "supplier_advance_tenant_id_idx" ON "supplier_advance"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_advance_company_id_doc_no_key" ON "supplier_advance"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "debit_note_tenant_id_idx" ON "debit_note"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "debit_note_company_id_doc_no_key" ON "debit_note"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "expense_tenant_id_idx" ON "expense"("tenant_id");

-- CreateIndex
CREATE INDEX "expense_company_id_expense_date_idx" ON "expense"("company_id", "expense_date");

-- CreateIndex
CREATE INDEX "expense_company_id_status_idx" ON "expense"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "expense_company_id_doc_no_key" ON "expense"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "expense_item_tenant_id_idx" ON "expense_item"("tenant_id");

-- CreateIndex
CREATE INDEX "expense_item_expense_id_idx" ON "expense_item"("expense_id");

-- CreateIndex
CREATE INDEX "cash_account_tenant_id_idx" ON "cash_account"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_account_company_id_account_no_key" ON "cash_account"("company_id", "account_no");

-- CreateIndex
CREATE INDEX "cash_transaction_tenant_id_idx" ON "cash_transaction"("tenant_id");

-- CreateIndex
CREATE INDEX "cash_transaction_cash_account_id_txn_date_idx" ON "cash_transaction"("cash_account_id", "txn_date");

-- CreateIndex
CREATE UNIQUE INDEX "cash_transaction_company_id_doc_no_key" ON "cash_transaction"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "bank_transfer_tenant_id_idx" ON "bank_transfer"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_transfer_company_id_doc_no_key" ON "bank_transfer"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "audit_log_tenant_id_idx" ON "audit_log"("tenant_id");

-- CreateIndex
CREATE INDEX "audit_log_company_id_entity_entity_id_idx" ON "audit_log"("company_id", "entity", "entity_id");

-- CreateIndex
CREATE INDEX "audit_log_created_at_idx" ON "audit_log"("created_at");

-- CreateIndex
CREATE INDEX "idempotency_key_company_id_idx" ON "idempotency_key"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_key_tenant_id_key_key" ON "idempotency_key"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "attachment_tenant_id_idx" ON "attachment"("tenant_id");

-- CreateIndex
CREATE INDEX "attachment_entity_type_entity_id_idx" ON "attachment"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "company" ADD CONSTRAINT "company_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch" ADD CONSTRAINT "branch_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse" ADD CONSTRAINT "warehouse_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse" ADD CONSTRAINT "warehouse_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role" ADD CONSTRAINT "role_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_membership" ADD CONSTRAINT "company_membership_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_membership" ADD CONSTRAINT "company_membership_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_membership" ADD CONSTRAINT "company_membership_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_membership" ADD CONSTRAINT "company_membership_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_category" ADD CONSTRAINT "account_category_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "account_category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_policy" ADD CONSTRAINT "accounting_policy_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_period" ADD CONSTRAINT "accounting_period_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_line" ADD CONSTRAINT "journal_line_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_line" ADD CONSTRAINT "journal_line_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posting_registry" ADD CONSTRAINT "posting_registry_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_balance" ADD CONSTRAINT "account_balance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_balance" ADD CONSTRAINT "account_balance_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "numbering_sequence" ADD CONSTRAINT "numbering_sequence_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rate" ADD CONSTRAINT "tax_rate_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_transaction_line" ADD CONSTRAINT "tax_transaction_line_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_transaction_line" ADD CONSTRAINT "tax_transaction_line_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_ar_account_id_fkey" FOREIGN KEY ("ar_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_ap_account_id_fkey" FOREIGN KEY ("ap_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_income_account_id_fkey" FOREIGN KEY ("income_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_expense_account_id_fkey" FOREIGN KEY ("expense_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice" ADD CONSTRAINT "sales_invoice_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice" ADD CONSTRAINT "sales_invoice_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice" ADD CONSTRAINT "sales_invoice_posted_journal_id_fkey" FOREIGN KEY ("posted_journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "sales_invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_item" ADD CONSTRAINT "sales_invoice_item_revenue_account_id_fkey" FOREIGN KEY ("revenue_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payment" ADD CONSTRAINT "customer_payment_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payment" ADD CONSTRAINT "customer_payment_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payment" ADD CONSTRAINT "customer_payment_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "cash_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payment" ADD CONSTRAINT "customer_payment_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "customer_payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "sales_invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_receivable_id_fkey" FOREIGN KEY ("receivable_id") REFERENCES "receivable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivable" ADD CONSTRAINT "receivable_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivable" ADD CONSTRAINT "receivable_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivable" ADD CONSTRAINT "receivable_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "sales_invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_advance" ADD CONSTRAINT "customer_advance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_advance" ADD CONSTRAINT "customer_advance_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_note" ADD CONSTRAINT "credit_note_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_note" ADD CONSTRAINT "credit_note_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_note" ADD CONSTRAINT "credit_note_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "sales_invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice" ADD CONSTRAINT "purchase_invoice_posted_journal_id_fkey" FOREIGN KEY ("posted_journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "purchase_invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_item" ADD CONSTRAINT "purchase_invoice_item_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment" ADD CONSTRAINT "supplier_payment_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment" ADD CONSTRAINT "supplier_payment_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment" ADD CONSTRAINT "supplier_payment_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "cash_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment" ADD CONSTRAINT "supplier_payment_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable_allocation" ADD CONSTRAINT "payable_allocation_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "supplier_payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable_allocation" ADD CONSTRAINT "payable_allocation_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "purchase_invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable_allocation" ADD CONSTRAINT "payable_allocation_payable_id_fkey" FOREIGN KEY ("payable_id") REFERENCES "payable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable" ADD CONSTRAINT "payable_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable" ADD CONSTRAINT "payable_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable" ADD CONSTRAINT "payable_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "purchase_invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_advance" ADD CONSTRAINT "supplier_advance_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_advance" ADD CONSTRAINT "supplier_advance_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debit_note" ADD CONSTRAINT "debit_note_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debit_note" ADD CONSTRAINT "debit_note_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debit_note" ADD CONSTRAINT "debit_note_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "purchase_invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "cash_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_posted_journal_id_fkey" FOREIGN KEY ("posted_journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_item" ADD CONSTRAINT "expense_item_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_account" ADD CONSTRAINT "cash_account_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_account" ADD CONSTRAINT "cash_account_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transaction" ADD CONSTRAINT "cash_transaction_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transaction" ADD CONSTRAINT "cash_transaction_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "cash_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transaction" ADD CONSTRAINT "cash_transaction_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_transaction" ADD CONSTRAINT "cash_transaction_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer" ADD CONSTRAINT "bank_transfer_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer" ADD CONSTRAINT "bank_transfer_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "cash_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer" ADD CONSTRAINT "bank_transfer_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "cash_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer" ADD CONSTRAINT "bank_transfer_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_key" ADD CONSTRAINT "idempotency_key_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
