-- Q2-M opt-in, synthetic local SQLite. Apply only after 0001.
PRAGMA foreign_keys = ON;
CREATE TABLE q2m_blobs (
  sha TEXT PRIMARY KEY CHECK(length(sha)=64), png BLOB NOT NULL CHECK(length(png) BETWEEN 1 AND 2097152),
  width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 2048), height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 2048),
  CHECK(width*height<=1048576)
) STRICT, WITHOUT ROWID;
CREATE TABLE q2m_attestations (
  id TEXT PRIMARY KEY CHECK(length(id)=64), source_sha TEXT NOT NULL REFERENCES q2m_blobs(sha),
  print_sha TEXT NOT NULL REFERENCES q2m_blobs(sha), rights_digest TEXT NOT NULL CHECK(length(rights_digest)=64),
  evidence_digest TEXT NOT NULL CHECK(length(evidence_digest)=64),
  adapted INTEGER NOT NULL CHECK(adapted IN (0,1)), CHECK(adapted=1 OR source_sha=print_sha)
) STRICT, WITHOUT ROWID;
CREATE INDEX q2m_attestations_match ON q2m_attestations(print_sha,rights_digest,adapted,id);
CREATE TABLE q2m_revocations (
  attestation_id TEXT PRIMARY KEY REFERENCES q2m_attestations(id)
) STRICT, WITHOUT ROWID;
CREATE TABLE q2m_publications (
  question_id TEXT NOT NULL, revision INTEGER NOT NULL, epoch INTEGER NOT NULL CHECK(epoch>0),
  ref_count INTEGER NOT NULL CHECK(ref_count BETWEEN 1 AND 256),
  PRIMARY KEY(question_id,epoch),
  FOREIGN KEY(question_id,revision) REFERENCES q1_revisions(question_id,revision)
) STRICT, WITHOUT ROWID;
CREATE TABLE q2m_refs (
  question_id TEXT NOT NULL, epoch INTEGER NOT NULL, namespace TEXT NOT NULL CHECK(namespace IN ('question','stimulus')),
  source_id TEXT NOT NULL, source_revision INTEGER NOT NULL CHECK(source_revision>0), asset_id TEXT NOT NULL,
  attestation_id TEXT NOT NULL REFERENCES q2m_attestations(id),
  role TEXT NOT NULL CHECK(role IN ('visible','reserved')),
  PRIMARY KEY(question_id,epoch,namespace,source_id,source_revision,asset_id),
  FOREIGN KEY(question_id,epoch) REFERENCES q2m_publications(question_id,epoch)
) STRICT, WITHOUT ROWID;
CREATE INDEX q2m_refs_attestation ON q2m_refs(attestation_id,question_id,epoch);
CREATE TRIGGER q2m_blobs_i BEFORE INSERT ON q2m_blobs
  WHEN EXISTS (SELECT 1 FROM q2m_blobs WHERE sha=NEW.sha)
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_blobs_u BEFORE UPDATE ON q2m_blobs
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_blobs_d BEFORE DELETE ON q2m_blobs
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_attestations_i BEFORE INSERT ON q2m_attestations
  WHEN EXISTS (SELECT 1 FROM q2m_attestations WHERE id=NEW.id)
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_attestations_u BEFORE UPDATE ON q2m_attestations
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_attestations_d BEFORE DELETE ON q2m_attestations
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_revocations_i BEFORE INSERT ON q2m_revocations
  WHEN EXISTS (SELECT 1 FROM q2m_revocations WHERE attestation_id=NEW.attestation_id)
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_revocations_u BEFORE UPDATE ON q2m_revocations
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_revocations_d BEFORE DELETE ON q2m_revocations
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_publications_i BEFORE INSERT ON q2m_publications
  WHEN EXISTS (SELECT 1 FROM q2m_publications WHERE question_id=NEW.question_id AND epoch=NEW.epoch)
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_publications_u BEFORE UPDATE ON q2m_publications
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_publications_d BEFORE DELETE ON q2m_publications
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_refs_i BEFORE INSERT ON q2m_refs
  WHEN EXISTS (SELECT 1 FROM q2m_refs WHERE question_id=NEW.question_id AND epoch=NEW.epoch AND namespace=NEW.namespace AND source_id=NEW.source_id AND source_revision=NEW.source_revision AND asset_id=NEW.asset_id)
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_refs_u BEFORE UPDATE ON q2m_refs
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;
CREATE TRIGGER q2m_refs_d BEFORE DELETE ON q2m_refs
  BEGIN SELECT RAISE(ABORT,'immutable media witness'); END;

-- No late binding to an already committed epoch (including a legacy active row).
CREATE TRIGGER q2m_publications_future BEFORE INSERT ON q2m_publications
  WHEN EXISTS (SELECT 1 FROM q1_publications p WHERE p.question_id=NEW.question_id AND p.epoch>=NEW.epoch)
  BEGIN SELECT RAISE(ABORT,'media witness must precede its publication epoch'); END;
CREATE TRIGGER q2m_refs_future BEFORE INSERT ON q2m_refs
  WHEN EXISTS (SELECT 1 FROM q1_publications p WHERE p.question_id=NEW.question_id AND p.epoch>=NEW.epoch)
  BEGIN SELECT RAISE(ABORT,'media reference must precede its publication epoch'); END;
CREATE TRIGGER q2m_revocations_bound BEFORE INSERT ON q2m_revocations
  WHEN 256 < (SELECT count(*) FROM (SELECT DISTINCT p.question_id FROM q2m_refs r
    JOIN q1_publications p ON p.question_id=r.question_id AND p.epoch=r.epoch AND p.state='active'
    WHERE r.attestation_id=NEW.attestation_id LIMIT 257))
  BEGIN SELECT RAISE(ABORT,'media revocation exceeds local limit'); END;
-- Couple even a native revocation insert to all affected active publication epochs.
CREATE TRIGGER q2m_revocations_hold AFTER INSERT ON q2m_revocations
  BEGIN
    UPDATE q1_publications SET epoch=epoch+1,state='held'
    WHERE state='active' AND (question_id,epoch) IN
      (SELECT question_id,epoch FROM q2m_refs WHERE attestation_id=NEW.attestation_id);
  END;
