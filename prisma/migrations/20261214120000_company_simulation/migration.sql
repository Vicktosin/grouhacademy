-- Company Simulation (Phase 1). Additive only: one new PlatformSettings
-- column with a default (OFF), new tables and their foreign keys. No existing
-- row, column or constraint is changed or removed.

-- CreateEnum
CREATE TYPE "SimulationStatus" AS ENUM ('CHOSEN', 'APPLIED', 'HIRED', 'HIRED_WITH_PLAN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SimMessageDirection" AS ENUM ('IN', 'OUT');

-- AlterTable
ALTER TABLE "PlatformSettings" ADD COLUMN     "companySimulationMode" TEXT NOT NULL DEFAULT 'OFF';

-- CreateTable
CREATE TABLE "SimulationCompany" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "accentColor" TEXT NOT NULL DEFAULT '#1C1D52',
    "profile" JSONB NOT NULL,
    "sourceUrls" JSONB NOT NULL DEFAULT '[]',
    "noticeText" TEXT,
    "lastReviewedAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SimulationCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTrackRole" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "trackKey" TEXT NOT NULL,
    "overrides" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTrackRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSimulation" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "applicationId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "status" "SimulationStatus" NOT NULL DEFAULT 'CHOSEN',
    "noticeAcceptedAt" TIMESTAMP(3),
    "staffId" TEXT,
    "simEmail" TEXT,
    "personas" JSONB,
    "applicationForm" JSONB,
    "interview" JSONB,
    "interviewScore" INTEGER,
    "interviewAttempts" INTEGER NOT NULL DEFAULT 0,
    "hiredAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "board" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSimulation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimMessage" (
    "id" TEXT NOT NULL,
    "simulationId" TEXT NOT NULL,
    "direction" "SimMessageDirection" NOT NULL DEFAULT 'IN',
    "templateKey" TEXT,
    "threadId" TEXT,
    "fromName" TEXT NOT NULL,
    "fromRole" TEXT NOT NULL,
    "fromEmail" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "taskId" TEXT,
    "replyExpected" BOOLEAN NOT NULL DEFAULT false,
    "grade" JSONB,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimStandup" (
    "id" TEXT NOT NULL,
    "simulationId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "yesterday" TEXT NOT NULL,
    "today" TEXT NOT NULL,
    "blockers" TEXT,
    "managerReply" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimStandup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetencyScore" (
    "id" TEXT NOT NULL,
    "simulationId" TEXT NOT NULL,
    "competencyKey" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "taskId" TEXT,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompetencyScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationEvent" (
    "id" TEXT NOT NULL,
    "userId" UUID,
    "companyId" TEXT,
    "name" TEXT NOT NULL,
    "props" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SimulationCompany_slug_key" ON "SimulationCompany"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyTrackRole_companyId_trackKey_key" ON "CompanyTrackRole"("companyId", "trackKey");

-- CreateIndex
CREATE UNIQUE INDEX "UserSimulation_applicationId_key" ON "UserSimulation"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSimulation_staffId_key" ON "UserSimulation"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSimulation_simEmail_key" ON "UserSimulation"("simEmail");

-- CreateIndex
CREATE INDEX "UserSimulation_userId_idx" ON "UserSimulation"("userId");

-- CreateIndex
CREATE INDEX "UserSimulation_companyId_idx" ON "UserSimulation"("companyId");

-- CreateIndex
CREATE INDEX "SimMessage_simulationId_createdAt_idx" ON "SimMessage"("simulationId", "createdAt");

-- CreateIndex
CREATE INDEX "SimMessage_threadId_idx" ON "SimMessage"("threadId");

-- CreateIndex
CREATE UNIQUE INDEX "SimMessage_simulationId_templateKey_key" ON "SimMessage"("simulationId", "templateKey");

-- CreateIndex
CREATE UNIQUE INDEX "SimStandup_simulationId_day_key" ON "SimStandup"("simulationId", "day");

-- CreateIndex
CREATE INDEX "CompetencyScore_simulationId_idx" ON "CompetencyScore"("simulationId");

-- CreateIndex
CREATE UNIQUE INDEX "CompetencyScore_simulationId_competencyKey_source_key" ON "CompetencyScore"("simulationId", "competencyKey", "source");

-- CreateIndex
CREATE INDEX "SimulationEvent_name_createdAt_idx" ON "SimulationEvent"("name", "createdAt");

-- CreateIndex
CREATE INDEX "SimulationEvent_companyId_idx" ON "SimulationEvent"("companyId");

-- AddForeignKey
ALTER TABLE "CompanyTrackRole" ADD CONSTRAINT "CompanyTrackRole_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "SimulationCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSimulation" ADD CONSTRAINT "UserSimulation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSimulation" ADD CONSTRAINT "UserSimulation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "InternshipApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSimulation" ADD CONSTRAINT "UserSimulation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "SimulationCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimMessage" ADD CONSTRAINT "SimMessage_simulationId_fkey" FOREIGN KEY ("simulationId") REFERENCES "UserSimulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimStandup" ADD CONSTRAINT "SimStandup_simulationId_fkey" FOREIGN KEY ("simulationId") REFERENCES "UserSimulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetencyScore" ADD CONSTRAINT "CompetencyScore_simulationId_fkey" FOREIGN KEY ("simulationId") REFERENCES "UserSimulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimulationEvent" ADD CONSTRAINT "SimulationEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

