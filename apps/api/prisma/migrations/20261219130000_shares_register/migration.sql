-- AlterTable
ALTER TABLE "ShareCategory" ADD COLUMN     "maxPerInvestor" INTEGER,
ADD COLUMN     "minQuantity" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ShareOrder" ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "acceptedTerms" JSONB,
ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "reviewerId" TEXT;

-- CreateTable
CREATE TABLE "ShareRegisterEntry" (
    "id" TEXT NOT NULL,
    "certificateNo" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "investorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "pricePerShare" DECIMAL(18,2) NOT NULL,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareRegisterEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShareRegisterEntry_certificateNo_key" ON "ShareRegisterEntry"("certificateNo");

-- CreateIndex
CREATE INDEX "ShareRegisterEntry_investorId_idx" ON "ShareRegisterEntry"("investorId");

-- CreateIndex
CREATE INDEX "ShareRegisterEntry_categoryId_idx" ON "ShareRegisterEntry"("categoryId");

-- CreateIndex
CREATE INDEX "ShareOrder_investorId_status_idx" ON "ShareOrder"("investorId", "status");

-- CreateIndex
CREATE INDEX "ShareOrder_status_createdAt_idx" ON "ShareOrder"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ShareRegisterEntry" ADD CONSTRAINT "ShareRegisterEntry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ShareCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareRegisterEntry" ADD CONSTRAINT "ShareRegisterEntry_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "Investor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareRegisterEntry" ADD CONSTRAINT "ShareRegisterEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShareOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Database-level protection for shares (same spirit as the ten rules).
-- The register of shares is append-only.
CREATE TRIGGER share_register_append_only BEFORE UPDATE OR DELETE ON "ShareRegisterEntry" FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Never more shares issued than authorised, never a negative holding.
ALTER TABLE "ShareCategory" ADD CONSTRAINT share_issued_within_authorised CHECK ("issuedQuantity" >= 0 AND "issuedQuantity" <= "authorizedQuantity");
ALTER TABLE "Shareholding" ADD CONSTRAINT share_holding_non_negative CHECK (quantity >= 0);
ALTER TABLE "ShareRegisterEntry" ADD CONSTRAINT share_register_positive CHECK (quantity > 0);

-- What the investor agreed to cannot change afterwards: the amount, the price and the total are locked; only the status moves.
CREATE OR REPLACE FUNCTION lock_share_order_terms() RETURNS trigger AS $$
BEGIN
  IF NEW."investorId" <> OLD."investorId" OR NEW."categoryId" <> OLD."categoryId" OR NEW.quantity <> OLD.quantity
     OR NEW.price <> OLD.price OR NEW.total <> OLD.total THEN
    RAISE EXCEPTION 'A share order cannot be edited after it is made. Only its status can change.' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD."acceptedTerms" IS NOT NULL AND NEW."acceptedTerms" IS DISTINCT FROM OLD."acceptedTerms" THEN
    RAISE EXCEPTION 'The terms the investor accepted cannot be changed.' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER share_order_terms_locked BEFORE UPDATE ON "ShareOrder" FOR EACH ROW EXECUTE FUNCTION lock_share_order_terms();
