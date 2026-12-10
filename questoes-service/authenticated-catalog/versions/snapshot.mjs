import {scopeValues,deny} from '../authority.mjs';
import {digest} from '../editor/contract.mjs';
import {ELIGIBLE_CTES} from '../composer/eligibility-v2.mjs';
import {validateQuestion,stimulusRefs} from '../../../plataforma/salta-questoes/core/contract.mjs';
import {createSnapshot} from '../../../plataforma/salta-questoes/core/assembly.mjs';

const key='owner_id=? AND institution_id=? AND class_id=? AND period_id=?';
const proof=`EXISTS(SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const formats=new Set(['multiple_choice','discursive','right_wrong','true_false','short_text','numeric','text_production','multiple_answers','ordering','blanks','matching']);
const max=64000;
export const snapshotSql=(historical)=>`WITH draft AS MATERIALIZED (
   SELECT * FROM qcp_commits WHERE ${key} AND id=? ${historical?'AND version=?':''} AND ${proof}
    AND EXISTS(SELECT 1 FROM qac_scopes WHERE institution_id=? AND class_id=? AND period_id=? AND generation=?)
   ORDER BY version DESC LIMIT 1
 ), pins AS MATERIALIZED (
   SELECT d.owner_id,d.id AS draft_id,d.institution_id,d.class_id,d.period_id,CAST(k.key AS INTEGER) AS ord,
     json_extract(k.value,'$.slotId') AS slot_id,json_extract(k.value,'$.questionId') AS id,
     json_extract(k.value,'$.revision') AS revision,json_extract(k.value,'$.pointsMills') AS points,
     COALESCE(json_extract(k.value,'$.sourceKind'),'official') AS source
   FROM draft d,json_each(d.slots) k
 ), requested AS MATERIALIZED (
   SELECT DISTINCT institution_id,class_id,period_id,id,revision FROM pins WHERE source='official'
 ), ${ELIGIBLE_CTES}, checked AS MATERIALIZED (
 SELECT d.version,d.lane,d.slot_schema,d.fingerprint AS draft_fp,d.id AS draft_id,json_array_length(d.slots) AS count,
   k.ord,k.slot_id,k.id,k.revision,k.points,k.source,
   l.state AS current_state,l.revision AS current_revision,k1.attachment,
   e.seq,pub.digest,pub.id AS witness,pub.witness_available,
   CASE WHEN k.source='official' AND k1.attachment IS NOT NULL AND pub.witness_available=1 AND length(CAST(e.question AS BLOB))<=${max} THEN e.question
        WHEN k.source='authored' AND length(CAST(q.body AS BLOB))<=${max} THEN q.body END AS canonical,
   q.fingerprint AS authored_fp
 FROM draft d LEFT JOIN pins k ON 1=1
 LEFT JOIN qac_live l ON k.source='official' AND l.institution_id=k.institution_id AND l.class_id=k.class_id
   AND l.period_id=k.period_id AND l.id=k.id
 LEFT JOIN eligible_pins k1 ON k.source='official' AND k.id=k1.id AND k.revision=k1.revision
 LEFT JOIN qac_versions v ON l.state='active' AND l.revision=k.revision AND v.institution_id=k.institution_id
   AND v.class_id=k.class_id AND v.period_id=k.period_id AND v.id=k.id AND v.revision=k.revision
 LEFT JOIN qed_events e ON e.institution_id=v.institution_id AND e.class_id=v.class_id AND e.period_id=v.period_id
   AND e.item_id=v.id AND e.revision=v.revision AND e.affected_revision=v.revision AND e.action='publish'
   AND json_extract(e.projection,'$.publicDoc')=v.public_doc
 LEFT JOIN (SELECT a.*,1 AS witness_available FROM qed_witnesses a) pub
   ON pub.institution_id=e.institution_id AND pub.class_id=e.class_id AND pub.period_id=e.period_id
   AND pub.item_id=e.item_id AND pub.revision=e.revision AND pub.id=e.witness AND pub.digest=e.digest
 LEFT JOIN qpa_revisions q ON k.source='authored' AND q.owner_id=k.owner_id AND q.institution_id=k.institution_id
   AND q.class_id=k.class_id AND q.period_id=k.period_id AND q.draft_id=k.draft_id AND q.item_id=k.id AND q.revision=k.revision
 ORDER BY k.ord LIMIT 25)`;
export function snapshotBind(a,s,g,id,version=null){
 const now=Date.now(),sc=scopeValues(s);
 return [a.id,...sc,id,...(version===null?[]:[version]),a.id,a.epoch,now,...sc,g.epoch,now,...sc,g.generation];
}
async function rows(db,a,s,g,id,version){
 const {results}=await db.prepare(`${snapshotSql(version!==null)} SELECT * FROM checked ORDER BY ord`)
 .bind(...snapshotBind(a,s,g,id,version)).all();
 return results;
}
const sealNames=['draft_fp','lane','slot_schema','ord','slot_id','id','revision','points','source','current_state','current_revision',
 'attachment','seq','digest','witness','witness_available','authored_fp'];
export const sealSql='json_array('+sealNames.map(k=>'c.'+k).join(',')+')';
const witness=r=>[r.draft_fp,r.lane,r.slot_schema,r.ord,r.slot_id,r.id,r.revision,r.points,r.source,r.current_state,r.current_revision,
 r.attachment,r.seq,r.digest,r.witness,r.witness_available,r.authored_fp,r.canonical];
function usable(rs,version,{extended,mixed}){
 const h=rs[0];if(!h)deny(404,'draft_not_found');
 if(h.version!==version)deny(409,'version_draft_changed');
 if(h.lane===2&&!extended||h.slot_schema===2&&!mixed)deny(409,'version_lane_unavailable');
 if(h.count===0)deny(409,'version_empty_draft');
 if(h.count!==rs.length||rs.length>24||rs.some((r,i)=>r.ord!==i))deny(409,'version_snapshot_invalid');
}
export async function readSnapshot(db,a,s,g,id,version,features,{historical=false}={}){
 const selected=historical?version:null,rs=await rows(db,a,s,g,id,selected);usable(rs,version,features);
 const built=[],publications=[],seen=new Set();let bodySize=0;
 for(const r of rs){
  if(r.source==='official'){
   if(r.current_state!=='active'||r.current_revision!==r.revision)deny(409,'version_reference_unavailable');
   if(!r.attachment)deny(409,'version_format_unsupported');
   if(!r.witness_available)deny(409,'version_unattested');
  }else if(r.source!=='authored'||!features.mixed||!r.authored_fp)deny(409,'version_reference_unavailable');
  if(!r.canonical||(bodySize+=new TextEncoder().encode(r.canonical).length)>384000)deny(409,'version_snapshot_capacity');
  let q;
  try{q=validateQuestion(JSON.parse(r.canonical));}catch{deny(409,'version_snapshot_invalid');}
  if(q.id!==r.id||q.revision!==r.revision||q.state!=='draft')deny(409,'version_snapshot_invalid');
  if(!q.content.response||q.content.children||stimulusRefs(q).length||q.assets.length||q.content.interpretation||
    !formats.has(q.content.response.kind))deny(409,'version_format_unsupported');
  if(seen.has(r.source+'|'+q.id))deny(409,'version_duplicate_question');
  seen.add(r.source+'|'+q.id);
  if(r.source==='official'){
    if(q.scope!=='official'||await digest(q)!==r.digest)deny(409,'version_unattested');
    q={...q,state:'published'};publications.push({id:q.id,revision:q.revision,state:'active'});
  }else if(q.scope!=='assessment'||q.assessmentId!==id)deny(409,'version_snapshot_invalid');
  built.push({slotId:r.slot_id,pointsMilli:r.points,question:q});
 }
 let snapshot;
 try{snapshot=createSnapshot({actor:a,resource:{assessmentId:id,ownerId:a.id},assessmentId:id,revision:version,
  headerRevision:'salta-logical-preview-no-print',items:built,scoring:{mode:'individual'},publications});}
 catch(e){if(e?.message?.includes('objetivas-antes'))deny(409,'version_discursive_order');deny(409,'version_snapshot_invalid');}
 const pinned=JSON.stringify(rs.map(witness));
 return {snapshot,seal:rs.map(r=>sealNames.map(k=>r[k])),async finalCheck(){
   const again=await rows(db,a,s,g,id,selected);usable(again,version,features);
   if(JSON.stringify(again.map(witness))!==pinned)deny(409,'version_draft_changed');
 }};
}
