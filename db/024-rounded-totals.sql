-- New and repriced notas round every line and the total to Rp1,000.
-- Existing notas keep the exact amounts already given to customers.
ALTER TABLE invoices ADD COLUMN rounded INTEGER NOT NULL DEFAULT 0 CHECK (rounded IN (0, 1));
