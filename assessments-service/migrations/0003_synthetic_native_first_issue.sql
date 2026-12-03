-- All statements applied atomically in isolated synthetic workerd only.
-- avs:stmt
CREATE TABLE avs_native_seals(
 assessment_id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision=1),
 source_id TEXT NOT NULL CHECK(assessment_id<>source_id), source_revision INTEGER NOT NULL CHECK(source_revision>0),
 owner_id TEXT NOT NULL, institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
 request_id TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose='synthetic-objective-first-issue-v1'),
 manifest_hash TEXT NOT NULL, source_manifest_hash TEXT NOT NULL, proof_hash TEXT NOT NULL CHECK(length(proof_hash)=64), sealed_at TEXT NOT NULL,
 UNIQUE(owner_id,request_id)
) STRICT;
-- avs:stmt
CREATE INDEX avs_seal_source ON avs_native_seals(source_id);
-- avs:stmt
CREATE TRIGGER avs_seal_no_replace BEFORE INSERT ON avs_native_seals WHEN
 EXISTS(SELECT 1 FROM avs_native_seals s WHERE s.assessment_id=NEW.assessment_id OR s.owner_id=NEW.owner_id AND s.request_id=NEW.request_id)
 OR NOT EXISTS(SELECT 1 FROM av_assessments a JOIN av_revisions r ON r.assessment_id=a.id AND r.revision=1
  WHERE a.id=NEW.assessment_id AND a.current_revision=1 AND a.owner_id=NEW.owner_id AND a.state='active' AND r.status='issued'
    AND a.institution_id=NEW.institution_id AND a.class_id=NEW.class_id AND a.period_id=NEW.period_id AND r.manifest_hash=NEW.manifest_hash)
 OR NOT EXISTS(SELECT 1 FROM av_assessments a JOIN av_revisions r ON r.assessment_id=a.id AND r.revision=a.current_revision
  WHERE a.id=NEW.source_id AND a.current_revision=NEW.source_revision AND a.owner_id=NEW.owner_id AND a.state='active' AND r.status='draft'
    AND a.institution_id=NEW.institution_id AND a.class_id=NEW.class_id AND a.period_id=NEW.period_id AND r.manifest_hash=NEW.source_manifest_hash)
 OR EXISTS(SELECT 1 FROM av_selections WHERE assessment_id=NEW.assessment_id)
 BEGIN SELECT RAISE(ABORT,'synthetic seal binding'); END;
-- avs:stmt
CREATE TRIGGER avs_seal_no_update BEFORE UPDATE ON avs_native_seals BEGIN SELECT RAISE(ABORT,'immutable synthetic seal'); END;
-- avs:stmt
CREATE TRIGGER avs_seal_no_delete BEFORE DELETE ON avs_native_seals BEGIN SELECT RAISE(ABORT,'immutable synthetic seal'); END;
-- avs:stmt
CREATE TRIGGER avs_sealed_selection BEFORE INSERT ON av_selections
 WHEN EXISTS(SELECT 1 FROM avs_native_seals WHERE assessment_id=NEW.assessment_id)
 BEGIN SELECT RAISE(ABORT,'synthetic outcome not selectable'); END;
-- avs:stmt
CREATE TRIGGER avs_sealed_source_update BEFORE UPDATE ON av_assessments
 WHEN EXISTS(SELECT 1 FROM avs_native_seals WHERE assessment_id=OLD.id OR source_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'immutable synthetic assessment lineage'); END;
-- avs:stmt
CREATE TRIGGER avs_sealed_revision_delete BEFORE DELETE ON av_revisions
 WHEN EXISTS(SELECT 1 FROM avs_native_seals WHERE assessment_id=OLD.assessment_id OR source_id=OLD.assessment_id)
 BEGIN SELECT RAISE(ABORT,'immutable synthetic assessment lineage'); END;
-- avs:stmt
CREATE TRIGGER avs_sealed_root_delete BEFORE DELETE ON av_assessments
 WHEN EXISTS(SELECT 1 FROM avs_native_seals WHERE assessment_id=OLD.id OR source_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'immutable synthetic assessment lineage'); END;
