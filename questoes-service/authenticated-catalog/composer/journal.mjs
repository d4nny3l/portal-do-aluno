import {scopeValues} from '../authority.mjs';
import {V1_KIND_SQL} from '../queries.mjs';
const compatible=`EXISTS (SELECT 1 FROM qac_versions v WHERE v.institution_id=l.institution_id AND v.class_id=l.class_id AND v.period_id=l.period_id AND v.id=l.id AND v.revision=l.revision AND ${V1_KIND_SQL})`;

const key='owner_id=? AND institution_id=? AND class_id=? AND period_id=?';
const authority=`EXISTS (SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const tuple=(a,s)=>[a.id,...scopeValues(s)];
function proof(a,s,g){
 const now=Date.now();return [a.id,a.epoch,now,...scopeValues(s),g.epoch,now];
}
export async function latest(db,a,s,g,id){
 return db.prepare(`SELECT id,version,title,slots,
   (SELECT json_group_object(json_extract(slot.value,'$.slotId'),EXISTS(
     SELECT 1 FROM qac_live l WHERE l.institution_id=d.institution_id AND l.class_id=d.class_id AND l.period_id=d.period_id
       AND l.id=json_extract(slot.value,'$.questionId') AND l.revision=json_extract(slot.value,'$.revision') AND l.state='active' AND ${compatible}
   )) FROM json_each(d.slots) AS slot) AS availability
   FROM qcp_commits d WHERE ${key} AND id=? AND ${authority} ORDER BY version DESC LIMIT 1`)
   .bind(...tuple(a,s),id,...proof(a,s,g)).first();
}
export async function append(db,a,s,g,x){
 const base=tuple(a,s);
 // Auth and catalog rows share this SQLite transaction. No stale catalog reads authorize a write.
 const insert=db.prepare(`INSERT INTO qcp_commits(owner_id,institution_id,class_id,period_id,id,version,request_id,fingerprint,title,slots)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${authority}
 AND NOT EXISTS(SELECT 1 FROM qcp_commits WHERE ${key} AND request_id=?)
 AND COALESCE((SELECT MAX(version) FROM qcp_commits WHERE ${key} AND id=?),0)=?
 AND (?<>0 OR (SELECT COUNT(*) FROM qcp_commits WHERE ${key} AND version=1)<100)
 AND NOT EXISTS(
 SELECT 1 FROM json_each(?) as slot
 WHERE NOT EXISTS(SELECT 1 FROM qac_live l WHERE l.institution_id=? AND l.class_id=? AND l.period_id=?
  AND l.id=json_extract(slot.value,'$.questionId') AND l.revision=json_extract(slot.value,'$.revision') AND l.state='active' AND ${compatible})
 )`).bind(...base,x.id,x.expectedVersion+1,x.requestId,x.fingerprint,x.title,x.slots,...proof(a,s,g),
 ...base,x.requestId,...base,x.id,x.expectedVersion,x.expectedVersion,...base,x.slots,...scopeValues(s));
 const receipt=db.prepare(`SELECT id,version,request_id,fingerprint FROM qcp_commits WHERE ${key} AND request_id=? AND ${authority}`)
   .bind(...base,x.requestId,...proof(a,s,g));
 const current=db.prepare(`SELECT version FROM qcp_commits WHERE ${key} AND id=? AND ${authority} ORDER BY version DESC LIMIT 1`)
   .bind(...base,x.id,...proof(a,s,g));
 const [,r,c]=await db.batch([insert,receipt,current]);
 return {receipt:r.results[0],version:c.results[0]?.version??0};
}
