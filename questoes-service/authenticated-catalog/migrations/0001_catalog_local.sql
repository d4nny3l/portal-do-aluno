-- Dedicated synthetic catalog database only. Never apply to the native V4/Diary/Auth D1.
-- qac:statement
CREATE TABLE qac_principals (
  id TEXT PRIMARY KEY, issuer TEXT NOT NULL CHECK(issuer='salta-auth'),
  subject TEXT NOT NULL COLLATE BINARY, role TEXT NOT NULL CHECK(role IN ('teacher','owner','student')),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), epoch INTEGER NOT NULL CHECK(epoch>0),
  expires_at INTEGER NOT NULL CHECK(expires_at>0), UNIQUE(issuer,subject)
) STRICT;
-- qac:statement
CREATE TABLE qac_scopes (
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
  generation INTEGER NOT NULL DEFAULT 1 CHECK(generation>0),
  PRIMARY KEY(institution_id,class_id,period_id)
) STRICT;
-- qac:statement
CREATE TABLE qac_grants (
  principal_id TEXT NOT NULL REFERENCES qac_principals(id),
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), epoch INTEGER NOT NULL CHECK(epoch>0),
  expires_at INTEGER NOT NULL CHECK(expires_at>0),
  PRIMARY KEY(principal_id,institution_id,class_id,period_id),
  FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qac:statement
CREATE TABLE qac_versions (
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0), title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  stage TEXT NOT NULL CHECK(stage IN ('ef','em','eja')), topic TEXT NOT NULL CHECK(length(topic) BETWEEN 1 AND 64),
  difficulty TEXT NOT NULL CHECK(difficulty IN ('facil','media','dificil','avancada')),
  bncc TEXT NOT NULL CHECK(length(bncc) BETWEEN 1 AND 20),
  public_doc TEXT NOT NULL CHECK(length(public_doc) BETWEEN 2 AND 16000 AND json_valid(public_doc)),
  PRIMARY KEY(institution_id,class_id,period_id,id,revision),
  FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qac:statement
CREATE TABLE qac_live (
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, id TEXT NOT NULL,
  revision INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('active','pending','withdrawn')),
  PRIMARY KEY(institution_id,class_id,period_id,id),
  FOREIGN KEY(institution_id,class_id,period_id,id,revision) REFERENCES qac_versions(institution_id,class_id,period_id,id,revision)
) STRICT;
-- qac:statement
CREATE TABLE qac_terms (
  institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, id TEXT NOT NULL,
  revision INTEGER NOT NULL, term TEXT NOT NULL CHECK(length(term) BETWEEN 2 AND 32),
  PRIMARY KEY(institution_id,class_id,period_id,id,revision,term),
  FOREIGN KEY(institution_id,class_id,period_id,id,revision) REFERENCES qac_versions(institution_id,class_id,period_id,id,revision)
) STRICT;
-- qac:statement
CREATE INDEX qac_live_active ON qac_live(institution_id,class_id,period_id,state,id,revision);
-- qac:statement
CREATE INDEX qac_stage ON qac_versions(institution_id,class_id,period_id,stage,id,revision,topic,difficulty,bncc);
-- qac:statement
CREATE INDEX qac_topic ON qac_versions(institution_id,class_id,period_id,topic,id,revision,stage,difficulty,bncc);
-- qac:statement
CREATE INDEX qac_bncc ON qac_versions(institution_id,class_id,period_id,bncc,id,revision,stage,topic,difficulty);
-- qac:statement
CREATE INDEX qac_difficulty ON qac_versions(institution_id,class_id,period_id,difficulty,id,revision,stage,topic,bncc);
-- qac:statement
CREATE TRIGGER qac_frozen_revision_update BEFORE UPDATE ON qac_versions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
-- qac:statement
CREATE TRIGGER qac_frozen_revision_delete BEFORE DELETE ON qac_versions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
-- qac:statement
CREATE TRIGGER qac_frozen_revision_replace BEFORE INSERT ON qac_versions WHEN EXISTS (
 SELECT 1 FROM qac_versions v WHERE v.institution_id=NEW.institution_id AND v.class_id=NEW.class_id AND
   v.period_id=NEW.period_id AND v.id=NEW.id AND v.revision=NEW.revision
) BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
-- qac:statement
CREATE TRIGGER qac_frozen_live_key BEFORE UPDATE ON qac_live WHEN
 OLD.institution_id<>NEW.institution_id OR OLD.class_id<>NEW.class_id OR OLD.period_id<>NEW.period_id OR OLD.id<>NEW.id
 BEGIN SELECT RAISE(ABORT,'immutable publication key'); END;
