CREATE TABLE payment_transactions (
  id INTEGER PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  actor_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  method TEXT CHECK (method IN ('tunai', 'transfer', 'qris')),
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'adjustment')),
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX payment_transactions_by_date ON payment_transactions(created_at, id);
CREATE INDEX invoices_by_date ON invoices(created_at, order_id);

CREATE TABLE payment_history_start (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at INTEGER NOT NULL
) STRICT;
INSERT INTO payment_history_start VALUES (1, unixepoch() * 1000);
