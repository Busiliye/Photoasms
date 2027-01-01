-- CreateEnum
CREATE TYPE "OtpStatus" AS ENUM ('pending', 'verified', 'failed', 'replaced');

-- CreateEnum
CREATE TYPE "AutomationKind" AS ENUM ('birthday', 'recurring');

-- CreateEnum
CREATE TYPE "AutomationFrequency" AS ENUM ('daily', 'weekly', 'monthly');

-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN     "testMode" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "automationRunId" TEXT;

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "birthDay" INTEGER,
ADD COLUMN     "birthMonth" INTEGER;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "purpose" TEXT,
ADD COLUMN     "secretEnc" TEXT,
ADD COLUMN     "validUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OtpVerification" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "apiKeyId" TEXT,
    "phoneE164" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "status" "OtpStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL,
    "messageId" TEXT,
    "testMode" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SandboxMessage" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "batchId" TEXT,
    "toE164" TEXT NOT NULL,
    "network" "NetworkCode",
    "senderName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "encoding" TEXT NOT NULL,
    "segments" INTEGER NOT NULL,
    "messageType" "MessageType" NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'queued',
    "errorCode" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "finalAt" TIMESTAMP(3),

    CONSTRAINT "SandboxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Automation" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "createdBy" TEXT,
    "name" TEXT NOT NULL,
    "kind" "AutomationKind" NOT NULL,
    "frequency" "AutomationFrequency" NOT NULL DEFAULT 'daily',
    "weekday" INTEGER,
    "dayOfMonth" INTEGER,
    "sendTime" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "senderName" TEXT,
    "messageType" "MessageType" NOT NULL,
    "addOptOut" BOOLEAN NOT NULL DEFAULT true,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "groupIds" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'started',
    "campaignId" TEXT,
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "detail" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OtpVerification_accountId_phoneE164_createdAt_idx" ON "OtpVerification"("accountId", "phoneE164", "createdAt");

-- CreateIndex
CREATE INDEX "OtpVerification_createdAt_idx" ON "OtpVerification"("createdAt");

-- CreateIndex
CREATE INDEX "SandboxMessage_accountId_createdAt_idx" ON "SandboxMessage"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "SandboxMessage_batchId_idx" ON "SandboxMessage"("batchId");

-- CreateIndex
CREATE INDEX "SandboxMessage_createdAt_idx" ON "SandboxMessage"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SandboxMessage_accountId_idempotencyKey_key" ON "SandboxMessage"("accountId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Automation_accountId_createdAt_idx" ON "Automation"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "Automation_active_nextRunAt_idx" ON "Automation"("active", "nextRunAt");

-- CreateIndex
CREATE INDEX "AutomationRun_status_startedAt_idx" ON "AutomationRun"("status", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_automationId_dueAt_key" ON "AutomationRun"("automationId", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_automationRunId_key" ON "Campaign"("automationRunId");

-- CreateIndex
CREATE INDEX "Contact_accountId_birthMonth_birthDay_idx" ON "Contact"("accountId", "birthMonth", "birthDay");

-- AddForeignKey
ALTER TABLE "OtpVerification" ADD CONSTRAINT "OtpVerification_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SandboxMessage" ADD CONSTRAINT "SandboxMessage_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Tenant isolation backstop for the new tables (see 20261226120000_tenant_row_level_security).
ALTER TABLE "OtpVerification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "OtpVerification" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "SandboxMessage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "SandboxMessage" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "Automation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Automation" TO photoasms_tenant USING ("accountId" = current_setting('app.account_id', true)) WITH CHECK ("accountId" = current_setting('app.account_id', true));

ALTER TABLE "AutomationRun" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AutomationRun" TO photoasms_tenant
  USING (EXISTS (SELECT 1 FROM "Automation" a WHERE a."id" = "automationId" AND a."accountId" = current_setting('app.account_id', true)))
  WITH CHECK (EXISTS (SELECT 1 FROM "Automation" a WHERE a."id" = "automationId" AND a."accountId" = current_setting('app.account_id', true)));
