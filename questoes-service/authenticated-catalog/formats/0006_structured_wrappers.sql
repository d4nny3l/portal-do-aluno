-- Apply BOTH statements in one atomic D1 batch; adds the named structured v2 wrapper.
-- qfmt:statement
DROP TRIGGER qfmt_family_guard;
-- qfmt:statement
CREATE TRIGGER qfmt_family_guard BEFORE INSERT ON qed_events WHEN
 json_type(NEW.projection,'$.publicDoc') IS NOT 'text'
 OR json_type(json_extract(NEW.projection,'$.publicDoc'),'$.stem') IS NOT 'array'
 OR (json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IS NOT 'structured_question'
     AND json_extract(NEW.question,'$.content.response.kind') IS NOT json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind'))
 OR NOT COALESCE((
   json_type(json_extract(NEW.projection,'$.publicDoc'),'$.schema') IS NULL
   AND json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IN ('multiple_choice','discursive')
   AND json_type(json_extract(NEW.projection,'$.publicDoc'),'$.choices')='array'
   AND (SELECT count(*) FROM json_each(json_extract(NEW.projection,'$.publicDoc'))) = 3
 ) OR (
   json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.schema')='salta.questao.publica.v2'
   AND json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IN ('right_wrong','true_false','short_text','numeric','text_production','multiple_answers','ordering','blanks','matching','structured_question')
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

-- qfmt:statement
CREATE TRIGGER qfmt_structured_guard BEFORE INSERT ON qed_events WHEN
 json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind')='structured_question'
 AND NOT EXISTS(
 WITH wrapper(content,display,grouped,interpretation) AS (
   SELECT json_extract(NEW.question,'$.content'),
    json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.presentation'),
    json_type(NEW.question,'$.content.children')='array',
    (json_type(NEW.question,'$.content.interpretation')='array' OR EXISTS(
      SELECT 1 FROM json_each(NEW.question,'$.content.children') child WHERE json_type(child.value,'$.interpretation')='array')
    )
 )
 SELECT 1 FROM wrapper WHERE json_type(content,'$.stimulus') IS NULL
  AND json_type(display,'$.interpretation') IS json_type(content,'$.interpretation')
  AND json_extract(display,'$.wrappers') IS CASE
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
      WHERE json_type(c.value,'$.stimulus') IS NOT NULL OR json_type(c.value,'$.children') IS NOT NULL
       OR json_type(d.value,'$.children') IS NOT NULL OR json_type(d.value,'$.items') IS NOT NULL
       OR json_type(d.value,'$.stem') IS NOT 'array' OR json_type(d.value,'$.response.presentation') IS NOT 'object'
       OR json_extract(c.value,'$.id') IS NOT json_extract(d.value,'$.id')
       OR json_type(c.value,'$.interpretation') IS NOT json_type(d.value,'$.interpretation')
       OR json_extract(c.value,'$.response.kind') IS NOT json_extract(d.value,'$.response.kind')
     ))
    OR
    (json_type(content,'$.children') IS NULL AND json_type(display,'$.items') IS NULL
     AND json_extract(display,'$.form')='root_response' AND interpretation
     AND json_type(display,'$.response.presentation')='object'
     AND json_extract(content,'$.response.kind') IS json_extract(display,'$.response.kind'))
  )
 )
BEGIN SELECT RAISE(ABORT,'structured wrapper projection mismatch'); END;
