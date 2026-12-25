-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "lastLowBalanceAlertAt" TIMESTAMP(3),
ADD COLUMN     "notifyPrefs" JSONB NOT NULL DEFAULT '{"lowBalanceSms":true,"lowBalanceEmail":true}',
ADD COLUMN     "testCreditOnly" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "expandedAt" TIMESTAMP(3),
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "pausedAt" TIMESTAMP(3);
