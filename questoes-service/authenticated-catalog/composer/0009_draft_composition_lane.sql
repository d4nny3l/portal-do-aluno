-- Apply atomically in the isolated D1 pilot. Existing rows keep the implicit legacy default.
-- qcp:statement
ALTER TABLE qcp_commits ADD COLUMN lane INTEGER NOT NULL DEFAULT 1 CHECK(lane IN (1,2));
-- qcp:statement
CREATE TRIGGER qcp_lane_no_downgrade BEFORE INSERT ON qcp_commits
WHEN (NEW.version=1 AND NEW.lane<>1) OR (NEW.lane=1 AND EXISTS(
 SELECT 1 FROM qcp_commits d WHERE d.owner_id=NEW.owner_id AND d.institution_id=NEW.institution_id
 AND d.class_id=NEW.class_id AND d.period_id=NEW.period_id AND d.id=NEW.id AND d.lane=2
)) BEGIN SELECT RAISE(ABORT,'invalid draft lane transition'); END;
