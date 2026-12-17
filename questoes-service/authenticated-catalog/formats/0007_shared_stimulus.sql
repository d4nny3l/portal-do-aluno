-- Apply all statements in ONE atomic batch, on the dedicated synthetic D1 only.
-- qstim:statement
CREATE TABLE qst_approvals(
 id TEXT PRIMARY KEY,institution_id TEXT NOT NULL,class_id TEXT NOT NULL,period_id TEXT NOT NULL,
 stimulus_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 digest TEXT NOT NULL CHECK(length(digest)=64),authority TEXT NOT NULL CHECK(authority='salta-synthetic-stimulus-v1'),
 FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qstim:statement
CREATE TABLE qst_events(
 institution_id TEXT NOT NULL,class_id TEXT NOT NULL,period_id TEXT NOT NULL,stimulus_id TEXT NOT NULL,
 seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 100),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 action TEXT NOT NULL CHECK(action IN ('draft','publish','withdraw')),affected_revision INTEGER NOT NULL CHECK(affected_revision BETWEEN 1 AND 100),
 actor_id TEXT NOT NULL REFERENCES qac_principals(id),request_id TEXT NOT NULL,fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 digest TEXT NOT NULL CHECK(length(digest)=64),approval TEXT REFERENCES qst_approvals(id),
 canonical TEXT NOT NULL CHECK(json_valid(canonical) AND length(canonical)<=24000),
 public_body TEXT NOT NULL CHECK(json_type(public_body)='array' AND length(public_body)<=16000),
 PRIMARY KEY(institution_id,class_id,period_id,stimulus_id,seq),
 UNIQUE(institution_id,class_id,period_id,request_id),
 FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qstim:statement
CREATE TABLE qst_live(
 institution_id TEXT NOT NULL,class_id TEXT NOT NULL,period_id TEXT NOT NULL,stimulus_id TEXT NOT NULL,
 revision INTEGER NOT NULL,published_seq INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('active','withdrawn')),
 PRIMARY KEY(institution_id,class_id,period_id,stimulus_id),
 FOREIGN KEY(institution_id,class_id,period_id,stimulus_id,published_seq) REFERENCES qst_events(institution_id,class_id,period_id,stimulus_id,seq)
) STRICT;
-- qstim:statement
CREATE VIEW qst_current AS SELECT l.institution_id,l.class_id,l.period_id,l.stimulus_id,l.revision,e.digest,e.public_body
 FROM qst_live l JOIN qst_events e ON e.institution_id=l.institution_id AND e.class_id=l.class_id AND e.period_id=l.period_id
 AND e.stimulus_id=l.stimulus_id AND e.seq=l.published_seq AND e.revision=l.revision AND e.action='publish'
 WHERE l.state='active';
-- qstim:statement
CREATE TABLE qst_question_members(
 witness_id TEXT NOT NULL REFERENCES qed_witnesses(id),
 stimulus_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 PRIMARY KEY(witness_id,stimulus_id,revision)
) STRICT;
-- qstim:statement
CREATE TRIGGER qst_event_no_replace BEFORE INSERT ON qst_events WHEN EXISTS(
 SELECT 1 FROM qst_events e WHERE e.institution_id=NEW.institution_id AND e.class_id=NEW.class_id AND e.period_id=NEW.period_id
 AND ((e.stimulus_id=NEW.stimulus_id AND e.seq=NEW.seq) OR e.request_id=NEW.request_id)
) BEGIN SELECT RAISE(ABORT,'immutable stimulus event'); END;
-- qstim:statement
CREATE TRIGGER qst_approval_no_replace BEFORE INSERT ON qst_approvals WHEN EXISTS(SELECT 1 FROM qst_approvals WHERE id=NEW.id)
 BEGIN SELECT RAISE(ABORT,'immutable stimulus approval'); END;
