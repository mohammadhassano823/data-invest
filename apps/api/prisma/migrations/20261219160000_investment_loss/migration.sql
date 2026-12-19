-- AlterEnum
ALTER TYPE "JournalType" ADD VALUE 'LOSS_RECORDED';

-- CreateTable
CREATE TABLE "InvestmentLoss" (
    "id" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "lossDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "proofKey" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentLoss_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InvestmentLoss_investmentId_idx" ON "InvestmentLoss"("investmentId");

-- AddForeignKey
ALTER TABLE "InvestmentLoss" ADD CONSTRAINT "InvestmentLoss_investmentId_fkey" FOREIGN KEY ("investmentId") REFERENCES "Investment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A loss record is never edited or deleted, and losses can never add up to more than the money invested.
CREATE TRIGGER investment_loss_append_only BEFORE UPDATE OR DELETE ON "InvestmentLoss" FOR EACH ROW EXECUTE FUNCTION forbid_change();
ALTER TABLE "InvestmentLoss" ADD CONSTRAINT investment_loss_positive CHECK (amount > 0);

CREATE OR REPLACE FUNCTION check_loss_within_investment() RETURNS trigger AS $$
DECLARE total numeric; invested numeric;
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO total FROM "InvestmentLoss" WHERE "investmentId" = NEW."investmentId";
  SELECT amount INTO invested FROM "Investment" WHERE id = NEW."investmentId";
  IF total > invested THEN
    RAISE EXCEPTION 'Losses (%) cannot be more than the amount invested (%)', total, invested USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER investment_loss_within_investment AFTER INSERT ON "InvestmentLoss" FOR EACH ROW EXECUTE FUNCTION check_loss_within_investment();
