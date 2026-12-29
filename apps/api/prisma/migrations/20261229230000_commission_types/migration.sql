-- Direct and referral commission. Existing commission records stay as they are: they become DIRECT.
CREATE TYPE "CommissionType" AS ENUM ('DIRECT', 'REFERRAL');
ALTER TABLE "Agent" ADD COLUMN "recruitedByAgentId" TEXT;
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_recruitedByAgentId_fkey" FOREIGN KEY ("recruitedByAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Agent" ADD CONSTRAINT "agent_not_own_recruiter" CHECK ("recruitedByAgentId" IS NULL OR "recruitedByAgentId" <> "id");
ALTER TABLE "CommissionRule" ADD COLUMN "type" "CommissionType" NOT NULL DEFAULT 'DIRECT';
ALTER TABLE "CommissionRule" ADD COLUMN "fixedAmount" DECIMAL(18,2);
ALTER TABLE "CommissionRule" ADD COLUMN "minInvestment" DECIMAL(18,2);
ALTER TABLE "Commission" ADD COLUMN "type" "CommissionType" NOT NULL DEFAULT 'DIRECT';
ALTER TABLE "Commission" ADD COLUMN "sourceAgentId" TEXT;
ALTER TABLE "Commission" ADD COLUMN "ruleId" TEXT;
ALTER TABLE "Commission" ADD COLUMN "fixedAmount" DECIMAL(18,2);
UPDATE "Commission" SET "sourceAgentId" = "agentId" WHERE "sourceAgentId" IS NULL;
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_sourceAgentId_fkey" FOREIGN KEY ("sourceAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP INDEX "Commission_investmentId_key";
CREATE UNIQUE INDEX "Commission_investmentId_type_key" ON "Commission"("investmentId", "type");
CREATE INDEX "Commission_agentId_idx" ON "Commission"("agentId");
