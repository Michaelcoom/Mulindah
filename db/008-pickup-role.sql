-- Expand the override without rebuilding users or changing existing account IDs.
ALTER TABLE users RENAME COLUMN role_override TO previous_role_override;
ALTER TABLE users ADD COLUMN role_override TEXT CHECK (
  role_override IS NULL OR
  (role_override = 'photographer' AND role = 'designer') OR
  (role_override = 'pickup' AND role = 'cetak')
);
UPDATE users SET role_override = previous_role_override WHERE previous_role_override IS NOT NULL;
ALTER TABLE users DROP COLUMN previous_role_override;
