-- Additive local Q3-C2 layout. Never rewrite 0003/0004 or the official bank.
PRAGMA foreign_keys=ON;
CREATE TABLE q3m_managed (
  draft_id TEXT PRIMARY KEY REFERENCES q3_drafts(id),
  first_revision INTEGER NOT NULL CHECK(first_revision BETWEEN 2 AND 500),
  FOREIGN KEY(draft_id,first_revision) REFERENCES q3m_layouts(draft_id,version) DEFERRABLE INITIALLY DEFERRED
) STRICT, WITHOUT ROWID;
CREATE TABLE q3m_layouts (
  draft_id TEXT NOT NULL REFERENCES q3m_managed(draft_id), version INTEGER NOT NULL,
  row_count INTEGER NOT NULL CHECK(row_count BETWEEN 0 AND 24),
  PRIMARY KEY(draft_id,version),
  FOREIGN KEY(draft_id,version) REFERENCES q3_versions(draft_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q3m_slots (
  draft_id TEXT NOT NULL, version INTEGER NOT NULL, position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 24),
  slot_id TEXT NOT NULL, source_kind TEXT NOT NULL CHECK(source_kind IN ('official','authored')),
  official_slot_id TEXT, authored_id TEXT, authored_revision INTEGER,
  points_milli INTEGER NOT NULL CHECK(points_milli BETWEEN 1 AND 1000000),
  PRIMARY KEY(draft_id,version,position),
  UNIQUE(draft_id,version,slot_id), UNIQUE(draft_id,version,official_slot_id), UNIQUE(draft_id,version,authored_id),
  FOREIGN KEY(draft_id,version) REFERENCES q3m_layouts(draft_id,version),
  FOREIGN KEY(draft_id,version,official_slot_id) REFERENCES q3_slots(draft_id,version,slot_id),
  FOREIGN KEY(draft_id,authored_id,authored_revision) REFERENCES q3c_authored_revisions(draft_id,item_id,revision),
  CHECK((source_kind='official' AND official_slot_id IS NOT NULL AND official_slot_id=slot_id AND authored_id IS NULL AND authored_revision IS NULL)
    OR (source_kind='authored' AND official_slot_id IS NULL AND authored_id IS NOT NULL AND authored_revision IS NOT NULL AND authored_revision>0))
) STRICT, WITHOUT ROWID;
CREATE TRIGGER q3m_cutover BEFORE INSERT ON q3m_managed
  WHEN EXISTS(SELECT 1 FROM q3m_managed WHERE draft_id=NEW.draft_id)
    OR NOT EXISTS(SELECT 1 FROM q3_drafts WHERE id=NEW.draft_id AND head+1=NEW.first_revision)
  BEGIN SELECT RAISE(ABORT,'mixed cutover must be the next draft revision'); END;
CREATE TRIGGER q3m_layout_insert BEFORE INSERT ON q3m_layouts
  WHEN EXISTS(SELECT 1 FROM q3m_layouts WHERE draft_id=NEW.draft_id AND version=NEW.version)
    OR NOT EXISTS(SELECT 1 FROM q3_drafts d JOIN q3m_managed m ON m.draft_id=d.id
      WHERE d.id=NEW.draft_id AND d.head+1=NEW.version AND NEW.version>=m.first_revision)
  BEGIN SELECT RAISE(ABORT,'mixed layout must append before head'); END;
CREATE TRIGGER q3m_slot_insert BEFORE INSERT ON q3m_slots
  WHEN EXISTS(SELECT 1 FROM q3m_slots WHERE draft_id=NEW.draft_id AND version=NEW.version AND
    (position=NEW.position OR slot_id=NEW.slot_id OR official_slot_id=NEW.official_slot_id OR authored_id=NEW.authored_id))
    OR NOT EXISTS(SELECT 1 FROM q3_drafts WHERE id=NEW.draft_id AND head+1=NEW.version)
    OR (NEW.source_kind='official' AND NOT EXISTS(SELECT 1 FROM q3_slots
      WHERE draft_id=NEW.draft_id AND version=NEW.version AND slot_id=NEW.official_slot_id AND points_milli=NEW.points_milli))
  BEGIN SELECT RAISE(ABORT,'mixed slot must append with exact source'); END;
CREATE TRIGGER q3m_head_guard BEFORE UPDATE OF head ON q3_drafts
  WHEN EXISTS(SELECT 1 FROM q3m_managed WHERE draft_id=NEW.id AND first_revision<=NEW.head)
  AND NOT EXISTS(SELECT 1 FROM q3m_layouts v WHERE v.draft_id=NEW.id AND v.version=NEW.head
    AND v.row_count=(SELECT count(*) FROM q3m_slots s WHERE s.draft_id=v.draft_id AND s.version=v.version)
    AND v.row_count=COALESCE((SELECT max(position) FROM q3m_slots s WHERE s.draft_id=v.draft_id AND s.version=v.version),0)
    AND (SELECT count(*) FROM q3_slots o WHERE o.draft_id=v.draft_id AND o.version=v.version)=
        (SELECT count(*) FROM q3m_slots s WHERE s.draft_id=v.draft_id AND s.version=v.version AND s.source_kind='official'))
  BEGIN SELECT RAISE(ABORT,'mixed draft requires its complete ordered layout'); END;
CREATE TRIGGER q3m_managed_u BEFORE UPDATE ON q3m_managed
  BEGIN SELECT RAISE(ABORT,'immutable mixed draft layout'); END;
CREATE TRIGGER q3m_managed_d BEFORE DELETE ON q3m_managed
  BEGIN SELECT RAISE(ABORT,'immutable mixed draft layout'); END;
CREATE TRIGGER q3m_layouts_u BEFORE UPDATE ON q3m_layouts
  BEGIN SELECT RAISE(ABORT,'immutable mixed draft layout'); END;
CREATE TRIGGER q3m_layouts_d BEFORE DELETE ON q3m_layouts
  BEGIN SELECT RAISE(ABORT,'immutable mixed draft layout'); END;
CREATE TRIGGER q3m_slots_u BEFORE UPDATE ON q3m_slots
  BEGIN SELECT RAISE(ABORT,'immutable mixed draft layout'); END;
CREATE TRIGGER q3m_slots_d BEFORE DELETE ON q3m_slots
  BEGIN SELECT RAISE(ABORT,'immutable mixed draft layout'); END;
