-- AlterTable: tenant_id nullable dulu untuk backfill
ALTER TABLE "app_user" ADD COLUMN "tenant_id" TEXT;

-- Backfill dari membership yang sudah ada
UPDATE "app_user" u SET "tenant_id" = m."tenant_id"
FROM "company_membership" m
WHERE m."user_id" = u."id" AND m."deleted_at" IS NULL;

-- User yatim tanpa tenant tidak bisa memakai sistem — hapus (refresh_token dulu)
DELETE FROM "refresh_token" WHERE "user_id" IN (SELECT "id" FROM "app_user" WHERE "tenant_id" IS NULL);
DELETE FROM "app_user" WHERE "tenant_id" IS NULL;

-- Sekarang wajib
ALTER TABLE "app_user" ALTER COLUMN "tenant_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "app_user_tenant_id_idx" ON "app_user"("tenant_id");

-- AddForeignKey
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
