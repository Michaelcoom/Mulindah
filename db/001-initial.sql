CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'designer', 'kasir', 'cetak')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_by_user ON sessions(user_id);
CREATE INDEX sessions_by_expiry ON sessions(expires_at);

CREATE TABLE product_types (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  requires_design INTEGER NOT NULL DEFAULT 1 CHECK (requires_design IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE product_options (
  id INTEGER PRIMARY KEY,
  product_type_id INTEGER NOT NULL REFERENCES product_types(id),
  name TEXT NOT NULL COLLATE NOCASE,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  UNIQUE (product_type_id, name),
  UNIQUE (id, product_type_id)
) STRICT;

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_name TEXT NOT NULL CHECK (length(trim(customer_name)) > 0),
  phone_number TEXT NOT NULL CHECK (length(trim(phone_number)) > 0),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_type_id INTEGER NOT NULL REFERENCES product_types(id),
  product_option_id INTEGER,
  width REAL NOT NULL CHECK (width > 0),
  height REAL NOT NULL CHECK (height > 0),
  dimension_unit TEXT NOT NULL DEFAULT 'cm' CHECK (length(trim(dimension_unit)) > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  production_status TEXT NOT NULL CHECK (production_status IN ('desain', 'cetak', 'selesai', 'diambil')),
  designer_username TEXT NOT NULL CHECK (length(trim(designer_username)) > 0),
  printed_by TEXT CHECK (length(trim(printed_by)) > 0),
  printed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((printed_by IS NULL) = (printed_at IS NULL)),
  FOREIGN KEY (product_option_id, product_type_id) REFERENCES product_options(id, product_type_id),
  UNIQUE (id, order_id)
) STRICT;
CREATE INDEX jobs_by_order ON jobs(order_id);
CREATE INDEX jobs_by_status ON jobs(production_status, updated_at);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  payment_method TEXT CHECK (payment_method IN ('tunai', 'transfer', 'qris')),
  payment_status TEXT NOT NULL DEFAULT 'belum_bayar' CHECK (payment_status IN ('belum_bayar', 'dp', 'dibayar')),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0 AND paid_amount <= total_amount),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (
    (payment_status = 'belum_bayar' AND paid_amount = 0) OR
    (payment_status = 'dp' AND paid_amount > 0 AND paid_amount < total_amount AND payment_method IS NOT NULL) OR
    (payment_status = 'dibayar' AND paid_amount = total_amount AND (total_amount = 0 OR payment_method IS NOT NULL))
  )
) STRICT;
CREATE INDEX invoices_by_payment ON invoices(payment_status);

CREATE TABLE invoice_items (
  job_id TEXT PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES invoices(order_id),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  FOREIGN KEY (job_id, order_id) REFERENCES jobs(id, order_id)
) STRICT;
CREATE INDEX invoice_items_by_order ON invoice_items(order_id);

CREATE TABLE job_files (
  id INTEGER PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  original_name TEXT NOT NULL,
  storage_name TEXT NOT NULL,
  media_type TEXT,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  replaced_at INTEGER,
  UNIQUE (job_id, storage_name)
) STRICT;
CREATE INDEX job_files_by_job ON job_files(job_id, replaced_at);

CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER NOT NULL REFERENCES users(id),
  order_id INTEGER NOT NULL REFERENCES orders(id),
  job_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('payment_status', 'production_status', 'print_sk', 'print_nota', 'admin_edit')),
  from_value TEXT,
  to_value TEXT,
  entered_name TEXT CHECK (length(trim(entered_name)) > 0),
  reason TEXT CHECK (length(trim(reason)) > 0),
  created_at INTEGER NOT NULL,
  FOREIGN KEY (job_id, order_id) REFERENCES jobs(id, order_id),
  CHECK (event_type NOT IN ('production_status', 'print_sk') OR job_id IS NOT NULL),
  CHECK (event_type NOT IN ('payment_status', 'production_status') OR to_value IS NOT NULL)
) STRICT;
CREATE INDEX history_by_order ON history(order_id, created_at);
CREATE INDEX history_by_event ON history(event_type, created_at);

INSERT INTO product_types (name, requires_design) VALUES
  ('Foto', 0), ('Stiker', 1), ('Albatros', 1), ('One way', 1), ('Umbul-umbul', 1), ('Baliho', 1);

INSERT INTO product_options (product_type_id, name)
SELECT id, 'X-banner' FROM product_types WHERE name = 'Baliho';
