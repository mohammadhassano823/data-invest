ALTER TABLE "Dividend" ADD COLUMN "totalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0, ADD COLUMN "declaredById" TEXT, ADD COLUMN "paidAt" TIMESTAMP(3);
CREATE TABLE "DividendPayout" (
  "id" TEXT NOT NULL, "dividendId" TEXT NOT NULL, "investorId" TEXT NOT NULL, "quantity" INTEGER NOT NULL, "amount" DECIMAL(18,2) NOT NULL,
  "paid" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DividendPayout_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DividendPayout_dividendId_fkey" FOREIGN KEY ("dividendId") REFERENCES "Dividend"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "dividend_payout_positive" CHECK ("amount" > 0 AND "quantity" > 0)
);
CREATE UNIQUE INDEX "DividendPayout_dividendId_investorId_key" ON "DividendPayout"("dividendId", "investorId");
CREATE OR REPLACE FUNCTION dividend_within_receipt() RETURNS trigger AS $$
DECLARE r NUMERIC; used NUMERIC;
BEGIN
  SELECT amount INTO r FROM "ProfitReceipt" WHERE id = NEW."receiptId" FOR UPDATE;
  SELECT COALESCE((SELECT SUM(amount) FROM "ProfitAllocation" WHERE "receiptId" = NEW."receiptId"), 0)
       + COALESCE((SELECT SUM("totalAmount") FROM "Dividend" WHERE "receiptId" = NEW."receiptId" AND id <> NEW.id), 0) INTO used;
  IF used + NEW."totalAmount" > r THEN RAISE EXCEPTION 'Dividend is more than the profit left in this receipt'; END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER dividend_receipt_limit BEFORE INSERT ON "Dividend" FOR EACH ROW EXECUTE FUNCTION dividend_within_receipt();
