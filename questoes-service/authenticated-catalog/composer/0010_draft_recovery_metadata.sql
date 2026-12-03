-- Atomically apply after 0009. Null means no recorded time (do not infer from revision numbers).
-- qcp:statement
ALTER TABLE qcp_commits ADD COLUMN saved_at INTEGER CHECK(saved_at IS NULL OR saved_at BETWEEN 1 AND 8640000000000000);
-- qcp:statement
CREATE INDEX qcp_recovery_roots ON qcp_commits(owner_id,institution_id,class_id,period_id,id) WHERE version=1;
