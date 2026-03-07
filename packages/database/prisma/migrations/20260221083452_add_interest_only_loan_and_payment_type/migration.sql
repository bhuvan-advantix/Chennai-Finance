-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('EMI', 'INTEREST', 'PRINCIPAL');

-- AlterEnum
ALTER TYPE "LoanType" ADD VALUE 'INTEREST_ONLY';

-- AlterTable
ALTER TABLE "Collection" ADD COLUMN     "paymentType" "PaymentType" NOT NULL DEFAULT 'EMI';
