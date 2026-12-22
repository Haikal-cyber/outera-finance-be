-- CreateTable
CREATE TABLE "sales_quote" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "quote_date" DATE NOT NULL,
    "valid_until" DATE NOT NULL,
    "reference" TEXT,
    "payment_terms" INTEGER NOT NULL DEFAULT 30,
    "currency" TEXT NOT NULL DEFAULT 'IDR',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "revisions" JSONB,
    "subtotal" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "other_cost" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(20,2) NOT NULL,
    "notes" TEXT,
    "sent_at" TIMESTAMP(3),
    "responded_at" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "sales_quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_quote_item" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "product_id" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(20,4) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(20,2) NOT NULL,
    "discount_pct" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_code_id" TEXT,
    "tax_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(20,2) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sales_quote_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_order" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "quote_id" TEXT,
    "doc_no" TEXT NOT NULL,
    "order_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "subtotal" DECIMAL(20,2) NOT NULL,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(20,2) NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_order_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_quote_tenant_id_idx" ON "sales_quote"("tenant_id");

-- CreateIndex
CREATE INDEX "sales_quote_company_id_status_idx" ON "sales_quote"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quote_company_id_doc_no_key" ON "sales_quote"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "sales_quote_item_tenant_id_idx" ON "sales_quote_item"("tenant_id");

-- CreateIndex
CREATE INDEX "sales_quote_item_quote_id_idx" ON "sales_quote_item"("quote_id");

-- CreateIndex
CREATE INDEX "sales_order_tenant_id_idx" ON "sales_order"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_order_company_id_doc_no_key" ON "sales_order"("company_id", "doc_no");

-- AddForeignKey
ALTER TABLE "sales_quote" ADD CONSTRAINT "sales_quote_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quote" ADD CONSTRAINT "sales_quote_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quote_item" ADD CONSTRAINT "sales_quote_item_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "sales_quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quote_item" ADD CONSTRAINT "sales_quote_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quote_item" ADD CONSTRAINT "sales_quote_item_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "sales_quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
