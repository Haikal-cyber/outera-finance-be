-- CreateTable
CREATE TABLE "payment_deduction" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "account_id" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "description" TEXT,

    CONSTRAINT "payment_deduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payable_deduction" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "account_id" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "description" TEXT,

    CONSTRAINT "payable_deduction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_deduction_tenant_id_idx" ON "payment_deduction"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_deduction_account_id_idx" ON "payment_deduction"("account_id");

-- CreateIndex
CREATE INDEX "payable_deduction_tenant_id_idx" ON "payable_deduction"("tenant_id");

-- CreateIndex
CREATE INDEX "payable_deduction_account_id_idx" ON "payable_deduction"("account_id");

-- AddForeignKey
ALTER TABLE "payment_deduction" ADD CONSTRAINT "payment_deduction_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "customer_payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_deduction" ADD CONSTRAINT "payment_deduction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable_deduction" ADD CONSTRAINT "payable_deduction_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "supplier_payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payable_deduction" ADD CONSTRAINT "payable_deduction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
