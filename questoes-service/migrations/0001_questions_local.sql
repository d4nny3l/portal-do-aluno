-- SALTA Questões Q1: SQLite local e sintético. Não autoriza executar em produção.
PRAGMA foreign_keys = ON;
CREATE TABLE q1_questions (
  id TEXT PRIMARY KEY, head_revision INTEGER NOT NULL CHECK(head_revision>0)
) STRICT;
CREATE TABLE q1_revisions (
  question_id TEXT NOT NULL REFERENCES q1_questions(id),
  revision INTEGER NOT NULL CHECK(revision>0), body TEXT NOT NULL CHECK(json_valid(body)),
  body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64), created_at INTEGER NOT NULL,
  PRIMARY KEY(question_id,revision)
) STRICT;
CREATE TABLE q1_review_state (
  question_id TEXT NOT NULL, revision INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('draft','review','published','archived')),
  PRIMARY KEY(question_id,revision),
  FOREIGN KEY(question_id,revision) REFERENCES q1_revisions(question_id,revision)
) STRICT;
CREATE TABLE q1_publications (
  question_id TEXT PRIMARY KEY REFERENCES q1_questions(id),
  revision INTEGER NOT NULL CHECK(revision>0), epoch INTEGER NOT NULL CHECK(epoch>0),
  state TEXT NOT NULL CHECK(state IN ('active','withdrawn','held')),
  FOREIGN KEY(question_id,revision) REFERENCES q1_revisions(question_id,revision)
) STRICT;
CREATE TABLE q1_stimulus_revisions (
  stimulus_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
  body TEXT NOT NULL CHECK(json_valid(body)), body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64),
  created_at INTEGER NOT NULL, PRIMARY KEY(stimulus_id,revision)
) STRICT;
CREATE TABLE q1_audit (
  seq INTEGER PRIMARY KEY, actor_id TEXT NOT NULL, issuer TEXT NOT NULL, subject TEXT NOT NULL,
  request_id TEXT NOT NULL, action TEXT NOT NULL, object_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0), at INTEGER NOT NULL
) STRICT;
CREATE TABLE q1_receipts (
  issuer TEXT NOT NULL, subject TEXT NOT NULL, request_id TEXT NOT NULL,
  actor_id TEXT NOT NULL, action TEXT NOT NULL,
  body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64),
  receipt TEXT NOT NULL CHECK(json_valid(receipt)), audit_seq INTEGER NOT NULL UNIQUE REFERENCES q1_audit(seq),
  PRIMARY KEY(issuer,subject,request_id)
) STRICT;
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
