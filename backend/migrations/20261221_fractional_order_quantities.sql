-- Apply once to the PostgreSQL database before deploying the updated backend.
-- Existing whole quantities remain unchanged.
BEGIN;
ALTER TABLE pickup_items ALTER COLUMN quantity TYPE numeric(12,3) USING quantity::numeric;
ALTER TABLE transactions ALTER COLUMN quantity TYPE numeric(12,3) USING quantity::numeric;
COMMIT;
