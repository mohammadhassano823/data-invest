-- A paid commission whose investment was reversed becomes a recovery the Super Admin follows up. New table only, nothing existing changes.
CREATE TYPE "RecoveryStatus" AS ENUM ('OPEN', 'RECOVERED', 'WAIVED');
CREATE TABLE "CommissionRecovery" (
  "id" TEXT NOT NULL, "commissionId" TEXT NOT NULL, "investmentId" TEXT NOT NULL, "agentId" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL, "reason" TEXT NOT NULL, "status" "RecoveryStatus" NOT NULL DEFAULT 'OPEN',
  "recoveryReference" TEXT, "proofKey" TEXT, "resolutionNote" TEXT, "resolvedById" TEXT, "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommissionRecovery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CommissionRecovery_commissionId_key" ON "CommissionRecovery"("commissionId");
CREATE INDEX "CommissionRecovery_status_idx" ON "CommissionRecovery"("status");
ALTER TABLE "CommissionRecovery" ADD CONSTRAINT "CommissionRecovery_commissionId_fkey" FOREIGN KEY ("commissionId") REFERENCES "Commission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CommissionRecovery" ADD CONSTRAINT "CommissionRecovery_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
