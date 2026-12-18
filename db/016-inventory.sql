CREATE TABLE stock_items (
  id INTEGER PRIMARY KEY,
  product_type_id INTEGER NOT NULL REFERENCES product_types(id),
  variant TEXT NOT NULL DEFAULT '',
  per_unit INTEGER NOT NULL CHECK (per_unit BETWEEN 1 AND 999999),
  minimum INTEGER NOT NULL CHECK (minimum BETWEEN 0 AND 999999999),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE (product_type_id, variant)
) STRICT;

-- The latest movement supplies the balance. Keep the original SK reference
-- even when an order is deleted or its sheets are regrouped.
CREATE TABLE stock_movements (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES stock_items(id),
  actor_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('awal', 'masuk', 'keluar', 'koreksi', 'opname')),
  delta INTEGER NOT NULL,
  balance INTEGER NOT NULL,
  sheet_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  CHECK (kind <> 'masuk' OR delta > 0),
  CHECK (kind <> 'keluar' OR delta < 0),
  CHECK (kind <> 'awal' OR delta = balance)
) STRICT;
CREATE INDEX stock_movements_by_item ON stock_movements(item_id, id DESC);

-- Remember the actual deduction per SK line, including the rate in effect at
-- completion. Admin corrections can then reverse it without rewriting history.
CREATE TABLE stock_allocations (
  job_id TEXT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES stock_items(id),
  variant TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  per_unit INTEGER NOT NULL CHECK (per_unit > 0)
) STRICT;

CREATE VIEW stock_levels AS
  SELECT i.id, i.product_type_id AS productId, p.name AS category, i.variant,
    p.name || CASE WHEN i.variant = '' THEN '' ELSE ' · ' || i.variant END AS name,
    i.per_unit AS perUnit, 'pcs' AS unit, i.minimum, i.active, i.revision,
    COALESCE((SELECT m.balance FROM stock_movements m
    WHERE m.item_id = i.id ORDER BY m.id DESC LIMIT 1), 0) AS balance
  FROM stock_items i JOIN product_types p ON p.id = i.product_type_id;
