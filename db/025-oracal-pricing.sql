-- Cutting Stiker Oracal is priced per cm² of one piece. Codes are <minimum area>-<minimum quantity>.
WITH rates(code, label, price) AS (VALUES
  ('0-1', 'Di bawah 200 cm², 1–5 unit, per cm²', 300),
  ('0-6', 'Di bawah 200 cm², 6 unit ke atas, per cm²', 250),
  ('200-1', '200 sampai di bawah 500 cm², 1–5 unit, per cm²', 250),
  ('200-6', '200 sampai di bawah 500 cm², 6 unit ke atas, per cm²', 150),
  ('500-1', '500 sampai di bawah 2.000 cm², 1–5 unit, per cm²', 100),
  ('500-6', '500 sampai di bawah 2.000 cm², 6 unit ke atas, per cm²', 75),
  ('2000-1', '2.000 sampai di bawah 5.000 cm², 1–5 unit, per cm²', 75),
  ('2000-6', '2.000 sampai di bawah 5.000 cm², 6 unit ke atas, per cm²', 50),
  ('5000-1', '5.000 cm² ke atas, semua jumlah, per cm²', 50)
)
INSERT INTO print_rates (product_type_id, code, label, unit_price)
SELECT p.id, r.code, r.label, r.price FROM rates r JOIN product_types p ON p.catalog_key = 'oracal';
