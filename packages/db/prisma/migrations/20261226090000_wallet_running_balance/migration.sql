-- Running wallet balances, kept in step with LedgerEntry by a trigger.
ALTER TABLE "Wallet" ADD COLUMN "availableMicros" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Wallet" ADD COLUMN "heldMicros" BIGINT NOT NULL DEFAULT 0;

UPDATE "Wallet" w SET
  "availableMicros" = COALESCE((SELECT SUM(e."amountMicros") FROM "LedgerEntry" e WHERE e."walletId" = w.id AND e."ledgerAccount" = 'customer_available'), 0),
  "heldMicros"      = COALESCE((SELECT SUM(e."amountMicros") FROM "LedgerEntry" e WHERE e."walletId" = w.id AND e."ledgerAccount" = 'customer_held'), 0);

CREATE OR REPLACE FUNCTION photoasms_wallet_balance() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."walletId" IS NOT NULL THEN
      IF NEW."ledgerAccount" = 'customer_available' THEN
        UPDATE "Wallet" SET "availableMicros" = "availableMicros" + NEW."amountMicros" WHERE id = NEW."walletId";
      ELSIF NEW."ledgerAccount" = 'customer_held' THEN
        UPDATE "Wallet" SET "heldMicros" = "heldMicros" + NEW."amountMicros" WHERE id = NEW."walletId";
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD."walletId" IS NOT NULL THEN
      IF OLD."ledgerAccount" = 'customer_available' THEN
        UPDATE "Wallet" SET "availableMicros" = "availableMicros" - OLD."amountMicros" WHERE id = OLD."walletId";
      ELSIF OLD."ledgerAccount" = 'customer_held' THEN
        UPDATE "Wallet" SET "heldMicros" = "heldMicros" - OLD."amountMicros" WHERE id = OLD."walletId";
      END IF;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entry_wallet_balance
AFTER INSERT OR DELETE ON "LedgerEntry"
FOR EACH ROW EXECUTE FUNCTION photoasms_wallet_balance();

-- Ledger entries are append-only: corrections are new transactions, never edits.
CREATE OR REPLACE FUNCTION photoasms_ledger_no_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'LedgerEntry rows are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entry_no_update
BEFORE UPDATE ON "LedgerEntry"
FOR EACH ROW EXECUTE FUNCTION photoasms_ledger_no_update();
