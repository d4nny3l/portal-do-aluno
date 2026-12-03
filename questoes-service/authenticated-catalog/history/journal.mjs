import {scopeValues} from '../authority.mjs';
import {ELIGIBLE_CTES} from '../composer/eligibility-v2.mjs';
import {TECHNICAL} from './contract.mjs';
const key='owner_id=? AND institution_id=? AND class_id=? AND period_id=?';
const proof=`EXISTS (SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const scopeKey=(a,s)=>[a.id,...scopeValues(s)];
const check=(a,s,g,now)=>[a.id,a.epoch,now,...scopeValues(s),g.epoch,now];
export async function historyRows(db,a,s,g,id,before){
 const {results}=await db.prepare(`SELECT version,title,lane,slot_schema,saved_at,json_array_length(slots) AS count,fingerprint
 FROM qcp_commits WHERE ${key} AND id=? AND version<? AND ${proof} ORDER BY version DESC LIMIT 11`)
 .bind(...scopeKey(a,s),id,before,...check(a,s,g,Date.now())).all();
 return results;
}
const CANDIDATE=`WITH source AS MATERIALIZED (
  SELECT * FROM qcp_commits WHERE ${key} AND id=? AND version=? AND slot_schema=1 AND lane=? AND fingerprint<>?
 ), requested AS MATERIALIZED (
  SELECT d.institution_id,d.class_id,d.period_id,json_extract(slot.value,'$.questionId') AS id,json_extract(slot.value,'$.revision') AS revision
  FROM source d,json_each(d.slots) slot
 ), ${ELIGIBLE_CTES}, verified AS MATERIALIZED (
  SELECT s.id,s.revision,p.attachment
  FROM requested s JOIN eligible_pins p ON p.id=s.id AND p.revision=s.revision
  JOIN qac_versions v ON v.institution_id=s.institution_id AND v.class_id=s.class_id AND v.period_id=s.period_id AND v.id=s.id AND v.revision=s.revision
  JOIN qed_events e ON e.institution_id=v.institution_id AND e.class_id=v.class_id AND e.period_id=v.period_id
    AND e.item_id=v.id AND e.revision=v.revision AND e.affected_revision=v.revision AND e.action='publish'
  JOIN qed_witnesses w ON w.id=e.witness AND w.institution_id=e.institution_id AND w.class_id=e.class_id
    AND w.period_id=e.period_id AND w.item_id=e.item_id AND w.revision=e.revision AND w.digest=e.digest
  WHERE json_extract(e.projection,'$.publicDoc')=v.public_doc
 )`;
const WITNESSED=`NOT EXISTS(SELECT 1 FROM requested r WHERE NOT EXISTS(SELECT 1 FROM verified v WHERE v.id=r.id AND v.revision=r.revision
    AND (source.lane=2 OR v.attachment='legacy')))`;
export async function cloneReady(db,a,s,g,id,version,lane){
 const now=Date.now();
 const row=await db.prepare(`${CANDIDATE} SELECT ${WITNESSED} AS ready FROM source WHERE ${proof}
 AND EXISTS (SELECT 1 FROM qac_scopes WHERE institution_id=? AND class_id=? AND period_id=? AND generation=?)`)
 .bind(...scopeKey(a,s),id,version,lane,TECHNICAL,...check(a,s,g,now),...scopeValues(s),g.generation).first();
 return row?.ready===1;
}
export async function cloneAtomic(db,a,s,g,x,lane){
 const now=Date.now(),sk=scopeKey(a,s);
 // A single ordered INSERT with ABORT semantics. If row two is rejected, row one rolls back too.
 // Eligibility, exact editorial witness, current pointer, source version and no existing target are one SQLite statement.
 const stmt=db.prepare(`${CANDIDATE}, approved AS MATERIALIZED (
  SELECT * FROM source WHERE ${proof}
   AND EXISTS (SELECT 1 FROM qac_scopes s WHERE s.institution_id=? AND s.class_id=? AND s.period_id=? AND s.generation=?)
   AND NOT EXISTS(SELECT 1 FROM qcp_commits WHERE ${key} AND (id=? OR request_id IN (?,?)))
   AND (SELECT COUNT(*) FROM qcp_commits WHERE ${key} AND version=1)<100
   AND ${WITNESSED}
 ), step(n) AS (VALUES(1),(2))
 INSERT INTO qcp_commits(owner_id,institution_id,class_id,period_id,id,version,request_id,fingerprint,title,slots,lane,saved_at,slot_schema)
 SELECT owner_id,institution_id,class_id,period_id,?,n,
 CASE WHEN n<approved.lane THEN ? ELSE ? END,CASE WHEN n<approved.lane THEN ? ELSE ? END,?,
 CASE WHEN n<approved.lane THEN '[]' ELSE approved.slots END,n,?,1
 FROM approved CROSS JOIN step WHERE n<=approved.lane ORDER BY n`);
 return stmt.bind(...sk,x.sourceId,x.sourceVersion,lane,TECHNICAL,...check(a,s,g,now),
 ...scopeValues(s),g.generation,...sk,x.id,x.requestId,x.bootstrapId,...sk,x.id,x.bootstrapId,x.requestId,TECHNICAL,x.fingerprint,x.title,now).run();
}
