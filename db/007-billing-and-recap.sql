-- Keep the original payment fields tied to money received, even on a special account.
ALTER TABLE invoices ADD COLUMN bon_spesial INTEGER NOT NULL DEFAULT 0
  CHECK (bon_spesial IN (0, 1) AND (bon_spesial = 0 OR payment_status <> 'dibayar'));
ALTER TABLE invoices ADD COLUMN recap_hidden_by INTEGER REFERENCES users(id);
ALTER TABLE payment_transactions ADD COLUMN recap_hidden_by INTEGER REFERENCES users(id);

CREATE VIEW invoice_status AS
  SELECT i.*, CASE WHEN i.bon_spesial = 1 THEN 'bon_spesial' ELSE i.payment_status END AS effective_status
  FROM invoices i;

CREATE INDEX orders_by_date ON orders(created_at, id);
CREATE INDEX jobs_by_queue ON jobs(production_status, created_at, id);
CREATE INDEX history_by_arrival ON history(event_type, id);
CREATE INDEX history_by_date ON history(created_at, id);
