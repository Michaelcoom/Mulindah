-- Keep each issued nota and its payments, with one active nota per order.
DROP VIEW invoice_status;
ALTER TABLE invoices RENAME TO previous_invoices;
ALTER TABLE invoice_items RENAME TO previous_items;
ALTER TABLE payment_transactions RENAME TO previous_transactions;

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  payment_method TEXT CHECK (payment_method IN ('tunai', 'transfer', 'qris', 'debit', 'bri', 'bni', 'bca')),
  payment_status TEXT NOT NULL DEFAULT 'belum_bayar' CHECK (payment_status IN ('belum_bayar', 'dp', 'dibayar')),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0 AND paid_amount <= total_amount),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  bon_spesial INTEGER NOT NULL DEFAULT 0 CHECK (bon_spesial IN (0, 1) AND (bon_spesial = 0 OR payment_status <> 'dibayar')),
  recap_hidden_by INTEGER REFERENCES users(id),
  voided_at INTEGER,
  voided_by INTEGER REFERENCES users(id),
  previous_order TEXT,
  returned_at INTEGER,
  returned_by INTEGER REFERENCES users(id),
  UNIQUE (id, order_id),
  CHECK (
    (payment_status = 'belum_bayar' AND paid_amount = 0) OR
    (payment_status = 'dp' AND paid_amount > 0 AND paid_amount < total_amount AND payment_method IS NOT NULL) OR
    (payment_status = 'dibayar' AND paid_amount = total_amount AND (total_amount = 0 OR payment_method IS NOT NULL))
  )
) STRICT;
INSERT INTO invoices (id, order_id, payment_method, payment_status, total_amount, paid_amount, created_by,
  created_at, updated_at, bon_spesial, recap_hidden_by)
  SELECT id, order_id, payment_method, payment_status, total_amount, paid_amount, created_by,
    created_at, updated_at, bon_spesial, recap_hidden_by FROM previous_invoices;

CREATE TABLE invoice_items (
  invoice_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  order_id INTEGER NOT NULL,
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (invoice_id, job_id),
  FOREIGN KEY (invoice_id, order_id) REFERENCES invoices(id, order_id),
  FOREIGN KEY (job_id, order_id) REFERENCES jobs(id, order_id)
) STRICT;
INSERT INTO invoice_items SELECT i.id, item.job_id, item.order_id, item.unit_price
  FROM previous_items item JOIN invoices i ON i.order_id = item.order_id;

CREATE TABLE payment_transactions (
  id INTEGER PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  actor_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  method TEXT CHECK (method IN ('tunai', 'transfer', 'qris', 'debit', 'bri', 'bni', 'bca')),
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'adjustment', 'refund')),
  created_at INTEGER NOT NULL,
  recap_hidden_by INTEGER REFERENCES users(id)
) STRICT;
INSERT INTO payment_transactions SELECT id, invoice_id, actor_id, amount, method, kind, created_at, recap_hidden_by
  FROM previous_transactions;
DROP TABLE previous_transactions;
DROP TABLE previous_items;
DROP TABLE previous_invoices;
CREATE UNIQUE INDEX invoices_active_order ON invoices(order_id) WHERE voided_at IS NULL;
CREATE INDEX invoices_by_order ON invoices(order_id, created_at);
CREATE INDEX invoices_by_payment ON invoices(payment_status);
CREATE INDEX invoices_by_date ON invoices(created_at, order_id);
CREATE INDEX invoice_items_by_order ON invoice_items(order_id);
CREATE INDEX payment_transactions_by_date ON payment_transactions(created_at, id);
CREATE VIEW invoice_status AS
  SELECT i.*, CASE WHEN i.bon_spesial = 1 THEN 'bon_spesial' ELSE i.payment_status END AS effective_status
  FROM invoices i WHERE i.voided_at IS NULL;

ALTER TABLE jobs ADD COLUMN revision_number INTEGER NOT NULL DEFAULT 0;
ALTER TABLE history ADD COLUMN job_revision INTEGER NOT NULL DEFAULT 0;
CREATE INDEX history_by_print_job ON history(job_id, job_revision, print_opened_at) WHERE event_type = 'print_sk';
