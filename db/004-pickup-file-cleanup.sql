ALTER TABLE job_files ADD COLUMN pickup_removed_at INTEGER;
ALTER TABLE job_files ADD COLUMN deleted_at INTEGER;
CREATE INDEX job_files_pending_pickup_deletion ON job_files(job_id)
  WHERE pickup_removed_at IS NOT NULL AND deleted_at IS NULL;