-- qstim:statement
CREATE TRIGGER qst_member_no_replace BEFORE INSERT ON qst_question_members WHEN EXISTS(
 SELECT 1 FROM qst_question_members WHERE witness_id=NEW.witness_id AND stimulus_id=NEW.stimulus_id AND revision=NEW.revision
) BEGIN SELECT RAISE(ABORT,'immutable composite approval'); END;
-- qstim:statement
CREATE TRIGGER qst_member_no_late BEFORE INSERT ON qst_question_members WHEN EXISTS(
 SELECT 1 FROM qed_events e WHERE e.witness=NEW.witness_id AND e.action IN ('review','publish')
) BEGIN SELECT RAISE(ABORT,'sealed composite approval'); END;
-- qstim:statement
CREATE TRIGGER qst_event_no_update BEFORE UPDATE ON qst_events BEGIN SELECT RAISE(ABORT,'immutable stimulus evidence'); END;
-- qstim:statement
CREATE TRIGGER qst_event_no_delete BEFORE DELETE ON qst_events BEGIN SELECT RAISE(ABORT,'immutable stimulus evidence'); END;
-- qstim:statement
CREATE TRIGGER qst_approval_no_update BEFORE UPDATE ON qst_approvals BEGIN SELECT RAISE(ABORT,'immutable stimulus evidence'); END;
-- qstim:statement
CREATE TRIGGER qst_approval_no_delete BEFORE DELETE ON qst_approvals BEGIN SELECT RAISE(ABORT,'immutable stimulus evidence'); END;
-- qstim:statement
CREATE TRIGGER qst_member_no_update BEFORE UPDATE ON qst_question_members BEGIN SELECT RAISE(ABORT,'immutable stimulus evidence'); END;
-- qstim:statement
CREATE TRIGGER qst_member_no_delete BEFORE DELETE ON qst_question_members BEGIN SELECT RAISE(ABORT,'immutable stimulus evidence'); END;
-- qstim:statement
CREATE TRIGGER qst_publish AFTER INSERT ON qst_events WHEN NEW.action='publish' BEGIN
 INSERT INTO qst_live VALUES(NEW.institution_id,NEW.class_id,NEW.period_id,NEW.stimulus_id,NEW.revision,NEW.seq,'active')
 ON CONFLICT(institution_id,class_id,period_id,stimulus_id) DO UPDATE SET revision=excluded.revision,published_seq=excluded.published_seq,state='active';
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id;
END;
-- qstim:statement
CREATE TRIGGER qst_withdraw AFTER INSERT ON qst_events WHEN NEW.action='withdraw' BEGIN
 UPDATE qst_live SET state='withdrawn' WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id
 AND stimulus_id=NEW.stimulus_id AND revision=NEW.affected_revision AND state='active';
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'stimulus pointer changed') END;
 UPDATE qac_scopes SET generation=generation+1 WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id;
