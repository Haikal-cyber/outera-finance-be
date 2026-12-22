-- AlterTable
ALTER TABLE "product" ADD COLUMN     "inventory_account_id" TEXT,
ADD COLUMN     "stock" DECIMAL(20,4) NOT NULL DEFAULT 0,
ADD COLUMN     "unit" TEXT NOT NULL DEFAULT 'pcs';

-- CreateTable
CREATE TABLE "stock_movement" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "txn_date" DATE NOT NULL,
    "product_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "qty" DECIMAL(20,4) NOT NULL,
    "balance_after" DECIMAL(20,4) NOT NULL,
    "source_type" TEXT,
    "source_id" TEXT,
    "source_doc_no" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_opname" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "doc_no" TEXT NOT NULL,
    "opname_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "notes" TEXT,
    "journal_id" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_opname_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_opname_item" (
    "id" TEXT NOT NULL,
    "opname_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "system_qty" DECIMAL(20,4) NOT NULL,
    "physical_qty" DECIMAL(20,4) NOT NULL,
    "diff" DECIMAL(20,4) NOT NULL,
    "unit_cost" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "stock_opname_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_movement_tenant_id_idx" ON "stock_movement"("tenant_id");

-- CreateIndex
CREATE INDEX "stock_movement_company_id_product_id_txn_date_idx" ON "stock_movement"("company_id", "product_id", "txn_date");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movement_company_id_doc_no_key" ON "stock_movement"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "stock_opname_tenant_id_idx" ON "stock_opname"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_opname_company_id_doc_no_key" ON "stock_opname"("company_id", "doc_no");

-- CreateIndex
CREATE INDEX "stock_opname_item_opname_id_idx" ON "stock_opname_item"("opname_id");

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_inventory_account_id_fkey" FOREIGN KEY ("inventory_account_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname" ADD CONSTRAINT "stock_opname_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname" ADD CONSTRAINT "stock_opname_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_item" ADD CONSTRAINT "stock_opname_item_opname_id_fkey" FOREIGN KEY ("opname_id") REFERENCES "stock_opname"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_opname_item" ADD CONSTRAINT "stock_opname_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
