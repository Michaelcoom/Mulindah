-- Hutang authorizes production without a deposit or a cash transaction.
ALTER TABLE invoices ADD COLUMN hutang INTEGER NOT NULL DEFAULT 0 CHECK (
  hutang IN (0, 1) AND (hutang = 0 OR (
    bon_spesial = 0 AND payment_status = 'belum_bayar' AND payment_method IS NULL AND paid_amount = 0
  ))
);
DROP VIEW invoice_status;
CREATE VIEW invoice_status AS
  SELECT i.*,
    CASE WHEN i.hutang THEN 'hutang' WHEN i.bon_spesial THEN 'bon_spesial' ELSE i.payment_status END AS effective_status,
    CASE WHEN i.hutang THEN 'hutang' ELSE i.payment_method END AS effective_method
  FROM invoices i WHERE i.voided_at IS NULL;
