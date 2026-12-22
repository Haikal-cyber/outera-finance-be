-- AlterTable
ALTER TABLE "expense" ADD COLUMN     "category" TEXT,
ADD COLUMN     "is_reimbursable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payee" TEXT;
