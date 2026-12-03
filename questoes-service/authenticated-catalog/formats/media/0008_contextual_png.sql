-- All statements must run as one transaction on the dedicated synthetic D1.
-- qmd:statement
CREATE TABLE qmd_switch(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL CHECK(enabled IN (0,1))) STRICT;
-- qmd:statement
INSERT INTO qmd_switch VALUES(1,0);
-- qmd:statement
CREATE TRIGGER qmd_switch_generation AFTER UPDATE ON qmd_switch WHEN OLD.enabled<>NEW.enabled BEGIN
 UPDATE qac_scopes SET generation=generation+1;
END;
-- qmd:statement
CREATE TABLE qmd_assignments(
 id TEXT PRIMARY KEY,institution_id TEXT NOT NULL,class_id TEXT NOT NULL,period_id TEXT NOT NULL,
 entity_kind TEXT NOT NULL CHECK(entity_kind IN ('question','stimulus')),entity_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),
 asset_id TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('in_assessment','solution_reserved')),
 content_digest TEXT NOT NULL CHECK(length(content_digest)=64),
 original_sha TEXT NOT NULL CHECK(length(original_sha)=64),derived_sha TEXT NOT NULL CHECK(length(derived_sha)=64 AND derived_sha<>original_sha),
 rights_digest TEXT NOT NULL CHECK(length(rights_digest)=64),evidence_digest TEXT NOT NULL CHECK(length(evidence_digest)=64),
 original_key TEXT NOT NULL UNIQUE CHECK(original_key='original/'||id||'/'||original_sha),derived_key TEXT NOT NULL UNIQUE CHECK(derived_key='derivative/'||id||'/'||derived_sha),
 width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 128),height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 128),
 byte_length INTEGER NOT NULL CHECK(byte_length BETWEEN 57 AND 131072),
 UNIQUE(institution_id,class_id,period_id,entity_kind,entity_id,revision,asset_id),
 FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qmd:statement
CREATE TABLE qmd_quarantine(assignment_id TEXT PRIMARY KEY REFERENCES qmd_assignments(id)) STRICT;
-- qmd:statement
CREATE VIEW qmd_live AS SELECT a.* FROM qmd_assignments a WHERE NOT EXISTS(SELECT 1 FROM qmd_quarantine q WHERE q.assignment_id=a.id);
-- qmd:statement
CREATE TRIGGER qmd_no_replace BEFORE INSERT ON qmd_assignments WHEN EXISTS(SELECT 1 FROM qmd_assignments a WHERE a.id=NEW.id OR
 (a.institution_id=NEW.institution_id AND a.class_id=NEW.class_id AND a.period_id=NEW.period_id AND a.entity_kind=NEW.entity_kind
 AND a.entity_id=NEW.entity_id AND a.revision=NEW.revision AND a.asset_id=NEW.asset_id))
 BEGIN SELECT RAISE(ABORT,'immutable contextual media'); END;
-- qmd:statement
CREATE TRIGGER qmd_assignment_no_update BEFORE UPDATE ON qmd_assignments BEGIN SELECT RAISE(ABORT,'immutable contextual media'); END;
-- qmd:statement
CREATE TRIGGER qmd_assignment_no_delete BEFORE DELETE ON qmd_assignments BEGIN SELECT RAISE(ABORT,'immutable contextual media'); END;
-- qmd:statement
CREATE TRIGGER qmd_quarantine_no_update BEFORE UPDATE ON qmd_quarantine BEGIN SELECT RAISE(ABORT,'immutable contextual media'); END;
-- qmd:statement
CREATE TRIGGER qmd_quarantine_no_delete BEFORE DELETE ON qmd_quarantine BEGIN SELECT RAISE(ABORT,'immutable contextual media'); END;
-- qmd:statement
CREATE TRIGGER qmd_quarantine_no_replace BEFORE INSERT ON qmd_quarantine WHEN EXISTS(SELECT 1 FROM qmd_quarantine WHERE assignment_id=NEW.assignment_id)
 BEGIN SELECT RAISE(ABORT,'already quarantined'); END;
