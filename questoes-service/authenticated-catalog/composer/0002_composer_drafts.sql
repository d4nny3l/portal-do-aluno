-- Local-only additive migration on the SAME isolated QAC D1 binding.
-- qcp:statement
CREATE TABLE qcp_commits (
 owner_id TEXT NOT NULL REFERENCES qac_principals(id),
 institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
 id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 500),
 request_id TEXT NOT NULL, fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
 slots TEXT NOT NULL CHECK(json_valid(slots) AND json_type(slots)='array' AND json_array_length(slots)<=24 AND length(slots)<=24000),
 PRIMARY KEY(owner_id,institution_id,class_id,period_id,id,version),
 UNIQUE(owner_id,institution_id,class_id,period_id,request_id),
 FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qcp:statement
CREATE TRIGGER qcp_no_update BEFORE UPDATE ON qcp_commits BEGIN SELECT RAISE(ABORT,'immutable draft revision'); END;
-- qcp:statement
CREATE TRIGGER qcp_no_delete BEFORE DELETE ON qcp_commits BEGIN SELECT RAISE(ABORT,'immutable draft revision'); END;
-- qcp:statement
CREATE TRIGGER qcp_no_replace BEFORE INSERT ON qcp_commits WHEN EXISTS (
 SELECT 1 FROM qcp_commits c WHERE c.owner_id=NEW.owner_id AND c.institution_id=NEW.institution_id AND
 c.class_id=NEW.class_id AND c.period_id=NEW.period_id AND ((c.id=NEW.id AND c.version=NEW.version) OR c.request_id=NEW.request_id)
) BEGIN SELECT RAISE(ABORT,'immutable draft receipt'); END;
