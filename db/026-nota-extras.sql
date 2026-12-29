-- Nota: perforasi and penomoran each add Rp5.000 per buku, so both together add Rp10.000.
INSERT INTO product_rates (product_type_id, conditions, min_quantity, extra, unit_price)
SELECT p.id, r.conditions, 1, 1, 5000
FROM (SELECT '{"perforasi":true}' AS conditions UNION ALL SELECT '{"nomor":true}') r
JOIN product_types p ON p.catalog_key = 'nota'
WHERE true
ON CONFLICT(product_type_id, conditions, min_quantity, extra) DO UPDATE SET unit_price = excluded.unit_price;
