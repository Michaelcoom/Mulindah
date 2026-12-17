INSERT INTO product_types (name, catalog_key, requires_design)
VALUES ('Burn CD', 'burn-cd', 1)
ON CONFLICT(name) DO UPDATE SET name = excluded.name, catalog_key = excluded.catalog_key, active = 1
WHERE product_types.catalog_key IS NULL;
