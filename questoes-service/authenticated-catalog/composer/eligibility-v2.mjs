// Private derived capability. Caller never chooses the predicate or submits source content.
import {V1_KIND_SQL} from '../queries.mjs';
const KINDS="'right_wrong','true_false','short_text','numeric','text_production','multiple_answers','ordering','blanks','matching'";
export const LEGACY=V1_KIND_SQL;
export const PLAIN_V2=`(json_extract(v.public_doc,'$.schema')='salta.questao.publica.v2'
 AND json_extract(v.public_doc,'$.kind') IN (${KINDS})
 AND json_type(v.public_doc,'$.stem')='array' AND json_array_length(v.public_doc,'$.stem') BETWEEN 1 AND 20
 AND json_type(v.public_doc,'$.presentation')='object'
 AND (SELECT COUNT(*) FROM json_each(v.public_doc))=4
 AND NOT EXISTS (SELECT 1 FROM json_each(v.public_doc,'$.stem') n
  WHERE COALESCE(json_extract(n.value,'$.kind'),'') NOT IN ('text','math'))
)`;
export const ELIGIBLE_CTES=`
 live_pins AS MATERIALIZED (
   SELECT DISTINCT v.institution_id,v.class_id,v.period_id,v.id,v.revision,v.public_doc
   FROM requested pin JOIN qac_live l ON l.institution_id=pin.institution_id AND l.class_id=pin.class_id
    AND l.period_id=pin.period_id AND l.id=pin.id AND l.revision=pin.revision AND l.state='active'
   JOIN qac_versions v USING(institution_id,class_id,period_id,id,revision)
 ),
 shaped AS MATERIALIZED (
   SELECT v.*, CASE WHEN ${LEGACY} THEN 'legacy' WHEN ${PLAIN_V2} THEN 'text-v2' END AS attachment FROM live_pins v
 ),
 eligible_pins AS MATERIALIZED (
   SELECT v.id,v.revision,v.attachment FROM shaped v WHERE v.attachment='legacy'
   UNION ALL
   SELECT v.id,v.revision,v.attachment FROM shaped v
   JOIN qed_events e ON e.institution_id=v.institution_id AND e.class_id=v.class_id AND e.period_id=v.period_id
    AND e.item_id=v.id AND e.revision=v.revision AND e.affected_revision=v.revision AND e.action='publish'
   JOIN qed_witnesses w ON w.id=e.witness AND w.institution_id=e.institution_id AND w.class_id=e.class_id
    AND w.period_id=e.period_id AND w.item_id=e.item_id AND w.revision=e.revision AND w.digest=e.digest
   WHERE v.attachment='text-v2' AND json_extract(e.projection,'$.publicDoc')=v.public_doc
 )`;
export async function hasLanes(db){
 // D1 may hide internal schema introspection. The new column and trigger are installed as one batch.
 try{await db.prepare('SELECT lane FROM qcp_commits LIMIT 0').all();return true;}
 catch(error){if(/no such column:\s*lane\b/iu.test(String(error)))return false;throw error;}
}