-- qmd:statement
CREATE TRIGGER qmd_quarantine_generation AFTER INSERT ON qmd_quarantine BEGIN
 UPDATE qac_scopes SET generation=generation+1 WHERE EXISTS(SELECT 1 FROM qmd_assignments m WHERE m.id=NEW.assignment_id
 AND m.institution_id=qac_scopes.institution_id AND m.class_id=qac_scopes.class_id AND m.period_id=qac_scopes.period_id);
END;
-- qmd:statement
DROP TRIGGER qfmt_family_guard;
-- qmd:statement
CREATE TRIGGER qfmt_family_guard BEFORE INSERT ON qed_events WHEN
 json_type(NEW.projection,'$.publicDoc') IS NOT 'text'
 OR json_type(json_extract(NEW.projection,'$.publicDoc'),'$.stem') IS NOT 'array'
 OR (json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') NOT IN ('structured_question','media_question')
     AND json_extract(NEW.question,'$.content.response.kind') IS NOT json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind'))
 OR NOT COALESCE((
   json_type(json_extract(NEW.projection,'$.publicDoc'),'$.schema') IS NULL
   AND json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IN ('multiple_choice','discursive')
   AND json_type(json_extract(NEW.projection,'$.publicDoc'),'$.choices')='array'
   AND (SELECT count(*) FROM json_each(json_extract(NEW.projection,'$.publicDoc'))) = 3
 ) OR (
   json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.schema')='salta.questao.publica.v2'
   AND json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IN ('right_wrong','true_false','short_text','numeric','text_production','multiple_answers','ordering','blanks','matching','structured_question','media_question')
   AND json_type(json_extract(NEW.projection,'$.publicDoc'),'$.presentation')='object'
   AND (SELECT count(*) FROM json_each(json_extract(NEW.projection,'$.publicDoc'))) = 4
 ),0)
 OR EXISTS (
   SELECT 1 FROM qed_events e WHERE e.institution_id=NEW.institution_id AND e.class_id=NEW.class_id
   AND e.period_id=NEW.period_id AND e.item_id=NEW.item_id
   AND json_extract(json_extract(e.projection,'$.publicDoc'),'$.schema')
     IS NOT json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.schema')
 )
BEGIN SELECT RAISE(ABORT,'immutable editorial projection family'); END;


-- qmd:statement
DROP TRIGGER qfmt_structured_guard;
-- qmd:statement
CREATE TRIGGER qfmt_structured_guard BEFORE INSERT ON qed_events WHEN
 json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind')IN ('structured_question','media_question')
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
    WHEN grouped THEN '["items"]' WHEN interpretation THEN '["text_interpretation"]' WHEN json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind')='media_question' THEN '[]' ELSE '-'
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
     AND json_extract(display,'$.form')='root_response' AND (interpretation OR has_stimulus OR json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind')='media_question')
     AND json_type(display,'$.response.presentation')='object'
     AND json_extract(content,'$.response.kind') IS json_extract(display,'$.response.kind'))
  )
 )
BEGIN SELECT RAISE(ABORT,'structured wrapper projection mismatch'); END;


-- qmd:statement
CREATE TRIGGER qmd_stimulus_guard BEFORE INSERT ON qst_events WHEN NEW.action<>'withdraw' AND json_array_length(NEW.canonical,'$.assets')>0
 AND (NOT EXISTS(SELECT 1 FROM qmd_switch WHERE enabled=1) OR (NEW.action='publish' AND NOT ( EXISTS(SELECT 1 FROM qmd_switch WHERE enabled=1) AND
 (SELECT count(*) FROM json_each(NEW.canonical,'$.assets'))=(SELECT count(*) FROM qmd_live m WHERE m.institution_id=NEW.institution_id AND m.class_id=NEW.class_id
  AND m.period_id=NEW.period_id AND m.entity_kind='stimulus' AND m.entity_id=NEW.stimulus_id AND m.revision=NEW.revision AND m.content_digest=NEW.digest)
 AND NOT EXISTS(SELECT 1 FROM json_each(NEW.canonical,'$.assets') AS a WHERE NOT EXISTS(
  SELECT 1 FROM qmd_live m WHERE m.institution_id=NEW.institution_id AND m.class_id=NEW.class_id AND m.period_id=NEW.period_id
  AND m.entity_kind='stimulus' AND m.entity_id=NEW.stimulus_id AND m.revision=NEW.revision AND m.content_digest=NEW.digest
  AND m.asset_id=json_extract(a.value,'$.id') AND m.derived_sha=json_extract(a.value,'$.sha256') AND m.role=CASE
   WHEN EXISTS(SELECT 1 FROM json_tree(NEW.canonical,'$.body') im WHERE im.type='object'
    AND json_extract(im.value,'$.kind')='image' AND json_extract(im.value,'$.assetId')=m.asset_id)
   THEN 'in_assessment' ELSE 'solution_reserved' END)))))
 BEGIN SELECT RAISE(ABORT,'stimulus media context not verified'); END;
