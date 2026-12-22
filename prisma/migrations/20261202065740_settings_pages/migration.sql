-- AlterTable
ALTER TABLE "accounting_policy" ADD COLUMN     "allow_negative_stock" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "auto_post_invoice" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "cogs_at" TEXT NOT NULL DEFAULT 'delivery',
ADD COLUMN     "partial_allocation" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ppn_default" DECIMAL(10,4) NOT NULL DEFAULT 11,
ADD COLUMN     "ppn_self_borne" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reversal_approval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "week_start" TEXT NOT NULL DEFAULT 'monday';

-- AlterTable
ALTER TABLE "app_user" ADD COLUMN     "last_login_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "company" ADD COLUMN     "date_format" TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
ADD COLUMN     "email" TEXT,
ADD COLUMN     "nib" TEXT,
ADD COLUMN     "number_format" TEXT NOT NULL DEFAULT 'id-ID',
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "website" TEXT;

-- CreateTable
CREATE TABLE "tax_config" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "pkp_status" BOOLEAN NOT NULL DEFAULT true,
    "ppn_rate" DECIMAL(10,4) NOT NULL DEFAULT 11,
    "ppn_lm_rate" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "ppn_self_borne" BOOLEAN NOT NULL DEFAULT false,
    "pph23_rate" DECIMAL(10,4) NOT NULL DEFAULT 2,
    "pph42_rate" DECIMAL(10,4) NOT NULL DEFAULT 0.5,
    "pph21_threshold" DECIMAL(20,2) NOT NULL DEFAULT 54000000,
    "efaktur_npwp" TEXT,
    "faktur_series" TEXT,
    "spt_due_day" INTEGER NOT NULL DEFAULT 15,
    "efaktur_integration" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tax_config_company_id_key" ON "tax_config"("company_id");

-- CreateIndex
CREATE INDEX "tax_config_tenant_id_idx" ON "tax_config"("tenant_id");

-- AddForeignKey
ALTER TABLE "tax_config" ADD CONSTRAINT "tax_config_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
