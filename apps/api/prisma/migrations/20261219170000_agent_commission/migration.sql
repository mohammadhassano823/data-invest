ALTER TABLE "Agent" ADD COLUMN "businessName" TEXT, ADD COLUMN "ssmNumber" TEXT, ADD COLUMN "businessAddress" TEXT, ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "Commission" ADD COLUMN "proofKey" TEXT, ADD COLUMN "approvedById" TEXT, ADD COLUMN "paidById" TEXT, ADD COLUMN "paidAt" TIMESTAMP(3), ADD COLUMN "reversalReason" TEXT;
ALTER TABLE "Commission" ADD CONSTRAINT "commission_amount_positive" CHECK ("amount" >= 0);
