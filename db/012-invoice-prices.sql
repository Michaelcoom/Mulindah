-- A price correction can lower the bill below the money already received.
-- paid_amount is constrained to the invoice total, so retain the difference.
ALTER TABLE invoices ADD COLUMN excess_paid INTEGER NOT NULL DEFAULT 0
  CHECK (excess_paid >= 0 AND (excess_paid = 0 OR payment_status = 'dibayar'));
