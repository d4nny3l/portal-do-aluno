import {scopeValues,deny} from '../authority.mjs';
const key='teacher=? AND institution_id=? AND class_id=? AND period_id=?';
const auth=`EXISTS (SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=? AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)`;
const tuple=(a,s)=>[a.id,...scopeValues(s)];
function proof(a,s,g,now){return [a.id,a.epoch,now,...scopeValues(s),g.epoch,now];}
export async function enabled(env,db){
 if(env.QUESTOES_TEACHER_REFERENCES_ENABLED!=='true'||!db?.batch)return false;
 const res=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE name IN ('qrf_events','qrf_entries','qrf_collections','qrf_page','qrf_apply','qrf_no_replace','qrf_no_update','qrf_no_delete')").first();
 return res?.n===8;
}
const stateSQL=`SELECT COALESCE(MAX(seq),0) AS version FROM qrf_events WHERE ${key}`;
const receiptSQL=`SELECT seq,request_id,fingerprint FROM qrf_events WHERE ${key} AND request_id=? AND ${auth}`;
export function receipt(db,a,s,g,id){
 return db.prepare(receiptSQL).bind(...tuple(a,s),id,...proof(a,s,g,Date.now())).first();
}
export async function list(db,a,s,g,collection,before,version){
 const base=tuple(a,s),guard=proof(a,s,g,Date.now());
 const [v,folders,entries]=await db.batch([
  db.prepare(stateSQL).bind(...base),
  db.prepare(`SELECT id,title FROM qrf_collections WHERE ${key} AND ${auth} ORDER BY title_key,id LIMIT 25`).bind(...base,...guard),
  db.prepare(`SELECT e.question_id AS id,e.revision,e.added_seq AS seq,e.added_at AS addedAt,
   EXISTS(SELECT 1 FROM qac_live l WHERE l.institution_id=e.institution_id AND l.class_id=e.class_id AND l.period_id=e.period_id
   AND l.id=e.question_id AND l.revision=e.revision AND l.state='active') AS current
   FROM qrf_entries e INDEXED BY qrf_page WHERE ${key} AND collection_id=? AND added_seq<? AND ${auth} ORDER BY added_seq DESC LIMIT 11`)
    .bind(...base,collection,before,...guard)
 ]);
 const latest=v.results[0].version;
 if(version!==null&&version!==latest)deny(409,'references_changed');
 if(folders.results.length>24)deny(503,'references_unavailable');
 if(collection!=='favorites'&&!folders.results.some(f=>f.id===collection))deny(404,'collection_not_found');
 const rows=entries.results.slice(0,10);
 return {version:latest,collections:folders.results,
  entries:rows.map(({seq,current,...r})=>({...r,availability:current===1?'verify':'unavailable'})),
  next:entries.results.length>10?rows.at(-1).seq:null};
}
export async function append(db,a,s,g,c){
 const base=tuple(a,s),now=Date.now(),guard=proof(a,s,g,now);
 let predicate,args;
 const folder=`EXISTS(SELECT 1 FROM qrf_collections WHERE ${key} AND id=?)`;
 const pinExists=`EXISTS(SELECT 1 FROM qrf_entries WHERE ${key} AND collection_id=? AND question_id=? AND revision=?)`;
 if(c.op==='create'){
   predicate=`NOT ${folder} AND (SELECT COUNT(*) FROM qrf_collections WHERE ${key})<24 AND NOT EXISTS(SELECT 1 FROM qrf_collections WHERE ${key} AND title_key=?)`;
   args=[...base,c.collection,...base,...base,c.titleKey];
 }else if(c.op==='rename'){
   predicate=`EXISTS(SELECT 1 FROM qrf_collections WHERE ${key} AND id=? AND title<>?) AND NOT EXISTS(SELECT 1 FROM qrf_collections WHERE ${key} AND title_key=? AND id<>?)`;
   args=[...base,c.collection,c.title,...base,c.titleKey,c.collection];
 }else if(c.op==='remove'){
   predicate=pinExists;args=[...base,c.collection,c.pin.id,c.pin.revision];
 }else{
   // The same D1 generation covers active question changes, dependent stimulus publication and known media quarantine/switch events.
   predicate=`(?='favorites' OR ${folder}) AND NOT ${pinExists}
    AND (SELECT COUNT(*) FROM qrf_entries WHERE ${key} AND collection_id=?)<40
    AND EXISTS(SELECT 1 FROM qac_scopes WHERE institution_id=? AND class_id=? AND period_id=? AND generation=?)
    AND EXISTS(SELECT 1 FROM qac_live WHERE institution_id=? AND class_id=? AND period_id=? AND id=? AND revision=? AND state='active')`;
   args=[c.collection,...base,c.collection,...base,c.collection,c.pin.id,c.pin.revision,...base,c.collection,...scopeValues(s),g.generation,
    ...scopeValues(s),c.pin.id,c.pin.revision];
 }
 const put=db.prepare(`INSERT INTO qrf_events SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${auth}
  AND (${stateSQL})=? AND ?<4096 AND NOT EXISTS(SELECT 1 FROM qrf_events WHERE ${key} AND request_id=?) AND (${predicate})`)
  .bind(...base,c.expectedVersion+1,c.requestId,c.fingerprint,c.op,c.collection,c.title,c.titleKey,c.pin?.id??null,c.pin?.revision??null,now,
   ...guard,...base,c.expectedVersion,c.expectedVersion,...base,c.requestId,...args);
 const [,r,state]=await db.batch([put,db.prepare(receiptSQL).bind(...base,c.requestId,...guard),db.prepare(stateSQL).bind(...base)]);
 return {receipt:r.results[0],version:state.results[0].version};
}

export async function membership(db,a,s,g,collection,pin){
 const base=tuple(a,s),guard=proof(a,s,g,Date.now());
 const row=await db.prepare(`SELECT COALESCE(MAX(CASE WHEN collection_id='favorites' THEN 1 ELSE 0 END),0) AS favorite,
 COALESCE(MAX(CASE WHEN collection_id=? THEN 1 ELSE 0 END),0) AS selected FROM qrf_entries
 WHERE ${key} AND collection_id IN ('favorites',?) AND question_id=? AND revision=? AND ${auth}`)
 .bind(collection,...base,collection,pin.id,pin.revision,...guard).first();
 return {favorite:row?.favorite===1,selected:row?.selected===1};
}