-- qmd:statement
CREATE TRIGGER qmd_question_guard BEFORE INSERT ON qed_events WHEN NEW.action<>'withdraw' AND (
  (json_array_length(NEW.question,'$.assets')>0 AND (
    NOT EXISTS(SELECT 1 FROM qmd_switch WHERE enabled=1)
    OR json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IS NOT 'media_question'
    OR (NEW.action IN ('review','publish') AND NOT ( EXISTS(SELECT 1 FROM qmd_switch WHERE enabled=1) AND
 (SELECT count(*) FROM json_each(NEW.question,'$.assets'))=(SELECT count(*) FROM qmd_live m WHERE m.institution_id=NEW.institution_id AND m.class_id=NEW.class_id
  AND m.period_id=NEW.period_id AND m.entity_kind='question' AND m.entity_id=NEW.item_id AND m.revision=NEW.revision AND m.content_digest=NEW.digest)
 AND NOT EXISTS(SELECT 1 FROM json_each(NEW.question,'$.assets') AS a WHERE NOT EXISTS(
  SELECT 1 FROM qmd_live m WHERE m.institution_id=NEW.institution_id AND m.class_id=NEW.class_id AND m.period_id=NEW.period_id
  AND m.entity_kind='question' AND m.entity_id=NEW.item_id AND m.revision=NEW.revision AND m.content_digest=NEW.digest
  AND m.asset_id=json_extract(a.value,'$.id') AND m.derived_sha=json_extract(a.value,'$.sha256') AND m.role=CASE
   WHEN EXISTS(SELECT 1 FROM json_tree(NEW.question,'$.content.stem') im WHERE im.type='object'
    AND json_extract(im.value,'$.kind')='image' AND json_extract(im.value,'$.assetId')=m.asset_id)
   THEN 'in_assessment' ELSE 'solution_reserved' END))))))
  OR (NEW.action IN ('review','publish') AND EXISTS (
    WITH refs(id,rev) AS (
     SELECT json_extract(NEW.question,'$.content.stimulus.id'),json_extract(NEW.question,'$.content.stimulus.revision') WHERE json_type(NEW.question,'$.content.stimulus')='object'
     UNION SELECT json_extract(c.value,'$.stimulus.id'),json_extract(c.value,'$.stimulus.revision') FROM json_each(NEW.question,'$.content.children') c WHERE json_type(c.value,'$.stimulus')='object'
    )
    SELECT 1 FROM refs JOIN qst_current s ON s.stimulus_id=refs.id AND s.revision=refs.rev
    WHERE s.institution_id=NEW.institution_id AND s.class_id=NEW.class_id AND s.period_id=NEW.period_id
    AND EXISTS(SELECT 1 FROM json_each(s.public_body) im WHERE im.value->>'kind'='image' AND (
     NOT EXISTS(SELECT 1 FROM qmd_switch WHERE enabled=1) OR NOT EXISTS(
      SELECT 1 FROM qmd_live m WHERE m.institution_id=s.institution_id AND m.class_id=s.class_id AND m.period_id=s.period_id
      AND m.entity_kind='stimulus' AND m.entity_id=s.stimulus_id AND m.revision=s.revision AND m.content_digest=s.digest
      AND m.role='in_assessment' AND m.asset_id=im.value->>'assetId'
    )))
  ))
)
BEGIN SELECT RAISE(ABORT,'question media context not verified'); END;
