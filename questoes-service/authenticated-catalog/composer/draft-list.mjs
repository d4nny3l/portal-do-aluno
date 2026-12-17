import {deny,scopeValues} from '../authority.mjs';
import {configuredCursorSecret,cursorRead,cursorWrite} from '../queries.mjs';
const clean=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');
const titleOrder=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
const orderId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const encoder=new TextEncoder();
async function hash(x){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(x)))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export async function hasRecovery(db){
 try{await db.prepare('SELECT saved_at FROM qcp_commits INDEXED BY qcp_recovery_roots WHERE version=1 LIMIT 0').all();return true;}
 catch(e){if(/no such (?:column:\s*saved_at|index:\s*qcp_recovery_roots)\b/iu.test(String(e)))return false;throw e;}
}
export async function recoveryOn(env,db){
 return env.QUESTOES_DRAFT_RECOVERY_ENABLED==='true'&&configuredCursorSecret(env.QUESTOES_CURSOR_SIGNING_SECRET)&&await hasRecovery(db);
}
// Pin the scoped root index and use the existing PK to pull one current revision per root. The
// existing create cap guarantees <=100 roots; bounded guard rejects an unexpected larger scope.
export const METADATA_SQL=`WITH roots AS MATERIALIZED (
 SELECT r.id FROM qcp_commits r INDEXED BY qcp_recovery_roots
 WHERE r.owner_id=? AND r.institution_id=? AND r.class_id=? AND r.period_id=? AND r.version=1
 AND EXISTS(SELECT 1 FROM qac_principals p JOIN qac_grants g ON g.principal_id=p.id
 WHERE p.id=r.owner_id AND p.epoch=? AND p.role='teacher' AND p.enabled=1 AND p.expires_at>?
 AND g.institution_id=r.institution_id AND g.class_id=r.class_id AND g.period_id=r.period_id
 AND g.epoch=? AND g.enabled=1 AND g.expires_at>?) LIMIT 101
 ), heads AS MATERIALIZED (
 SELECT d.id,d.version,d.title,d.saved_at AS updatedAt,json_array_length(d.slots) AS itemCount,d.lane
 FROM roots r JOIN qcp_commits d ON d.owner_id=? AND d.institution_id=? AND d.class_id=? AND d.period_id=? AND d.id=r.id
 AND d.version=(SELECT h.version FROM qcp_commits h WHERE h.owner_id=d.owner_id AND h.institution_id=d.institution_id
  AND h.class_id=d.class_id AND h.period_id=d.period_id AND h.id=r.id ORDER BY h.version DESC LIMIT 1)
 ) SELECT id,version,title,updatedAt,itemCount,lane FROM heads`;
export async function listDrafts(env,db,cookie,actor,scope,grant,params,extended,fresh){
 const value=params.get('q')??'',sort=params.get('sort')??'recent',cursor=params.get('cursor');
 if(value.length>100||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)||!['recent','title'].includes(sort))deny(400,'invalid_draft_query');
 const query=clean(value.normalize('NFC').trim()),key=env.QUESTOES_CURSOR_SIGNING_SECRET,tuple=[actor.id,...scopeValues(scope)];
 const context=await hash(JSON.stringify(['qcp-drafts-v1',await hash(cookie),tuple,actor.epoch,grant.epoch,extended,query,sort]));
 const at=Date.now();
 await fresh();
 const {results}=await db.prepare(METADATA_SQL).bind(...tuple,actor.epoch,at,grant.epoch,at,...tuple).all();
 if(results.length>100)deny(503,'draft_list_unavailable');
 const rows=results.filter(r=>(extended||r.lane===1)&&clean(r.title).includes(query)).sort(sort==='title'?
  ((a,b)=>titleOrder.compare(a.title,b.title)||orderId(a,b)):
  ((a,b)=>(b.updatedAt??0)-(a.updatedAt??0)||orderId(a,b)));
 const binding=await hash(JSON.stringify([context,rows.map(r=>[r.id,r.version])]));
 let offset=0;
 if(cursor!==null){
   offset=Number(await cursorRead(key,cursor,binding));
   if(!Number.isInteger(offset)||offset<10||offset>=rows.length||offset%10)deny(400,'invalid_draft_cursor');
 }
 const next=offset+10;
 const data={items:rows.slice(offset,next).map(({lane,...r})=>({...r,status:'draft'})),
  cursor:next<rows.length?await cursorWrite(key,String(next),binding):null};
 await fresh();
 return data;
}
