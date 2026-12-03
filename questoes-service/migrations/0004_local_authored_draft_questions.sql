-- Q3-C1 additive local synthetic authorship. Does not replace any existing table.
PRAGMA foreign_keys=ON;
CREATE TABLE q3c_authored_questions (
  draft_id TEXT NOT NULL REFERENCES q3_drafts(id), id TEXT NOT NULL,
  actor_id TEXT NOT NULL, issuer TEXT NOT NULL, subject TEXT NOT NULL,
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
  head INTEGER NOT NULL CHECK(head BETWEEN 1 AND 100),
  PRIMARY KEY(draft_id,id),
  FOREIGN KEY(draft_id,id,head) REFERENCES q3c_authored_revisions(draft_id,item_id,revision) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(draft_id,id,head) REFERENCES q3c_author_receipts(draft_id,item_id,revision) DEFERRABLE INITIALLY DEFERRED
) STRICT, WITHOUT ROWID;
CREATE TABLE q3c_authored_revisions (
  draft_id TEXT NOT NULL, item_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
  draft_revision INTEGER NOT NULL CHECK(draft_revision>0), body TEXT NOT NULL CHECK(json_valid(body)),
  body_sha TEXT NOT NULL CHECK(length(body_sha)=64), at INTEGER NOT NULL CHECK(at>0),
  PRIMARY KEY(draft_id,item_id,revision),
  FOREIGN KEY(draft_id,item_id) REFERENCES q3c_authored_questions(draft_id,id),
  FOREIGN KEY(draft_id,draft_revision) REFERENCES q3_versions(draft_id,revision),
  CHECK(length(CAST(body AS BLOB))<=131072)
) STRICT, WITHOUT ROWID;
CREATE TABLE q3c_author_receipts (
  draft_id TEXT NOT NULL, item_id TEXT NOT NULL, revision INTEGER NOT NULL,
  actor_id TEXT NOT NULL, issuer TEXT NOT NULL, subject TEXT NOT NULL,
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
  request_id TEXT NOT NULL, command_sha TEXT NOT NULL CHECK(length(command_sha)=64),
  action TEXT NOT NULL CHECK(action IN ('author.create','author.revise')),
  draft_revision INTEGER NOT NULL, at INTEGER NOT NULL CHECK(at>0),
  PRIMARY KEY(draft_id,actor_id,issuer,subject,institution_id,class_id,period_id,request_id),
  UNIQUE(draft_id,item_id,revision),
  FOREIGN KEY(draft_id,item_id,revision) REFERENCES q3c_authored_revisions(draft_id,item_id,revision),
  FOREIGN KEY(draft_id,draft_revision) REFERENCES q3_versions(draft_id,revision),
  CHECK((action='author.create' AND revision=1) OR (action='author.revise' AND revision>1))
) STRICT, WITHOUT ROWID;
CREATE TRIGGER q3c_parent_owner BEFORE INSERT ON q3c_authored_questions
  WHEN NOT EXISTS (SELECT 1 FROM q3_drafts WHERE id=NEW.draft_id AND actor_id=NEW.actor_id
    AND issuer=NEW.issuer AND subject=NEW.subject AND institution_id=NEW.institution_id
    AND class_id=NEW.class_id AND period_id=NEW.period_id)
  BEGIN SELECT RAISE(ABORT,'authored item must belong to the same draft owner'); END;
CREATE TRIGGER q3c_questions_no_replace BEFORE INSERT ON q3c_authored_questions
  WHEN NEW.head!=1 OR EXISTS (SELECT 1 FROM q3c_authored_questions WHERE draft_id=NEW.draft_id AND id=NEW.id)
  BEGIN SELECT RAISE(ABORT,'immutable authored identity'); END;
CREATE TRIGGER q3c_questions_monotone BEFORE UPDATE ON q3c_authored_questions
  WHEN NEW.draft_id!=OLD.draft_id OR NEW.id!=OLD.id OR NEW.actor_id!=OLD.actor_id
   OR NEW.issuer!=OLD.issuer OR NEW.subject!=OLD.subject OR NEW.institution_id!=OLD.institution_id
   OR NEW.class_id!=OLD.class_id OR NEW.period_id!=OLD.period_id OR NEW.head!=OLD.head+1
  BEGIN SELECT RAISE(ABORT,'immutable author and advancing revision'); END;
CREATE TRIGGER q3c_questions_no_delete BEFORE DELETE ON q3c_authored_questions
  BEGIN SELECT RAISE(ABORT,'immutable authored identity'); END;
CREATE TRIGGER q3c_revision_append BEFORE INSERT ON q3c_authored_revisions
  WHEN NEW.revision!=(SELECT COALESCE(MAX(revision),0)+1 FROM q3c_authored_revisions
    WHERE draft_id=NEW.draft_id AND item_id=NEW.item_id)
    OR NOT EXISTS(SELECT 1 FROM q3_drafts WHERE id=NEW.draft_id AND head=NEW.draft_revision)
  BEGIN SELECT RAISE(ABORT,'authored revision must append on the current draft'); END;
CREATE TRIGGER q3c_receipt_no_replace BEFORE INSERT ON q3c_author_receipts
  WHEN EXISTS (SELECT 1 FROM q3c_author_receipts WHERE draft_id=NEW.draft_id AND
    ((item_id=NEW.item_id AND revision=NEW.revision) OR (actor_id=NEW.actor_id AND issuer=NEW.issuer
     AND subject=NEW.subject AND institution_id=NEW.institution_id AND class_id=NEW.class_id
     AND period_id=NEW.period_id AND request_id=NEW.request_id)))
  BEGIN SELECT RAISE(ABORT,'immutable author receipt'); END;
CREATE TRIGGER q3c_receipt_owner BEFORE INSERT ON q3c_author_receipts
  WHEN NOT EXISTS (SELECT 1 FROM q3c_authored_questions q
    JOIN q3c_authored_revisions r ON r.draft_id=q.draft_id AND r.item_id=q.id AND r.revision=q.head
    WHERE q.draft_id=NEW.draft_id AND q.id=NEW.item_id AND q.head=NEW.revision
      AND q.actor_id=NEW.actor_id AND q.issuer=NEW.issuer AND q.subject=NEW.subject
      AND q.institution_id=NEW.institution_id AND q.class_id=NEW.class_id AND q.period_id=NEW.period_id
      AND r.draft_revision=NEW.draft_revision AND r.at=NEW.at)
  BEGIN SELECT RAISE(ABORT,'author receipt must bind current revision and author'); END;
CREATE TRIGGER q3c_authored_revisions_u BEFORE UPDATE ON q3c_authored_revisions
  BEGIN SELECT RAISE(ABORT,'immutable authored history'); END;
CREATE TRIGGER q3c_authored_revisions_d BEFORE DELETE ON q3c_authored_revisions
  BEGIN SELECT RAISE(ABORT,'immutable authored history'); END;
CREATE TRIGGER q3c_author_receipts_u BEFORE UPDATE ON q3c_author_receipts
  BEGIN SELECT RAISE(ABORT,'immutable authored history'); END;
CREATE TRIGGER q3c_author_receipts_d BEFORE DELETE ON q3c_author_receipts
  BEGIN SELECT RAISE(ABORT,'immutable authored history'); END;
