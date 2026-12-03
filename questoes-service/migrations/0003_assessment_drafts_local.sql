-- Local synthetic working drafts only; apply after 0001 and 0002.
PRAGMA foreign_keys=ON;
CREATE TABLE q3_drafts (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, issuer TEXT NOT NULL, subject TEXT NOT NULL,
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
  head INTEGER NOT NULL CHECK(head BETWEEN 1 AND 500),
  FOREIGN KEY(id,head) REFERENCES q3_versions(draft_id,revision) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(id,head) REFERENCES q3_receipts(draft_id,revision) DEFERRABLE INITIALLY DEFERRED
) STRICT, WITHOUT ROWID;
CREATE TABLE q3_versions (
  draft_id TEXT NOT NULL REFERENCES q3_drafts(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
  parent_revision INTEGER, cursor_revision INTEGER NOT NULL, previous_content INTEGER,
  redo TEXT NOT NULL CHECK(json_valid(redo) AND json_type(redo)='array' AND json_array_length(redo)<=499),
  title TEXT NOT NULL CHECK(length(title)<=180),
  scoring TEXT NOT NULL CHECK(scoring IN ('shared','individual')),
  shared_milli INTEGER NOT NULL CHECK(shared_milli BETWEEN 1 AND 1000000),
  PRIMARY KEY(draft_id,revision),
  CHECK((revision=1 AND parent_revision IS NULL) OR (revision>1 AND parent_revision IS NOT NULL AND parent_revision=revision-1)),
  CHECK(cursor_revision BETWEEN 1 AND revision),
  CHECK(previous_content IS NULL OR (previous_content>=1 AND previous_content<cursor_revision)),
  FOREIGN KEY(draft_id,parent_revision) REFERENCES q3_versions(draft_id,revision),
  FOREIGN KEY(draft_id,cursor_revision) REFERENCES q3_versions(draft_id,revision),
  FOREIGN KEY(draft_id,previous_content) REFERENCES q3_versions(draft_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q3_slots (
  draft_id TEXT NOT NULL, version INTEGER NOT NULL, position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 24),
  slot_id TEXT NOT NULL, question_id TEXT NOT NULL, question_revision INTEGER NOT NULL,
  publication_epoch INTEGER NOT NULL CHECK(publication_epoch>0),
  points_milli INTEGER NOT NULL CHECK(points_milli BETWEEN 1 AND 1000000),
  PRIMARY KEY(draft_id,version,position),
  UNIQUE(draft_id,version,slot_id), UNIQUE(draft_id,version,question_id),
  FOREIGN KEY(draft_id,version) REFERENCES q3_versions(draft_id,revision),
  FOREIGN KEY(question_id,question_revision) REFERENCES q1_revisions(question_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q3_receipts (
  actor_id TEXT NOT NULL, issuer TEXT NOT NULL, subject TEXT NOT NULL,
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
  request_id TEXT NOT NULL, command_sha TEXT NOT NULL CHECK(length(command_sha)=64),
  action TEXT NOT NULL CHECK(action IN ('create','add','remove','move','title','scoring','points','undo','redo')),
  draft_id TEXT NOT NULL, revision INTEGER NOT NULL, at INTEGER NOT NULL CHECK(at>0),
  PRIMARY KEY(actor_id,issuer,subject,institution_id,class_id,period_id,request_id),
  UNIQUE(draft_id,revision),
  FOREIGN KEY(draft_id,revision) REFERENCES q3_versions(draft_id,revision)
) STRICT, WITHOUT ROWID;
CREATE INDEX q3_drafts_by_owner ON q3_drafts(actor_id,issuer,subject,institution_id,class_id,period_id,id);
CREATE TRIGGER q3_head_guard BEFORE UPDATE ON q3_drafts
 WHEN NEW.id!=OLD.id OR NEW.actor_id!=OLD.actor_id OR NEW.issuer!=OLD.issuer OR NEW.subject!=OLD.subject
    OR NEW.institution_id!=OLD.institution_id OR NEW.class_id!=OLD.class_id OR NEW.period_id!=OLD.period_id
    OR NEW.head!=OLD.head+1
 BEGIN SELECT RAISE(ABORT,'immutable draft owner and monotone head'); END;
CREATE TRIGGER q3_draft_no_delete BEFORE DELETE ON q3_drafts
 BEGIN SELECT RAISE(ABORT,'immutable draft owner'); END;
CREATE TRIGGER q3_draft_no_replace BEFORE INSERT ON q3_drafts
 WHEN EXISTS(SELECT 1 FROM q3_drafts WHERE id=NEW.id)
 BEGIN SELECT RAISE(ABORT,'immutable draft owner'); END;
CREATE TRIGGER q3_version_next BEFORE INSERT ON q3_versions
 WHEN NEW.revision != (SELECT COALESCE(MAX(revision),0)+1 FROM q3_versions WHERE draft_id=NEW.draft_id)
 BEGIN SELECT RAISE(ABORT,'draft version must append'); END;
CREATE TRIGGER q3_slots_before_receipt BEFORE INSERT ON q3_slots
 WHEN EXISTS(SELECT 1 FROM q3_receipts WHERE draft_id=NEW.draft_id AND revision=NEW.version)
 BEGIN SELECT RAISE(ABORT,'sealed draft version'); END;
CREATE TRIGGER q3_receipt_no_replace BEFORE INSERT ON q3_receipts
 WHEN EXISTS(SELECT 1 FROM q3_receipts WHERE draft_id=NEW.draft_id AND revision=NEW.revision OR
   (actor_id=NEW.actor_id AND issuer=NEW.issuer AND subject=NEW.subject AND institution_id=NEW.institution_id
    AND class_id=NEW.class_id AND period_id=NEW.period_id AND request_id=NEW.request_id))
 BEGIN SELECT RAISE(ABORT,'immutable draft receipt'); END;
CREATE TRIGGER q3_versions_u BEFORE UPDATE ON q3_versions
 BEGIN SELECT RAISE(ABORT,'immutable draft history'); END;
CREATE TRIGGER q3_versions_d BEFORE DELETE ON q3_versions
 BEGIN SELECT RAISE(ABORT,'immutable draft history'); END;
CREATE TRIGGER q3_slots_u BEFORE UPDATE ON q3_slots
 BEGIN SELECT RAISE(ABORT,'immutable draft history'); END;
CREATE TRIGGER q3_slots_d BEFORE DELETE ON q3_slots
 BEGIN SELECT RAISE(ABORT,'immutable draft history'); END;
CREATE TRIGGER q3_receipts_u BEFORE UPDATE ON q3_receipts
 BEGIN SELECT RAISE(ABORT,'immutable draft history'); END;
CREATE TRIGGER q3_receipts_d BEFORE DELETE ON q3_receipts
 BEGIN SELECT RAISE(ABORT,'immutable draft history'); END;

CREATE TRIGGER q3_receipt_current_owner BEFORE INSERT ON q3_receipts
 WHEN NOT EXISTS(SELECT 1 FROM q3_drafts WHERE id=NEW.draft_id AND head=NEW.revision AND actor_id=NEW.actor_id
   AND issuer=NEW.issuer AND subject=NEW.subject AND institution_id=NEW.institution_id
   AND class_id=NEW.class_id AND period_id=NEW.period_id)
 BEGIN SELECT RAISE(ABORT,'draft receipt must bind current owner and head'); END;
