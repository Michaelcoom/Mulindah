-- Remove the original non-empty phone check without rebuilding the parent table.
ALTER TABLE orders ADD COLUMN optional_phone TEXT NOT NULL DEFAULT '';
UPDATE orders SET optional_phone = phone_number;
ALTER TABLE orders DROP COLUMN phone_number;
ALTER TABLE orders RENAME COLUMN optional_phone TO phone_number;

-- Retire printed numbers and keep notification cursors monotonic after deletions.
CREATE TABLE deleted_orders (
  order_id INTEGER PRIMARY KEY,
  deleted_by INTEGER NOT NULL REFERENCES users(id),
  deleted_at INTEGER NOT NULL,
  last_history_id INTEGER NOT NULL
) STRICT;
CREATE INDEX deleted_orders_by_history ON deleted_orders(last_history_id);
CREATE VIEW next_order_id AS SELECT 1 + MAX(
  COALESCE((SELECT MAX(id) FROM orders), 0),
  COALESCE((SELECT MAX(order_id) FROM deleted_orders), 0)
) AS id;
CREATE VIEW next_history_id AS SELECT 1 + MAX(
  COALESCE((SELECT MAX(id) FROM history), 0),
  COALESCE((SELECT MAX(last_history_id) FROM deleted_orders), 0)
) AS id;

-- File storage is external to the transaction. Keep failed removals retryable.
CREATE TABLE pending_order_files (
  order_id INTEGER NOT NULL REFERENCES deleted_orders(order_id),
  job_id TEXT NOT NULL,
  storage_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  PRIMARY KEY (job_id, storage_name)
) STRICT;
CREATE INDEX pending_order_files_by_order ON pending_order_files(order_id);
