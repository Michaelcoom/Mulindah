-- A job remains an independently priced item with its own files. A printed
-- SK is identified by its first item's ID. Existing printed codes stay separate.
ALTER TABLE jobs ADD COLUMN sheet_id TEXT;
ALTER TABLE history ADD COLUMN print_batch TEXT;
CREATE INDEX history_by_print_batch ON history(print_batch) WHERE print_batch IS NOT NULL;
CREATE INDEX jobs_by_sheet ON jobs(COALESCE(sheet_id, id));
CREATE VIEW work_sheets AS
  SELECT j.id, j.order_id, j.product_type_id, j.product_option_id, j.created_at,
    j.printed_by, j.printed_at, j.revision_number,
    (SELECT json_group_array(m.id) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS member_ids,
    (SELECT SUM(m.quantity) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS quantity,
    (SELECT MAX(m.updated_at) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS updated_at,
    (SELECT MIN(m.direct_to_print) FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id) AS direct_to_print,
    CASE WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'desain') THEN 'desain'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'cetak') THEN 'cetak'
         WHEN EXISTS (SELECT 1 FROM jobs m WHERE COALESCE(m.sheet_id, m.id) = j.id AND m.production_status = 'selesai') THEN 'selesai'
         ELSE 'diambil' END AS production_status
  FROM jobs j WHERE j.sheet_id IS NULL OR j.sheet_id = j.id;
