-- Apply atomically in isolated native D1. Official lane remains orthogonal.
-- qpa:statement
ALTER TABLE qcp_commits ADD COLUMN slot_schema INTEGER NOT NULL DEFAULT 1 CHECK(slot_schema IN (1,2));
-- qpa:statement
CREATE TABLE qpa_revisions(
 owner_id TEXT NOT NULL REFERENCES qac_principals(id), institution_id TEXT NOT NULL,class_id TEXT NOT NULL,period_id TEXT NOT NULL,
 draft_id TEXT NOT NULL, draft_version INTEGER NOT NULL CHECK(draft_version BETWEEN 1 AND 500),
 item_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100), request_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64), body TEXT NOT NULL CHECK(json_valid(body) AND length(body)<=22000), at INTEGER NOT NULL,
 PRIMARY KEY(owner_id,institution_id,class_id,period_id,draft_id,item_id,revision),
 UNIQUE(owner_id,institution_id,class_id,period_id,draft_id,request_id),
 FOREIGN KEY(owner_id,institution_id,class_id,period_id,draft_id,draft_version)
 REFERENCES qcp_commits(owner_id,institution_id,class_id,period_id,id,version)
) STRICT;
-- qpa:statement
CREATE TRIGGER qpa_no_update BEFORE UPDATE ON qpa_revisions BEGIN SELECT RAISE(ABORT,'immutable authored revision'); END;
-- qpa:statement
CREATE TRIGGER qpa_no_delete BEFORE DELETE ON qpa_revisions BEGIN SELECT RAISE(ABORT,'immutable authored revision'); END;
-- qpa:statement
CREATE TRIGGER qpa_no_replace BEFORE INSERT ON qpa_revisions WHEN EXISTS(SELECT 1 FROM qpa_revisions a WHERE
 a.owner_id=NEW.owner_id AND a.institution_id=NEW.institution_id AND a.class_id=NEW.class_id AND a.period_id=NEW.period_id
 AND a.draft_id=NEW.draft_id AND ((a.item_id=NEW.item_id AND a.revision=NEW.revision) OR a.request_id=NEW.request_id))
 BEGIN SELECT RAISE(ABORT,'immutable authored receipt'); END;
-- qpa:statement
CREATE TRIGGER qcp_slot_schema_guard BEFORE INSERT ON qcp_commits
WHEN (NEW.slot_schema=1 AND (
 EXISTS(SELECT 1 FROM json_each(NEW.slots) x WHERE json_type(x.value,'$.sourceKind') IS NOT NULL) OR
 EXISTS(SELECT 1 FROM qcp_commits d WHERE d.owner_id=NEW.owner_id AND d.institution_id=NEW.institution_id
 AND d.class_id=NEW.class_id AND d.period_id=NEW.period_id AND d.id=NEW.id AND d.slot_schema=2)))
 OR (NEW.slot_schema=2 AND (
 NEW.version=1 OR EXISTS(SELECT 1 FROM json_each(NEW.slots) x WHERE COALESCE(json_extract(x.value,'$.sourceKind'),'') NOT IN ('official','authored'))
 OR (NOT EXISTS(SELECT 1 FROM qcp_commits d WHERE d.owner_id=NEW.owner_id AND d.institution_id=NEW.institution_id
 AND d.class_id=NEW.class_id AND d.period_id=NEW.period_id AND d.id=NEW.id AND d.slot_schema=2)
 AND NOT EXISTS(SELECT 1 FROM json_each(NEW.slots) x WHERE json_extract(x.value,'$.sourceKind')='authored'))))
BEGIN SELECT RAISE(ABORT,'incompatible draft slot schema'); END;
