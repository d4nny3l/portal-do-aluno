-- Synthetic adopted catalog D1 only. Existing rows/IDs/bytes are never rewritten.
-- qfmt:statement
CREATE TRIGGER qfmt_family_guard BEFORE INSERT ON qed_events WHEN
 json_type(NEW.projection,'$.publicDoc') IS NOT 'text'
 OR json_type(json_extract(NEW.projection,'$.publicDoc'),'$.stem') IS NOT 'array'
 OR json_extract(NEW.question,'$.content.response.kind') IS NOT json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind')
 OR NOT COALESCE((
   json_type(json_extract(NEW.projection,'$.publicDoc'),'$.schema') IS NULL
   AND json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IN ('multiple_choice','discursive')
   AND json_type(json_extract(NEW.projection,'$.publicDoc'),'$.choices')='array'
   AND (SELECT count(*) FROM json_each(json_extract(NEW.projection,'$.publicDoc'))) = 3
 ) OR (
   json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.schema')='salta.questao.publica.v2'
   AND json_extract(json_extract(NEW.projection,'$.publicDoc'),'$.kind') IN ('right_wrong','true_false','short_text','numeric','text_production')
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
CREATE TABLE qfmt_meta(capability TEXT PRIMARY KEY CHECK(capability='salta-questions-format-family-v2')) STRICT;
-- qfmt:statement
INSERT INTO qfmt_meta VALUES('salta-questions-format-family-v2');
