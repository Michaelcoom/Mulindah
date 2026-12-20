-- Keep existing ready and collected sheets intact. New Foto jobs wait for a Pick-Up scan.
DROP VIEW work_sheets;
DROP INDEX jobs_by_status;
DROP INDEX jobs_by_queue;
ALTER TABLE jobs ADD COLUMN next_status TEXT NOT NULL DEFAULT 'desain'
  CHECK (next_status IN ('desain', 'kasir', 'foto', 'cetak', 'selesai_cetak', 'selesai', 'diambil'));
UPDATE jobs SET next_status = production_status;
ALTER TABLE jobs DROP COLUMN production_status;
ALTER TABLE jobs RENAME COLUMN next_status TO production_status;
CREATE INDEX jobs_by_status ON jobs(production_status, updated_at);
CREATE INDEX jobs_by_queue ON jobs(production_status, created_at, id);

CREATE VIEW work_sheets AS
  SELECT j.id, j.order_id, j.product_type_id, j.product_option_id, j.created_at,
    j.printed_by, j.printed_at, j.revision_number,
    (SELECT json_group_array(m.id) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS member_ids,
    (SELECT SUM(m.quantity) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS quantity,
    (SELECT MAX(m.updated_at) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS updated_at,
    (SELECT MIN(m.direct_to_print) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS direct_to_print,
    CASE WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'desain') THEN 'desain'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'kasir') THEN 'kasir'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'foto') THEN 'foto'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'cetak') THEN 'cetak'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'selesai_cetak') THEN 'selesai_cetak'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'selesai') THEN 'selesai'
         ELSE 'diambil' END AS production_status
  FROM jobs j WHERE j.sheet_id IS NULL OR j.sheet_id = j.id;