END;
-- qstim:statement
DROP TRIGGER qfmt_structured_guard;
-- qstim:statement
CREATE TRIGGER qfmt_structured_guard BEFORE INSERT ON qed_events WHEN
 json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind')='structured_question'
 AND NOT EXISTS(
 WITH wrapper(content,display,grouped,interpretation,has_stimulus) AS (
   SELECT json_extract(NEW.question,'$.content'),
    json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.presentation'),
    json_type(NEW.question,'$.content.children')='array',
    (json_type(NEW.question,'$.content.interpretation')='array' OR EXISTS(
      SELECT 1 FROM json_each(NEW.question,'$.content.children') child WHERE json_type(child.value,'$.interpretation')='array')
    ),
    (json_type(NEW.question,'$.content.stimulus') IS 'object' OR EXISTS(
      SELECT 1 FROM json_each(NEW.question,'$.content.children') child WHERE json_type(child.value,'$.stimulus')='object'))
 )
 SELECT 1 FROM wrapper WHERE json_type(content,'$.stimulus') IS json_type(display,'$.stimulus')
  AND json_extract(content,'$.stimulus.id') IS json_extract(display,'$.stimulus.id')
  AND json_extract(content,'$.stimulus.revision') IS json_extract(display,'$.stimulus.revision')
  AND json_type(display,'$.interpretation') IS json_type(content,'$.interpretation')
  AND json_extract(display,'$.wrappers') IS CASE
    WHEN grouped AND interpretation AND has_stimulus THEN '["text_interpretation","items","shared_stimulus"]'
    WHEN grouped AND has_stimulus THEN '["items","shared_stimulus"]'
    WHEN interpretation AND has_stimulus THEN '["text_interpretation","shared_stimulus"]'
    WHEN has_stimulus THEN '["shared_stimulus"]'
    WHEN grouped AND interpretation THEN '["text_interpretation","items"]'
    WHEN grouped THEN '["items"]' WHEN interpretation THEN '["text_interpretation"]' ELSE '-'
  END
  AND (
    (grouped AND json_extract(display,'$.form')='ordered_items'
     AND json_type(content,'$.response') IS NULL AND json_type(display,'$.response') IS NULL
     AND json_type(display,'$.items')='array' AND json_array_length(display,'$.items')=json_array_length(content,'$.children')
     AND json_array_length(display,'$.items') BETWEEN 1 AND 32
     AND NOT EXISTS(
      SELECT 1 FROM json_each(content,'$.children') c LEFT JOIN json_each(display,'$.items') d ON c.key=d.key
      WHERE json_type(c.value,'$.stimulus') IS NOT json_type(d.value,'$.stimulus')
       OR json_extract(c.value,'$.stimulus.id') IS NOT json_extract(d.value,'$.stimulus.id')
       OR json_extract(c.value,'$.stimulus.revision') IS NOT json_extract(d.value,'$.stimulus.revision') OR json_type(c.value,'$.children') IS NOT NULL
       OR json_type(d.value,'$.children') IS NOT NULL OR json_type(d.value,'$.items') IS NOT NULL
       OR json_type(d.value,'$.stem') IS NOT 'array' OR json_type(d.value,'$.response.presentation') IS NOT 'object'
       OR json_extract(c.value,'$.id') IS NOT json_extract(d.value,'$.id')
       OR json_type(c.value,'$.interpretation') IS NOT json_type(d.value,'$.interpretation')
       OR json_extract(c.value,'$.response.kind') IS NOT json_extract(d.value,'$.response.kind')
     ))
    OR
    (json_type(content,'$.children') IS NULL AND json_type(display,'$.items') IS NULL
     AND json_extract(display,'$.form')='root_response' AND (interpretation OR has_stimulus)
     AND json_type(display,'$.response.presentation')='object'
     AND json_extract(content,'$.response.kind') IS json_extract(display,'$.response.kind'))
  )
 )
BEGIN SELECT RAISE(ABORT,'structured wrapper projection mismatch'); END;

-- qstim:statement
CREATE TRIGGER qst_question_guard BEFORE INSERT ON qed_events WHEN NEW.action IN ('review','publish')
 AND NOT EXISTS (
 WITH refs(id,rev) AS (
   SELECT json_extract(NEW.question,'$.content.stimulus.id'),json_extract(NEW.question,'$.content.stimulus.revision')
    WHERE json_type(NEW.question,'$.content.stimulus')='object'
   UNION
   SELECT json_extract(child.value,'$.stimulus.id'),json_extract(child.value,'$.stimulus.revision')
    FROM json_each(NEW.question,'$.content.children') child WHERE json_type(child.value,'$.stimulus')='object'
 )
 SELECT 1 WHERE
  (SELECT count(*) FROM refs)=(SELECT count(*) FROM qst_question_members WHERE witness_id=NEW.witness)
  AND NOT EXISTS(
   SELECT 1 FROM refs WHERE NOT EXISTS(
    SELECT 1 FROM qst_question_members m JOIN qst_current s ON s.stimulus_id=m.stimulus_id AND s.revision=m.revision AND s.digest=m.digest
    WHERE m.witness_id=NEW.witness AND m.stimulus_id=refs.id AND m.revision=refs.rev AND
     s.institution_id=NEW.institution_id AND s.class_id=NEW.class_id AND s.period_id=NEW.period_id
   )
  )
 )
BEGIN SELECT RAISE(ABORT,'exact active stimulus witness required'); END;
