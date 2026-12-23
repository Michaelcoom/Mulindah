CREATE TABLE product_categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 80)
) STRICT;

INSERT INTO product_categories (id, name) VALUES
  (1, 'Lainnya'), (2, 'Baliho, Banner & Media Besar'), (3, 'Stiker & Label'),
  (4, 'Cetak Kertas & Dokumen'), (5, 'Identitas & Aksesori'), (6, 'Sablon, Bordir & Selempang'),
  (7, 'Kalender & Promosi'), (8, 'Foto'), (9, 'Media Digital');

ALTER TABLE product_types ADD COLUMN category_id INTEGER REFERENCES product_categories(id);
ALTER TABLE product_types ADD COLUMN use_dimensions INTEGER NOT NULL DEFAULT 1 CHECK (use_dimensions IN (0, 1));
ALTER TABLE product_types ADD COLUMN choice_additions TEXT NOT NULL DEFAULT '{}' CHECK (json_type(choice_additions) = 'object');
UPDATE product_types SET category_id = CASE
  WHEN catalog_key IN ('baliho','x-banner','roll-banner','albatros','one-way','backlite','umbul-umbul') THEN 2
  WHEN catalog_key IN ('oracal','stiker','stiker-a3') THEN 3
  WHEN catalog_key IN ('menu-ap','nota','hvs-warna','hvs-putih','artpaper','jilid','fotocopy','sertifikat','kertas-bc','photopaper') THEN 4
  WHEN catalog_key IN ('tali-id','id-card','medali','kartu-nama','papan-nama','pin','stempel') THEN 5
  WHEN catalog_key IN ('dtf','sablon','bendera','selempang','bordir','spunbond') THEN 6
  WHEN catalog_key IN ('kalender-meja','kalender-dinding-tebal','kalender-dinding','kupon-ap','kupon-hvs','mockup','mug') THEN 7
  WHEN catalog_key = 'foto' THEN 8
  WHEN catalog_key = 'burn-cd' THEN 9
  ELSE 1 END;

CREATE TABLE product_fields (
  id INTEGER PRIMARY KEY,
  product_type_id INTEGER NOT NULL REFERENCES product_types(id),
  label TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(label)) BETWEEN 1 AND 80),
  -- A checkbox has no list of choices.
  choices TEXT CHECK (json_type(choices) = 'array' AND json_array_length(choices) > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  UNIQUE (product_type_id, label)
) STRICT;

CREATE TABLE product_rates (
  id INTEGER PRIMARY KEY,
  product_type_id INTEGER NOT NULL REFERENCES product_types(id),
  conditions TEXT NOT NULL CHECK (json_type(conditions) = 'object'),
  min_quantity INTEGER NOT NULL DEFAULT 1 CHECK (min_quantity > 0),
  extra INTEGER NOT NULL DEFAULT 0 CHECK (extra IN (0, 1)),
  unit_price INTEGER CHECK (unit_price BETWEEN 0 AND 9007199254740991),
  UNIQUE (product_type_id, conditions, min_quantity, extra)
) STRICT;

DROP VIEW job_unit_prices;
-- Match only the specified fields. Unrelated details (e.g. design status)
-- do not affect the price. Each quantity tier applies per SK line.
CREATE VIEW matching_rates AS
  SELECT j.id AS job_id, r.*, (SELECT count(*) FROM json_each(r.conditions)) AS specificity
  FROM jobs j JOIN product_rates r ON r.product_type_id = j.product_type_id
    AND r.min_quantity <= j.quantity AND r.unit_price IS NOT NULL
  WHERE NOT EXISTS (SELECT 1 FROM json_each(r.conditions) c
    WHERE json_extract(j.specifications, '$.values.' || c.key) IS NOT c.value);

CREATE VIEW job_unit_prices AS
  SELECT j.id, COALESCE(s.unit_price, o.unit_price,
    (SELECT r.unit_price FROM matching_rates r WHERE r.job_id = j.id AND r.extra = 0
      ORDER BY r.specificity DESC, r.min_quantity DESC, r.id DESC LIMIT 1),
    g.unit_price, p.unit_price)
    + COALESCE((SELECT SUM(r.unit_price) FROM matching_rates r WHERE r.job_id = j.id AND r.extra = 1
        AND r.min_quantity = (SELECT MAX(t.min_quantity) FROM matching_rates t
          WHERE t.job_id = j.id AND t.extra = 1 AND t.conditions = r.conditions)), 0) AS unit_price
  FROM job_variants j JOIN product_types p ON p.id = j.product_type_id
  LEFT JOIN product_options o ON o.id = j.product_option_id
  LEFT JOIN stock_items s ON s.product_type_id = p.id AND s.active = 1 AND j.variant <> '' AND s.variant = j.variant
  LEFT JOIN stock_items g ON g.product_type_id = p.id AND g.active = 1 AND g.variant = '';
