-- NULL means no default. An explicit zero is a valid price.
ALTER TABLE product_types ADD COLUMN unit_price INTEGER CHECK (unit_price BETWEEN 0 AND 9007199254740991);
ALTER TABLE product_options ADD COLUMN unit_price INTEGER CHECK (unit_price BETWEEN 0 AND 9007199254740991);
ALTER TABLE stock_items ADD COLUMN unit_price INTEGER CHECK (unit_price BETWEEN 0 AND 9007199254740991);

-- Pricing and stock deductions must identify the same SK variant.
CREATE VIEW job_variants AS
  SELECT j.id, j.product_type_id, j.product_option_id, COALESCE(CASE p.catalog_key
    WHEN 'stempel' THEN json_extract(j.specifications, '$.values.kode')
    WHEN 'roll-banner' THEN json_extract(j.specifications, '$.values.ukuran')
    WHEN 'x-banner' THEN json_extract(j.specifications, '$.values.bahan')
  END, '') AS variant
  FROM jobs j JOIN product_types p ON p.id = j.product_type_id;

CREATE VIEW job_unit_prices AS
  SELECT j.id, COALESCE(s.unit_price, o.unit_price, g.unit_price, p.unit_price) AS unit_price
  FROM job_variants j JOIN product_types p ON p.id = j.product_type_id
  LEFT JOIN product_options o ON o.id = j.product_option_id
  LEFT JOIN stock_items s ON s.product_type_id = p.id AND s.active = 1 AND j.variant <> '' AND s.variant = j.variant
  LEFT JOIN stock_items g ON g.product_type_id = p.id AND g.active = 1 AND g.variant = '';
