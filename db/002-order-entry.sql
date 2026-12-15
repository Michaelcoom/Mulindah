ALTER TABLE orders ADD COLUMN request_key TEXT;
CREATE UNIQUE INDEX orders_by_request ON orders(created_by, request_key);
