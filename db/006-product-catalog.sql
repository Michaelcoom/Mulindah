ALTER TABLE product_types ADD COLUMN catalog_key TEXT;
CREATE UNIQUE INDEX product_types_by_catalog_key ON product_types(catalog_key);

ALTER TABLE users ADD COLUMN role_override TEXT CHECK (
  role_override IS NULL OR (role_override = 'photographer' AND role = 'designer')
);

ALTER TABLE jobs ADD COLUMN has_dimensions INTEGER NOT NULL DEFAULT 1 CHECK (has_dimensions IN (0, 1));
ALTER TABLE jobs ADD COLUMN direct_to_print INTEGER NOT NULL DEFAULT 0 CHECK (direct_to_print IN (0, 1));
ALTER TABLE jobs ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN specifications TEXT NOT NULL DEFAULT '{}';
ALTER TABLE job_files ADD COLUMN sash_slot TEXT CHECK (sash_slot IN ('A', 'B', 'C', 'D', 'E', 'F'));
CREATE UNIQUE INDEX job_files_active_sash_slot ON job_files(job_id, sash_slot)
  WHERE sash_slot IS NOT NULL AND replaced_at IS NULL AND pickup_removed_at IS NULL;

INSERT INTO product_types (name, catalog_key, requires_design) VALUES
  ('Foto', 'foto', 0),
  ('Baliho', 'baliho', 1),
  ('X-Banner', 'x-banner', 1),
  ('Roll Banner', 'roll-banner', 1),
  ('DTF', 'dtf', 1),
  ('Albatros', 'albatros', 1),
  ('Custom Tali ID Card', 'tali-id', 1),
  ('Cetak ID Card', 'id-card', 1),
  ('Medali Akrilik', 'medali', 1),
  ('Cetak Menu AP', 'menu-ap', 1),
  ('Kartu Nama', 'kartu-nama', 1),
  ('Papan Nama', 'papan-nama', 1),
  ('Custom Pin', 'pin', 1),
  ('Cutting Stiker Oracal', 'oracal', 1),
  ('One Way', 'one-way', 1),
  ('Backlite', 'backlite', 1),
  ('Umbul-umbul', 'umbul-umbul', 1),
  ('Stiker', 'stiker', 1),
  ('Stiker Cutting A3', 'stiker-a3', 1),
  ('Stempel', 'stempel', 1),
  ('Sablon', 'sablon', 1),
  ('Sablon Bendera', 'bendera', 1),
  ('Selempang', 'selempang', 1),
  ('Bordir', 'bordir', 1),
  ('Kalender Meja', 'kalender-meja', 1),
  ('Kalender Dinding Tebal', 'kalender-dinding-tebal', 1),
  ('Kalender Dinding', 'kalender-dinding', 1),
  ('Nota', 'nota', 1),
  ('Kupon ArtPaper', 'kupon-ap', 1),
  ('Kupon HVS', 'kupon-hvs', 1),
  ('Print HVS Warna', 'hvs-warna', 1),
  ('Mockup', 'mockup', 1),
  ('Custom Mug', 'mug', 1),
  ('Print HVS Putih', 'hvs-putih', 1),
  ('Cetak Artpaper A3+', 'artpaper', 1),
  ('Jilid', 'jilid', 1),
  ('Fotocopy HP', 'fotocopy', 1),
  ('Sablon Tas Spunbond', 'spunbond', 1),
  ('Cetak Sertifikat', 'sertifikat', 1),
  ('Print Kertas BC', 'kertas-bc', 1),
  ('Print Photopaper', 'photopaper', 1)
ON CONFLICT(name) DO UPDATE SET catalog_key = excluded.catalog_key, name = excluded.name;

UPDATE product_options SET active = 0
WHERE name = 'X-banner' AND product_type_id = (SELECT id FROM product_types WHERE catalog_key = 'baliho');
