import {scopeValues} from '../authority.mjs';
import {LEGACY,PLAIN_V2} from './eligibility-v2.mjs';
const pins=(rule)=>`EXISTS (SELECT 1 FROM qac_versions v WHERE v.institution_id=l.institution_id AND v.class_id=l.class_id AND v.period_id=l.period_id AND v.id=l.id AND v.revision=l.revision AND ${rule})`;
const compatible=pins(LEGACY);
const plain=pins(PLAIN_V2);
const both=pins('('+LEGACY+' OR '+PLAIN_V2+')');

const key='owner_id=? AND institution_id=? AND class_id=? AND period_id=?';
const authority=`EXISTS (SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const tuple=(a,s)=>[a.id,...scopeValues(s)];
function proof(a,s,g){
 const now=Date.now();return [a.id,a.epoch,now,...scopeValues(s),g.epoch,now];
}
export async function latest(db,a,s,g,id,{migrated=false,extended=false}={}){
 return db.prepare(`SELECT id,version,title,slots,${migrated?'lane':'1 AS lane'},
   (SELECT json_group_object(json_extract(slot.value,'$.slotId'),EXISTS(
     SELECT 1 FROM qac_live l WHERE l.institution_id=d.institution_id AND l.class_id=d.class_id AND l.period_id=d.period_id
       AND l.id=json_extract(slot.value,'$.questionId') AND l.revision=json_extract(slot.value,'$.revision') AND l.state='active' AND ${extended?both:compatible}
   )) FROM json_each(d.slots) AS slot) AS availability
   FROM qcp_commits d WHERE ${key} AND id=? AND ${authority} ORDER BY version DESC LIMIT 1`)
   .bind(...tuple(a,s),id,...proof(a,s,g)).first();
}
export async function append(db,a,s,g,x,{migrated=false,lane=1,from=1,upgrade=false}={}){
 const base=tuple(a,s);
 // Auth and catalog rows share this SQLite transaction. No stale catalog reads authorize a write.
 const insert=db.prepare(`INSERT INTO qcp_commits(owner_id,institution_id,class_id,period_id,id,version,request_id,fingerprint,title,slots${migrated?',lane':''})
 SELECT ?,?,?,?,?,?,?,?,?,?${migrated?',?':''} WHERE ${authority}
 AND NOT EXISTS(SELECT 1 FROM qcp_commits WHERE ${key} AND request_id=?)
 AND COALESCE((SELECT MAX(version) FROM qcp_commits WHERE ${key} AND id=?),0)=?
 ${migrated?`AND COALESCE((SELECT lane FROM qcp_commits WHERE ${key} AND id=? ORDER BY version DESC LIMIT 1),1)=?`:''}
 AND (?<>0 OR (SELECT COUNT(*) FROM qcp_commits WHERE ${key} AND version=1)<100)
 AND NOT EXISTS(
 SELECT 1 FROM json_each(?) as slot
 WHERE NOT EXISTS(SELECT 1 FROM qac_live l WHERE l.institution_id=? AND l.class_id=? AND l.period_id=?
  AND l.id=json_extract(slot.value,'$.questionId') AND l.revision=json_extract(slot.value,'$.revision') AND l.state='active' AND ${lane===2?both:compatible})
 )
 ${upgrade?`AND EXISTS (SELECT 1 FROM json_each(?) slot JOIN qac_live l ON l.institution_id=? AND l.class_id=? AND l.period_id=?
 AND l.id=json_extract(slot.value,'$.questionId') AND l.revision=json_extract(slot.value,'$.revision') AND l.state='active' AND ${plain})`:''}`).bind(...base,x.id,x.expectedVersion+1,x.requestId,x.fingerprint,x.title,x.slots,...(migrated?[lane]:[]),...proof(a,s,g),
 ...base,x.requestId,...base,x.id,x.expectedVersion,...(migrated?[...base,x.id,from]:[]),x.expectedVersion,...base,x.slots,...scopeValues(s),...(upgrade?[x.slots,...scopeValues(s)]:[]));
 const receipt=db.prepare(`SELECT id,version,request_id,fingerprint,${migrated?'lane':'1 AS lane'} FROM qcp_commits WHERE ${key} AND request_id=? AND ${authority}`)
   .bind(...base,x.requestId,...proof(a,s,g));
 const current=db.prepare(`SELECT version,${migrated?'lane':'1 AS lane'} FROM qcp_commits WHERE ${key} AND id=? AND ${authority} ORDER BY version DESC LIMIT 1`)
   .bind(...base,x.id,...proof(a,s,g));
 const [,r,c]=await db.batch([insert,receipt,current]);
 return {receipt:r.results[0],version:c.results[0]?.version??0,lane:c.results[0]?.lane??1};
}

export async function eligibility(db,a,s,g,id,revision){
 const row=await db.prepare(`SELECT CASE WHEN ${compatible} THEN 'legacy' WHEN ${plain} THEN 'text-v2' END AS attachment
 FROM qac_live l WHERE l.institution_id=? AND l.class_id=? AND l.period_id=? AND l.id=? AND l.revision=? AND l.state='active'
 AND ${authority}`).bind(...scopeValues(s),id,revision,...proof(a,s,g)).first();
 return row?.attachment??null;
}
