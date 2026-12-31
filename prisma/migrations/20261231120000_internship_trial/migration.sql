-- The paid 7-day trial of an internship. Only adds a table.

-- CreateTable
CREATE TABLE "InternshipTrial" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" "InternshipPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InternshipTrial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InternshipTrial_applicationId_key" ON "InternshipTrial"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "InternshipTrial_reference_key" ON "InternshipTrial"("reference");

-- AddForeignKey
ALTER TABLE "InternshipTrial" ADD CONSTRAINT "InternshipTrial_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "InternshipApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the server (Prisma) reads this table, never Supabase's public API.
ALTER TABLE "InternshipTrial" ENABLE ROW LEVEL SECURITY;
