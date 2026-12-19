ALTER TABLE "SupportTicket" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'SUPPORT', ADD COLUMN "dueBy" TIMESTAMP(3);
CREATE TABLE "MonthlyReport" (
  "id" TEXT NOT NULL, "month" TEXT NOT NULL, "title" TEXT NOT NULL, "summary" TEXT NOT NULL, "figures" JSONB,
  "publishedAt" TIMESTAMP(3), "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MonthlyReport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MonthlyReport_month_key" ON "MonthlyReport"("month");
CREATE TABLE "ReconciliationRun" (
  "id" TEXT NOT NULL, "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "ok" BOOLEAN NOT NULL, "details" JSONB NOT NULL,
  CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ReconciliationRun_ranAt_idx" ON "ReconciliationRun"("ranAt");
CREATE TRIGGER reconciliation_no_change BEFORE UPDATE OR DELETE ON "ReconciliationRun" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE OR REPLACE FUNCTION lock_published_report() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'published reports are append-only' ; END IF;
  IF OLD."publishedAt" IS NOT NULL THEN RAISE EXCEPTION 'A published report cannot be changed'; END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER monthly_report_lock BEFORE UPDATE OR DELETE ON "MonthlyReport" FOR EACH ROW EXECUTE FUNCTION lock_published_report();
