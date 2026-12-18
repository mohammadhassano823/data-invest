-- Database-level protection for the ten rules. Applied as part of a migration.

-- Rule: no account can go below zero (the EXTERNAL "other side" account is the only exception).
ALTER TABLE "LedgerAccount"
  ADD CONSTRAINT ledger_balance_non_negative CHECK (type = 'EXTERNAL' OR balance >= 0);

ALTER TABLE "LedgerLine" ADD CONSTRAINT ledger_line_positive CHECK (amount > 0);

-- Rule 3: append-only tables. Mistakes are fixed with a reversing record.
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_line_append_only BEFORE UPDATE OR DELETE ON "LedgerLine" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER journal_append_only BEFORE UPDATE OR DELETE ON "JournalEntry" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER status_history_append_only BEFORE UPDATE OR DELETE ON "StatusHistory" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER profit_receipt_append_only BEFORE UPDATE OR DELETE ON "ProfitReceipt" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER profit_allocation_append_only BEFORE UPDATE OR DELETE ON "ProfitAllocation" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER capital_movement_append_only BEFORE UPDATE OR DELETE ON "BusinessCapitalMovement" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER consent_append_only BEFORE UPDATE OR DELETE ON "Consent" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER balance_check_append_only BEFORE UPDATE OR DELETE ON "BalanceCheck" FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Rule 4: a published plan version is locked. Drafts can still be edited.
CREATE OR REPLACE FUNCTION lock_published_plan_version() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."publishedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'A published plan version cannot be deleted' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."publishedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'A published plan version is locked. Create a new version instead.' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER plan_version_locked BEFORE UPDATE OR DELETE ON "PlanVersion" FOR EACH ROW EXECUTE FUNCTION lock_published_plan_version();

-- Published legal documents are locked too: each publish creates a new version.
CREATE OR REPLACE FUNCTION lock_published_legal() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."publishedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'A published legal document cannot be deleted' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."publishedAt" IS NOT NULL AND (NEW.text IS DISTINCT FROM OLD.text OR NEW.version IS DISTINCT FROM OLD.version OR NEW.title IS DISTINCT FROM OLD.title) THEN
    RAISE EXCEPTION 'A published legal document is locked. Publish a new version instead.' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER legal_locked BEFORE UPDATE OR DELETE ON "LegalDocument" FOR EACH ROW EXECUTE FUNCTION lock_published_legal();

-- Rule 5: each investment keeps the terms the investor accepted. Money terms never change.
CREATE OR REPLACE FUNCTION lock_investment_terms() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Investments cannot be deleted' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW."acceptedTerms" IS DISTINCT FROM OLD."acceptedTerms"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."projectedProfit" IS DISTINCT FROM OLD."projectedProfit"
     OR NEW."planVersionId" IS DISTINCT FROM OLD."planVersionId"
     OR NEW."investorId" IS DISTINCT FROM OLD."investorId"
     OR NEW."acceptedAt" IS DISTINCT FROM OLD."acceptedAt" THEN
    RAISE EXCEPTION 'Accepted investment terms cannot be edited' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER investment_terms_locked BEFORE UPDATE OR DELETE ON "Investment" FOR EACH ROW EXECUTE FUNCTION lock_investment_terms();

-- Return schedule: only status, hold reason, paid date and approver may change.
CREATE OR REPLACE FUNCTION lock_return_terms() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Returns cannot be deleted' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW."profit" IS DISTINCT FROM OLD."profit" OR NEW."principal" IS DISTINCT FROM OLD."principal"
     OR NEW."dueDate" IS DISTINCT FROM OLD."dueDate" OR NEW."investmentId" IS DISTINCT FROM OLD."investmentId" THEN
    RAISE EXCEPTION 'Return amounts and dates cannot be edited' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER return_terms_locked BEFORE UPDATE OR DELETE ON "ReturnSchedule" FOR EACH ROW EXECUTE FUNCTION lock_return_terms();

-- Money safety: both sides of every journal entry must be equal (checked when the transaction commits).
CREATE OR REPLACE FUNCTION check_journal_balanced() RETURNS trigger AS $$
DECLARE d numeric; c numeric;
BEGIN
  SELECT COALESCE(SUM(amount) FILTER (WHERE direction = 'DEBIT'), 0),
         COALESCE(SUM(amount) FILTER (WHERE direction = 'CREDIT'), 0)
    INTO d, c FROM "LedgerLine" WHERE "journalId" = NEW."journalId";
  IF d <> c THEN
    RAISE EXCEPTION 'Journal entry is not balanced: debit % vs credit %', d, c USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER journal_balanced AFTER INSERT ON "LedgerLine"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_journal_balanced();

-- Profit allocated to returns can never exceed the profit actually received (rule 8).
CREATE OR REPLACE FUNCTION check_allocation_within_receipt() RETURNS trigger AS $$
DECLARE used numeric; total numeric;
BEGIN
  SELECT amount INTO total FROM "ProfitReceipt" WHERE id = NEW."receiptId" FOR UPDATE;
  SELECT COALESCE(SUM(amount), 0) INTO used FROM "ProfitAllocation" WHERE "receiptId" = NEW."receiptId";
  IF used + NEW.amount > total THEN
    RAISE EXCEPTION 'Allocation exceeds the profit received' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER allocation_within_receipt BEFORE INSERT ON "ProfitAllocation" FOR EACH ROW EXECUTE FUNCTION check_allocation_within_receipt();
