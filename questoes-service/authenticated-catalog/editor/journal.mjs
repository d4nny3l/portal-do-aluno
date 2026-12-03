import {scopeValues} from '../authority.mjs';

const scoped='institution_id=? AND class_id=? AND period_id=?';
const gate=`EXISTS(SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='owner' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.enabled=1 AND g.epoch=? AND g.expires_at>?)`;
const proof=(a,s,g)=>[a.id,a.epoch,Date.now(),...scopeValues(s),g.epoch,Date.now()];
const receiptSQL=`SELECT item_id,seq,action,request_id,affected_revision,fingerprint FROM qed_events WHERE ${scoped} AND request_id=? AND ${gate}`;
export const receipt=(db,a,s,g,k)=>db.prepare(receiptSQL).bind(...scopeValues(s),k,...proof(a,s,g)).first();
export function current(db,a,s,g,id){
 const k=[...scopeValues(s),id];
 return db.prepare(`SELECT e.*, (SELECT action||':'||affected_revision FROM qed_events WHERE ${scoped} AND item_id=? AND action IN ('publish','withdraw') ORDER BY seq DESC LIMIT 1) AS pointer
 FROM qed_events e WHERE ${scoped} AND e.item_id=? AND ${gate} ORDER BY seq DESC LIMIT 1`).bind(...k,...k,...proof(a,s,g)).first();
}
export async function append(db,a,s,g,c,e){
 const k=scopeValues(s);
 const first=db.prepare(`INSERT INTO qed_events(institution_id,class_id,period_id,item_id,seq,revision,action,affected_revision,actor_id,request_id,fingerprint,digest,witness,question,projection,terms)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${gate}
 AND COALESCE((SELECT MAX(seq) FROM qed_events WHERE ${scoped} AND item_id=?),0)=?
 AND NOT EXISTS(SELECT 1 FROM qed_events WHERE ${scoped} AND request_id=?)
 AND (?<>0 OR (SELECT COUNT(*) FROM qed_events WHERE ${scoped} AND seq=1)<50)
 AND (SELECT CASE l.state WHEN 'active' THEN 'publish:'||l.revision WHEN 'withdrawn' THEN 'withdraw:'||l.revision ELSE 'unavailable' END
      FROM qac_live l WHERE ${scoped} AND id=?) IS ?
 AND (? IS NULL OR EXISTS(SELECT 1 FROM qed_witnesses WHERE id=? AND ${scoped} AND item_id=? AND revision=? AND digest=?
  AND authority='salta-synthetic-rights-fixture-v1'))`).bind(
 ...k,c.id,c.expectedVersion+1,e.revision,e.action,e.affected,a.id,c.requestId,e.fingerprint,e.digest,e.witness,e.question,e.projection,e.terms,
 ...proof(a,s,g),...k,c.id,c.expectedVersion,...k,c.requestId,c.expectedVersion,...k,...k,c.id,e.pointer,
 e.witness,e.witness,...k,c.id,e.revision,e.digest);
 const last=db.prepare(receiptSQL).bind(...k,c.requestId,...proof(a,s,g));
 const [,r]=await db.batch([first,last]);return r.results[0]??null;
}
