-- Automatic affiliate payouts through Paystack split payments.
-- Additive only: no existing column, row, code or link changes. Existing
-- affiliates become APPROVED (they could already earn), existing
-- commissions become MANUAL (cashed out as before).

-- CreateEnum
CREATE TYPE "AffiliateStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'DEACTIVATED');
CREATE TYPE "AffiliateCommissionMethod" AS ENUM ('MANUAL', 'SPLIT');

-- AlterTable
ALTER TABLE "AffiliateProfile"
ADD COLUMN "status" "AffiliateStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN "statusNote" TEXT,
ADD COLUMN "reviewedAt" TIMESTAMP(3),
ADD COLUMN "reviewedById" UUID,
ADD COLUMN "socialLink" TEXT,
ADD COLUMN "bankCode" TEXT,
ADD COLUMN "bankVerifiedAt" TIMESTAMP(3),
ADD COLUMN "subaccountCode" TEXT,
ADD COLUMN "commissionPercentOverride" INTEGER;

ALTER TABLE "AffiliateCommission"
ADD COLUMN "method" "AffiliateCommissionMethod" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN "reference" TEXT,
ADD COLUMN "grossAmountKobo" INTEGER,
ADD COLUMN "paystackFeeKobo" INTEGER,
ADD COLUMN "affiliateNetKobo" INTEGER,
ADD COLUMN "sabiroleShareKobo" INTEGER,
ADD COLUMN "subaccountCode" TEXT,
ADD COLUMN "settlementStatus" TEXT,
ADD COLUMN "reversedAt" TIMESTAMP(3),
ADD COLUMN "reversalReason" TEXT;

ALTER TABLE "InternshipPayment"
ADD COLUMN "refundedAt" TIMESTAMP(3),
ADD COLUMN "affiliateSplit" JSONB;

-- CreateTable
CREATE TABLE "AffiliateAuditLog" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "affiliateId" UUID,
    "actorId" UUID,
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AffiliateAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaystackWebhookEvent" (
    "key" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "reference" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "PaystackWebhookEvent_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "AffiliateProfile_subaccountCode_key" ON "AffiliateProfile"("subaccountCode");
CREATE INDEX "AffiliateAuditLog_affiliateId_createdAt_idx" ON "AffiliateAuditLog"("affiliateId", "createdAt");
CREATE INDEX "AffiliateAuditLog_action_actorId_createdAt_idx" ON "AffiliateAuditLog"("action", "actorId", "createdAt");

-- Supabase exposes public tables through its REST API; like the other
-- tables here, these are only reached through the server (Prisma).
ALTER TABLE "AffiliateAuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaystackWebhookEvent" ENABLE ROW LEVEL SECURITY;
