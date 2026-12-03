import {scopeValues} from '../authority.mjs';
const key='owner_id=? AND institution_id=? AND class_id=? AND period_id=?';
const auth=`EXISTS(SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const tuple=(a,s)=>[a.id,...scopeValues(s)];
function proof(a,s,g,now){return [a.id,a.epoch,now,...scopeValues(s),g.epoch,now];}
const newest=`SELECT version FROM qcp_commits WHERE ${key} AND id=? ORDER BY version DESC LIMIT 1`;
const receipt=`SELECT draft_id,draft_version,item_id,revision,request_id,fingerprint FROM qpa_revisions
 WHERE ${key} AND draft_id=? AND request_id=? AND ${auth}`;
export function listAuthored(db,a,s,g,draftId){
 const base=tuple(a,s);
 return db.prepare(`SELECT item_id AS id,revision,json_extract(body,'$.title') AS title,json_extract(body,'$.content.response.kind') AS kind
 FROM qpa_revisions r WHERE ${key} AND draft_id=? AND ${auth} AND revision=(
 SELECT MAX(x.revision) FROM qpa_revisions x WHERE x.owner_id=r.owner_id AND x.institution_id=r.institution_id
 AND x.class_id=r.class_id AND x.period_id=r.period_id AND x.draft_id=r.draft_id AND x.item_id=r.item_id)
 ORDER BY id LIMIT 25`).bind(...base,draftId,...proof(a,s,g,Date.now())).all();
}
export function getAuthored(db,a,s,g,draftId,id,revision){
 return db.prepare(`SELECT body FROM qpa_revisions WHERE ${key} AND draft_id=? AND item_id=? AND revision=? AND ${auth}`)
 .bind(...tuple(a,s),draftId,id,revision,...proof(a,s,g,Date.now())).first();
}
export function getAuthorReceipt(db,a,s,g,draftId,requestId){
 return db.prepare(receipt).bind(...tuple(a,s),draftId,requestId,...proof(a,s,g,Date.now())).first();
}
export async function writeAuthored(db,a,s,g,c){
 const base=tuple(a,s),now=Date.now(),pr=proof(a,s,g,now);
 const put=db.prepare(`INSERT INTO qpa_revisions SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${auth}
 AND (${newest})=? AND NOT EXISTS(SELECT 1 FROM qpa_revisions WHERE ${key} AND draft_id=? AND request_id=?)
 AND COALESCE((SELECT MAX(revision) FROM qpa_revisions WHERE ${key} AND draft_id=? AND item_id=?),0)=?
 AND (?<>0 OR (SELECT COUNT(*) FROM qpa_revisions WHERE ${key} AND draft_id=? AND revision=1)<24)`)
 .bind(...base,c.draftId,c.expectedDraftVersion,c.itemId,c.expectedRevision+1,c.requestId,c.fingerprint,c.persisted,now,
 ...pr,...base,c.draftId,c.expectedDraftVersion,...base,c.draftId,c.requestId,...base,c.draftId,c.itemId,c.expectedRevision,
 c.expectedRevision,...base,c.draftId);
 const [,r,head]=await db.batch([put,db.prepare(receipt).bind(...base,c.draftId,c.requestId,...pr),db.prepare(newest).bind(...base,c.draftId)]);
 return {receipt:r.results[0],version:head.results[0]?.version};
}

export async function authoredLabels(db,a,s,g,draftId,slots){
 const result=await db.prepare(`SELECT json_extract(slot.value,'$.slotId') AS slotId,json_extract(r.body,'$.title') AS label
 FROM json_each(?) slot JOIN qpa_revisions r ON r.item_id=json_extract(slot.value,'$.questionId') AND r.revision=json_extract(slot.value,'$.revision')
 WHERE ${key} AND r.draft_id=? AND json_extract(slot.value,'$.sourceKind')='authored' AND ${auth}`)
 .bind(slots,...tuple(a,s),draftId,...proof(a,s,g,Date.now())).all();
 return new Map(result.results.map(r=>[r.slotId,r.label]));
}
