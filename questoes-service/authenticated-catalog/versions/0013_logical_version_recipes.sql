-- Private logical recipes, local only; apply as one D1 batch with the triggers.
-- qvp:statement
CREATE TABLE qvp_recipes (
 owner_id TEXT NOT NULL, institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
 id TEXT NOT NULL, draft_id TEXT NOT NULL, draft_version INTEGER NOT NULL CHECK(draft_version BETWEEN 1 AND 500),
 request_id TEXT NOT NULL, fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 algorithm TEXT NOT NULL CHECK(algorithm='salta-q3-v1'),
 config TEXT NOT NULL CHECK(length(config)<=32000 AND json_valid(config) AND json_type(config)='object'),
 sealed TEXT NOT NULL CHECK(length(sealed)<=24000 AND json_valid(sealed) AND json_type(sealed)='array' AND json_array_length(sealed) BETWEEN 1 AND 24),
 canonical_hash TEXT NOT NULL CHECK(length(canonical_hash)=64), order_hash TEXT NOT NULL CHECK(length(order_hash)=64),
 ordering TEXT NOT NULL CHECK(length(ordering)<=47000 AND json_valid(ordering) AND json_type(ordering)='object'),
 saved_at INTEGER NOT NULL CHECK(saved_at>0),
 PRIMARY KEY(owner_id,institution_id,class_id,period_id,id),
 UNIQUE(owner_id,institution_id,class_id,period_id,request_id),
 FOREIGN KEY(owner_id,institution_id,class_id,period_id,draft_id,draft_version)
 REFERENCES qcp_commits(owner_id,institution_id,class_id,period_id,id,version)
) STRICT;
-- qvp:statement
CREATE INDEX qvp_draft_recent ON qvp_recipes(owner_id,institution_id,class_id,period_id,draft_id,saved_at DESC,id DESC);
-- qvp:statement
CREATE TRIGGER qvp_no_replace BEFORE INSERT ON qvp_recipes WHEN EXISTS(
 SELECT 1 FROM qvp_recipes q WHERE q.owner_id=NEW.owner_id AND q.institution_id=NEW.institution_id AND q.class_id=NEW.class_id
 AND q.period_id=NEW.period_id AND (q.id=NEW.id OR q.request_id=NEW.request_id)
) BEGIN SELECT RAISE(ABORT,'immutable logical recipe'); END;
-- qvp:statement
CREATE TRIGGER qvp_no_update BEFORE UPDATE ON qvp_recipes BEGIN SELECT RAISE(ABORT,'immutable logical recipe'); END;
-- qvp:statement
CREATE TRIGGER qvp_no_delete BEFORE DELETE ON qvp_recipes BEGIN SELECT RAISE(ABORT,'immutable logical recipe'); END;
