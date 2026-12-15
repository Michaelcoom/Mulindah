ALTER TABLE job_files ADD COLUMN upload_key TEXT;
CREATE UNIQUE INDEX job_files_by_upload ON job_files(job_id, upload_key);
ALTER TABLE history ADD COLUMN print_opened_at INTEGER;
