-- AlterTable
ALTER TABLE "sales_order" ADD COLUMN     "cancelled_at" TIMESTAMP(3),
ADD COLUMN     "confirmed_at" TIMESTAMP(3),
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'IDR',
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "est_delivery" DATE,
ADD COLUMN     "invoice_id" TEXT,
ADD COLUMN     "other_cost" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "payment_terms" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "sent_at" TIMESTAMP(3),
ALTER COLUMN "status" SET DEFAULT 'draft',
ALTER COLUMN "tax_total" SET DEFAULT 0;

-- CreateTable
CREATE TABLE "sales_order_item" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "product_id" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(20,4) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(20,2) NOT NULL,
    "discount_pct" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax_code_id" TEXT,
    "tax_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(20,2) NOT NULL,
    "qty_reserved" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "qty_delivered" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sales_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_note" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "delivery_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'shipped',
    "notes" TEXT,
    "posted_journal_id" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_note_item" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "delivery_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "product_id" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(20,4) NOT NULL,

    CONSTRAINT "delivery_note_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_order_item_tenant_id_idx" ON "sales_order_item"("tenant_id");

-- CreateIndex
CREATE INDEX "sales_order_item_order_id_idx" ON "sales_order_item"("order_id");

-- CreateIndex
CREATE INDEX "delivery_note_tenant_id_idx" ON "delivery_note"("tenant_id");

-- CreateIndex
CREATE INDEX "delivery_note_order_id_idx" ON "delivery_note"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_note_company_id_doc_no_key" ON "delivery_note"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "delivery_note_item_tenant_id_idx" ON "delivery_note_item"("tenant_id");

-- CreateIndex
CREATE INDEX "delivery_note_item_delivery_id_idx" ON "delivery_note_item"("delivery_id");

-- CreateIndex
CREATE INDEX "sales_order_company_id_status_idx" ON "sales_order"("company_id", "status");

-- AddForeignKey
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "sales_invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_item" ADD CONSTRAINT "sales_order_item_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_item" ADD CONSTRAINT "sales_order_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_item" ADD CONSTRAINT "sales_order_item_tax_code_id_fkey" FOREIGN KEY ("tax_code_id") REFERENCES "tax_code"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note" ADD CONSTRAINT "delivery_note_posted_journal_id_fkey" FOREIGN KEY ("posted_journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "delivery_note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "sales_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_note_item" ADD CONSTRAINT "delivery_note_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
