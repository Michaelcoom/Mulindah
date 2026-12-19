-- Saved SKs refer to a size by service and name. Keep those keys stable when retiring a size.
CREATE TABLE photo_sizes (
  id INTEGER PRIMARY KEY,
  service TEXT NOT NULL CHECK (service IN ('Ukuran R', 'Canvas', 'Pas Foto')),
  name TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 40),
  unit_price INTEGER,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  UNIQUE (service, name),
  CHECK (CASE WHEN service = 'Pas Foto' THEN unit_price IS NULL
         ELSE unit_price IS NOT NULL AND unit_price BETWEEN 0 AND 9007199254740991 END)
) STRICT;

INSERT INTO photo_sizes (service, name, unit_price) VALUES
  ('Ukuran R', '3R', 3500), ('Ukuran R', '4R', 4000), ('Ukuran R', '10R', 17000),
  ('Ukuran R', '10RS', 20000), ('Ukuran R', '12R', 70000), ('Ukuran R', '16R', 125000),
  ('Ukuran R', '16RS', 150000), ('Ukuran R', '20R', 175000), ('Ukuran R', '24R', 250000),
  ('Ukuran R', '24RS', 300000),
  ('Canvas', '16R', 250000), ('Canvas', '20R', 300000), ('Canvas', '24R', 500000),
  ('Pas Foto', '2x2', NULL), ('Pas Foto', '2x3', NULL), ('Pas Foto', '3x4', NULL),
  ('Pas Foto', '5x5', NULL), ('Pas Foto', '4x6', NULL), ('Pas Foto', '6x9 (2R)', NULL);
