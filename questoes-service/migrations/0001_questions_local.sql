-- SALTA Questões Q1: SQLite local e sintético. Não autoriza executar em produção.
PRAGMA foreign_keys = ON;
CREATE TABLE q1_questions (
  id TEXT PRIMARY KEY, head_revision INTEGER NOT NULL CHECK(head_revision>0)
) STRICT, WITHOUT ROWID;
CREATE TABLE q1_revisions (
  question_id TEXT NOT NULL REFERENCES q1_questions(id),
  revision INTEGER NOT NULL CHECK(revision>0), body TEXT NOT NULL CHECK(json_valid(body)),
  body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64), created_at INTEGER NOT NULL,
  PRIMARY KEY(question_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q1_review_state (
  question_id TEXT NOT NULL, revision INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('draft','review','published','archived')),
  PRIMARY KEY(question_id,revision),
  FOREIGN KEY(question_id,revision) REFERENCES q1_revisions(question_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q1_publications (
  question_id TEXT PRIMARY KEY REFERENCES q1_questions(id),
  revision INTEGER NOT NULL CHECK(revision>0), epoch INTEGER NOT NULL CHECK(epoch>0),
  state TEXT NOT NULL CHECK(state IN ('active','withdrawn','held')),
  FOREIGN KEY(question_id,revision) REFERENCES q1_revisions(question_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q1_stimulus_revisions (
  stimulus_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
  body TEXT NOT NULL CHECK(json_valid(body)), body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64),
  created_at INTEGER NOT NULL, PRIMARY KEY(stimulus_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q1_audit (
  seq INTEGER PRIMARY KEY CHECK(seq>0), actor_id TEXT NOT NULL, issuer TEXT NOT NULL, subject TEXT NOT NULL,
  request_id TEXT NOT NULL, action TEXT NOT NULL, object_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0), at INTEGER NOT NULL
) STRICT;
CREATE TABLE q1_receipts (
  issuer TEXT NOT NULL, subject TEXT NOT NULL, request_id TEXT NOT NULL,
  actor_id TEXT NOT NULL, action TEXT NOT NULL,
  body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64),
  receipt TEXT NOT NULL CHECK(json_valid(receipt)), audit_seq INTEGER NOT NULL UNIQUE REFERENCES q1_audit(seq),
  PRIMARY KEY(issuer,subject,request_id)
) STRICT, WITHOUT ROWID;
-- Guard conflict-mode INSERT before SQLite performs an implicit REPLACE delete.
-- Keyed tables use WITHOUT ROWID so there is no unguarded rowid conflict.
CREATE TRIGGER q1_questions_no_replace BEFORE INSERT ON q1_questions
  WHEN EXISTS (SELECT 1 FROM q1_questions WHERE id = NEW.id)
  BEGIN SELECT RAISE(ABORT,'question head already exists'); END;
CREATE TRIGGER q1_revisions_no_replace BEFORE INSERT ON q1_revisions
  WHEN EXISTS (SELECT 1 FROM q1_revisions WHERE question_id = NEW.question_id AND revision = NEW.revision)
  BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TRIGGER q1_review_state_no_replace BEFORE INSERT ON q1_review_state
  WHEN EXISTS (SELECT 1 FROM q1_review_state WHERE question_id = NEW.question_id AND revision = NEW.revision)
  BEGIN SELECT RAISE(ABORT,'editorial row already exists'); END;
CREATE TRIGGER q1_publications_no_replace BEFORE INSERT ON q1_publications
  WHEN EXISTS (SELECT 1 FROM q1_publications WHERE question_id = NEW.question_id)
  BEGIN SELECT RAISE(ABORT,'publication witness already exists'); END;
CREATE TRIGGER q1_stimulus_revisions_no_replace BEFORE INSERT ON q1_stimulus_revisions
  WHEN EXISTS (SELECT 1 FROM q1_stimulus_revisions WHERE stimulus_id = NEW.stimulus_id AND revision = NEW.revision)
  BEGIN SELECT RAISE(ABORT,'immutable stimulus'); END;
CREATE TRIGGER q1_audit_no_replace BEFORE INSERT ON q1_audit
  WHEN EXISTS (SELECT 1 FROM q1_audit WHERE seq = NEW.seq)
  BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
CREATE TRIGGER q1_receipts_no_replace BEFORE INSERT ON q1_receipts
  WHEN EXISTS (SELECT 1 FROM q1_receipts WHERE (issuer = NEW.issuer AND subject = NEW.subject AND request_id = NEW.request_id) OR audit_seq = NEW.audit_seq)
  BEGIN SELECT RAISE(ABORT,'immutable receipt'); END;
CREATE TRIGGER q1_revisions_immutable_u BEFORE UPDATE ON q1_revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TRIGGER q1_revisions_immutable_d BEFORE DELETE ON q1_revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TRIGGER q1_stimuli_immutable_u BEFORE UPDATE ON q1_stimulus_revisions BEGIN SELECT RAISE(ABORT,'immutable stimulus'); END;
CREATE TRIGGER q1_stimuli_immutable_d BEFORE DELETE ON q1_stimulus_revisions BEGIN SELECT RAISE(ABORT,'immutable stimulus'); END;
CREATE TRIGGER q1_receipts_immutable_u BEFORE UPDATE ON q1_receipts BEGIN SELECT RAISE(ABORT,'immutable receipt'); END;
CREATE TRIGGER q1_receipts_immutable_d BEFORE DELETE ON q1_receipts BEGIN SELECT RAISE(ABORT,'immutable receipt'); END;
CREATE TRIGGER q1_audit_immutable_u BEFORE UPDATE ON q1_audit BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
CREATE TRIGGER q1_audit_immutable_d BEFORE DELETE ON q1_audit BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
CREATE TRIGGER q1_head_monotonic BEFORE UPDATE ON q1_questions
  WHEN NEW.id != OLD.id OR NEW.head_revision != OLD.head_revision + 1
  BEGIN SELECT RAISE(ABORT,'question head must advance exactly one revision'); END;
CREATE TRIGGER q1_publication_epoch BEFORE UPDATE ON q1_publications
  WHEN NEW.question_id != OLD.question_id OR NEW.epoch != OLD.epoch + 1 OR NEW.revision < OLD.revision
  BEGIN SELECT RAISE(ABORT,'publication pointer cannot regress'); END;
CREATE TRIGGER q1_publication_no_delete BEFORE DELETE ON q1_publications
  BEGIN SELECT RAISE(ABORT,'withdraw instead of deleting publication witness'); END;
