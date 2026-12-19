CREATE TABLE "BusinessUnit" (
  "id" TEXT NOT NULL, "name" TEXT NOT NULL, "mode" TEXT NOT NULL, "description" TEXT NOT NULL DEFAULT '',
  "location" TEXT NOT NULL DEFAULT '', "website" TEXT NOT NULL DEFAULT '', "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessUnit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "business_unit_mode" CHECK ("mode" IN ('ONLINE', 'OFFLINE'))
);
CREATE UNIQUE INDEX "BusinessUnit_name_key" ON "BusinessUnit"("name");
CREATE TABLE "BusinessEntry" (
  "id" TEXT NOT NULL, "reference" TEXT NOT NULL, "unitId" TEXT NOT NULL, "kind" TEXT NOT NULL, "category" TEXT NOT NULL,
  "description" TEXT NOT NULL, "amount" DECIMAL(18,2) NOT NULL, "entryDate" DATE NOT NULL, "proofKey" TEXT NOT NULL,
  "reversesId" TEXT, "reason" TEXT, "recordedById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BusinessEntry_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "BusinessUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "business_entry_kind" CHECK ("kind" IN ('INCOME', 'EXPENSE', 'LOSS')),
  CONSTRAINT "business_entry_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "BusinessEntry_reference_key" ON "BusinessEntry"("reference");
CREATE UNIQUE INDEX "BusinessEntry_reversesId_key" ON "BusinessEntry"("reversesId");
CREATE INDEX "BusinessEntry_unitId_entryDate_idx" ON "BusinessEntry"("unitId", "entryDate");
CREATE TRIGGER business_entry_append_only BEFORE UPDATE OR DELETE ON "BusinessEntry" FOR EACH ROW EXECUTE FUNCTION forbid_change();
