-- Harga Mulindah 2.xlsx, Sheet2. Keep the original product ID for existing SKs.
UPDATE product_types SET name = 'Papan Nama Bordir'
WHERE catalog_key = 'bordir-papan-nama' AND name = 'Bordir Papan Nama'
  AND NOT EXISTS (SELECT 1 FROM product_types WHERE name = 'Papan Nama Bordir');
UPDATE product_types SET unit_price = 15000
WHERE catalog_key = 'bordir-papan-nama' AND unit_price IS NULL;

WITH prices(product, conditions, price) AS (VALUES
  ('x-banner', '{"bahan":"Albatros","konter":false}', 200000),
  ('x-banner', '{"bahan":"Baliho","konter":false}', 125000),
  ('x-banner', '{"bahan":"Albatros","konter":true}', 175000),
  ('x-banner', '{"bahan":"Baliho","konter":true}', 110000),
  ('roll-banner', '{"konter":false,"ukuran":"60 × 160"}', 375000),
  ('roll-banner', '{"konter":false,"ukuran":"80 × 200"}', 700000),
  ('roll-banner', '{"konter":true,"ukuran":"60 × 160"}', 335000),
  ('roll-banner', '{"konter":true,"ukuran":"80 × 200"}', 700000)
)
INSERT INTO product_rates (product_type_id, conditions, unit_price)
SELECT p.id, r.conditions, r.price FROM prices r JOIN product_types p ON p.catalog_key = r.product
ON CONFLICT(product_type_id, conditions, min_quantity, extra) DO NOTHING;

-- Formula inputs are rates per metre, square metre or stitch, never final unit prices.
CREATE TABLE print_rates (
  product_type_id INTEGER NOT NULL REFERENCES product_types(id),
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  unit_price INTEGER CHECK (unit_price BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY (product_type_id, code)
) STRICT;

WITH rates(product, code, label, price) AS (VALUES
  ('baliho', 'Umum', 'Umum per m²', 40000),
  ('baliho', 'Konter', 'Konter per m²', 35000),
  ('dtf', 'minimum', 'Minimum 50 cm', 65000),
  ('dtf', 'meter', 'Per meter', 125000),
  ('albatros', 'Umum-L60', 'Umum L60 per meter', 125000),
  ('albatros', 'Umum-L120', 'Umum L120 per meter', 250000),
  ('albatros', 'Konter-L60', 'Konter L60 per meter', 100000),
  ('albatros', 'Konter-L120', 'Konter L120 per meter', 200000),
  ('one-way', 'Umum-Indoor-L100', 'Umum Indoor L100 per meter', 175000),
  ('one-way', 'Umum-Outdoor-L100', 'Umum Outdoor L100 per meter', 140000),
  ('one-way', 'Umum-Indoor-L150', 'Umum Indoor L150 per meter', 250000),
  ('one-way', 'Umum-Outdoor-L150', 'Umum Outdoor L150 per meter', 200000),
  ('one-way', 'Konter-Indoor-L100', 'Konter Indoor L100 per meter', NULL),
  ('one-way', 'Konter-Outdoor-L100', 'Konter Outdoor L100 per meter', NULL),
  ('one-way', 'Konter-Indoor-L150', 'Konter Indoor L150 per meter', NULL),
  ('one-way', 'Konter-Outdoor-L150', 'Konter Outdoor L150 per meter', NULL),
  ('bordir', '1', '1–9 unit, per tusuk', 5),
  ('bordir', '10', '10–49 unit, per tusuk', 4),
  ('bordir', '50', '50 unit ke atas, per tusuk', 3),
  ('backlite', 'L100', 'L100 per meter', 150000),
  ('backlite', 'L200', 'L200 per meter', 275000),
  ('umbul-umbul', 'L150', 'L150 per meter', 100000)
)
INSERT INTO print_rates (product_type_id, code, label, unit_price)
SELECT p.id, r.code, r.label, r.price FROM rates r JOIN product_types p ON p.catalog_key = r.product;

-- Keep fixed overrides separate so that extras can also apply to a calculated price.
DROP VIEW job_unit_prices;
CREATE VIEW job_price_parts AS
  SELECT j.id, COALESCE(s.unit_price, o.unit_price,
    (SELECT r.unit_price FROM matching_rates r WHERE r.job_id = j.id AND r.extra = 0
      ORDER BY r.specificity DESC, r.min_quantity DESC, r.id DESC LIMIT 1),
    g.unit_price, p.unit_price) AS base_price,
    COALESCE((SELECT SUM(r.unit_price) FROM matching_rates r WHERE r.job_id = j.id AND r.extra = 1
        AND r.min_quantity = (SELECT MAX(t.min_quantity) FROM matching_rates t
          WHERE t.job_id = j.id AND t.extra = 1 AND t.conditions = r.conditions)), 0) AS extra
  FROM job_variants j JOIN product_types p ON p.id = j.product_type_id
  LEFT JOIN product_options o ON o.id = j.product_option_id
  LEFT JOIN stock_items s ON s.product_type_id = p.id AND s.active = 1 AND j.variant <> '' AND s.variant = j.variant
  LEFT JOIN stock_items g ON g.product_type_id = p.id AND g.active = 1 AND g.variant = '';

CREATE VIEW job_unit_prices AS
  SELECT id, base_price + extra AS unit_price FROM job_price_parts;