-- qac:statement
CREATE TRIGGER qac_live_insert AFTER INSERT ON qac_live BEGIN
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id;
END;
-- qac:statement
CREATE TRIGGER qac_live_update AFTER UPDATE ON qac_live BEGIN
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id;
END;
-- qac:statement
CREATE TRIGGER qac_live_delete AFTER DELETE ON qac_live BEGIN
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=OLD.institution_id AND class_id=OLD.class_id AND period_id=OLD.period_id;
END;
-- qac:statement
CREATE TRIGGER qac_term_insert AFTER INSERT ON qac_terms BEGIN
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id;
END;
-- qac:statement
CREATE TRIGGER qac_term_delete AFTER DELETE ON qac_terms BEGIN
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=OLD.institution_id AND class_id=OLD.class_id AND period_id=OLD.period_id;
END;
-- qac:statement
CREATE TRIGGER qac_term_must_reindex BEFORE UPDATE ON qac_terms BEGIN SELECT RAISE(ABORT,'replace term explicitly'); END;
-- qac:statement
CREATE TRIGGER qac_principal_no_replace BEFORE INSERT ON qac_principals WHEN EXISTS (
 SELECT 1 FROM qac_principals p WHERE p.id=NEW.id OR (p.issuer=NEW.issuer AND p.subject=NEW.subject)
) BEGIN SELECT RAISE(ABORT,'replace authority explicitly'); END;
-- qac:statement
CREATE TRIGGER qac_principal_epoch BEFORE UPDATE ON qac_principals WHEN
 NEW.id<>OLD.id OR NEW.issuer<>OLD.issuer OR NEW.subject<>OLD.subject OR NEW.epoch<=OLD.epoch
 BEGIN SELECT RAISE(ABORT,'advance authority epoch'); END;
-- qac:statement
CREATE TRIGGER qac_grant_no_replace BEFORE INSERT ON qac_grants WHEN EXISTS (
 SELECT 1 FROM qac_grants g WHERE g.principal_id=NEW.principal_id AND g.institution_id=NEW.institution_id AND
  g.class_id=NEW.class_id AND g.period_id=NEW.period_id
) BEGIN SELECT RAISE(ABORT,'replace grant explicitly'); END;
-- qac:statement
CREATE TRIGGER qac_grant_epoch BEFORE UPDATE ON qac_grants WHEN NEW.principal_id<>OLD.principal_id OR
 NEW.institution_id<>OLD.institution_id OR NEW.class_id<>OLD.class_id OR NEW.period_id<>OLD.period_id OR NEW.epoch<=OLD.epoch
 BEGIN SELECT RAISE(ABORT,'advance grant epoch'); END;
-- qac:statement
CREATE TRIGGER qac_scope_no_replace BEFORE INSERT ON qac_scopes WHEN EXISTS (
 SELECT 1 FROM qac_scopes s WHERE s.institution_id=NEW.institution_id AND s.class_id=NEW.class_id AND s.period_id=NEW.period_id
) BEGIN SELECT RAISE(ABORT,'replace scope explicitly'); END;
-- qac:statement
CREATE TRIGGER qac_scope_generation BEFORE UPDATE ON qac_scopes WHEN NEW.institution_id<>OLD.institution_id OR
 NEW.class_id<>OLD.class_id OR NEW.period_id<>OLD.period_id OR NEW.generation<=OLD.generation
 BEGIN SELECT RAISE(ABORT,'advance scope generation'); END;
-- qac:statement
CREATE INDEX qac_global_revision_identity ON qac_versions(id,revision);
-- qac:statement
CREATE TRIGGER qac_same_ref_same_content BEFORE INSERT ON qac_versions WHEN EXISTS (
 SELECT 1 FROM qac_versions v WHERE v.id=NEW.id AND v.revision=NEW.revision AND
  (v.title<>NEW.title OR v.stage<>NEW.stage OR v.topic<>NEW.topic OR v.difficulty<>NEW.difficulty OR
   v.bncc<>NEW.bncc OR v.public_doc<>NEW.public_doc)
) BEGIN SELECT RAISE(ABORT,'conflicting immutable reference'); END;
