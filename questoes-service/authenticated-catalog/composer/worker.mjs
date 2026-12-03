import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,assertSameActor,authorizedScope} from '../authority.mjs';
import {latest,append,eligibility} from './journal.mjs';
import {hasLanes} from './eligibility-v2.mjs';
import {hasRecovery,recoveryOn,listDrafts} from './draft-list.mjs';

const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie',
 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const qid=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const integer=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
function exactOrigin(value){try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value;}catch{return false;}}
async function body(request){
 if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json'||!request.body)deny(400,'invalid_draft');
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let count=0,raw='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;
   if(count>24000){await reader.cancel();deny(413,'draft_too_large');}raw+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(raw+decoder.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'invalid_draft');}
 finally{reader.releaseLock();}
}
async function mutation(request,create,extended){
 const x=await body(request);
 if(!shape(x,['id','requestId','expectedVersion','title','slots',...(extended?['upgrade']:[])])||
  (extended&&typeof x.upgrade!=='boolean')||
  typeof x.id!=='string'||!uuid.test(x.id)||typeof x.requestId!=='string'||!uuid.test(x.requestId)||
  !integer(x.expectedVersion,create?0:1,create?0:499)||typeof x.title!=='string'||!Array.isArray(x.slots)||
  x.slots.length>24||(create&&x.slots.length))deny(400,'invalid_draft');
 const title=x.title.normalize('NFC').trim();
 if(!title.length||[...title].length>120||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(title))deny(400,'invalid_draft');
 const seen=new Set();
 const ordered=x.slots.map(o=>{
   if(!shape(o,['slotId','questionId','revision','pointsMills'])||
      typeof o.slotId!=='string'||!uuid.test(o.slotId)||seen.has(o.slotId)||typeof o.questionId!=='string'||!qid.test(o.questionId)||
      !integer(o.revision,1,2147483647)||!integer(o.pointsMills,1,1000000))deny(400,'invalid_slot');
   seen.add(o.slotId);
   return {slotId:o.slotId,questionId:o.questionId,revision:o.revision,pointsMills:o.pointsMills};
 });
 const slots=JSON.stringify(ordered);
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([x.id,x.expectedVersion,title,slots,...(extended?['composer-v2',x.upgrade]:[])])));
 return {id:x.id,requestId:x.requestId,expectedVersion:x.expectedVersion,title,slots,upgrade:extended&&x.upgrade,
   fingerprint:[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')};
}
async function handle(request,env){
 const url=new URL(request.url),extended=url.pathname.startsWith('/questoes/v2/composer/'),prefix=extended?'/questoes/v2/composer/':'/questoes/v1/composer/';
 const route=url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length):'';
 if(!(extended?['save','autosave','draft','eligible']:['create','save','autosave','draft','list']).includes(route))deny(404,'not_found');
 if(env.QUESTOES_COMPOSER_ENABLED!=='true'||!exactOrigin(env.QUESTOES_ADMITTED_ORIGIN)||
    !env.QUESTOES_AUTH?.fetch||!env.QUESTOES_CATALOG_DB?.batch)deny(503,'composer_disabled');
 if(url.protocol!=='https:'||request.headers.get('Origin')!==env.QUESTOES_ADMITTED_ORIGIN)deny(403,'origin_denied');
 const reading=route==='draft'||route==='eligible'||route==='list';
 if(request.method!==(reading?'GET':'POST'))deny(405,'method_denied');
 const allowed=new Set(route==='list'?[...scopeNames,'q','sort','cursor']:reading?[...scopeNames,'id',...(route==='eligible'?['revision']:[])]:scopeNames),params=url.searchParams;
 if(url.search.length>1000||(route!=='list'&&[...params].length!==allowed.size)||[...params].some(([k,v])=>!allowed.delete(k)||!v))deny(400,'invalid_query');
 const scope=scopeFrom(params), cookie=cookieFrom(request),db=env.QUESTOES_CATALOG_DB;
 const actor=await authenticate(env,cookie);
 if(actor.role!=='teacher')deny(403,'teacher_required');
 const grant=await authorizedScope(db,actor,scope);
 const migrated=await hasLanes(db);
 if(extended&&(!migrated||env.QUESTOES_COMPOSER_V2_ENABLED!=='true'))deny(503,'composer_v2_disabled');
 const fresh=async()=>{
   const current=await authenticate(env,cookie);assertSameActor(actor,current);
   const live=await authorizedScope(db,current,scope);
   if(live.epoch!==grant.epoch||live.expires_at!==grant.expires_at)deny(403,'authority_changed');
 };
 if(route==='list'||route==='autosave'){
   if(!migrated||!await recoveryOn(env,db))deny(503,'draft_recovery_disabled');
   if(route==='list')return reply(await listDrafts(env,db,cookie,actor,scope,grant,params,env.QUESTOES_COMPOSER_V2_ENABLED==='true',fresh));
 }
 if(route==='eligible'){
   const id=params.get('id'),value=params.get('revision'),revision=Number(value);
   if(!qid.test(id)||!/^\d+$/u.test(value)||!integer(revision,1,2147483647)||String(revision)!==value)deny(400,'invalid_pin');
   await fresh();return reply({attachment:await eligibility(db,actor,scope,grant,id,revision)});
 }
 if(reading){
   const id=params.get('id');if(!uuid.test(id))deny(400,'invalid_draft');
   await fresh();
   const row=await latest(db,actor,scope,grant,id,{migrated,extended});
   if(!row)deny(404,'draft_not_found');
   if(row.slot_schema===2)deny(409,'draft_requires_authored');
   if(!extended&&row.lane===2)deny(409,'draft_requires_v2');
   const active=JSON.parse(row.availability);
   const slots=JSON.parse(row.slots).map(slot=>({...slot,availability:active[slot.slotId]===1?'active':'unavailable'}));
   return reply({draft:{id,version:row.version,title:row.title,slots,...(extended?{lane:row.lane}:{} )}});
 }
 const command=await mutation(request,route==='create',extended);
 if(route==='autosave'&&command.upgrade)deny(400,'upgrade_requires_confirmation');
 const savedAt=await hasRecovery(db)?Date.now():null;
 await fresh();
 const lane=extended?2:1,from=extended&&!command.upgrade?2:1;
 const result=await append(db,actor,scope,grant,command,{migrated,lane,from,upgrade:command.upgrade,savedAt});
 // If logout or entitlement loss overlaps commit, never return a receipt to the now-denied session.
 await fresh();
 if(result.receipt){
   if(result.receipt.slot_schema!==1||result.receipt.lane!==lane||result.receipt.fingerprint!==command.fingerprint)deny(409,'request_conflict');
   return reply({receipt:{id:result.receipt.id,version:result.receipt.version,requestId:result.receipt.request_id}});
 }
 if(route!=='create'&&!result.version)deny(404,'draft_not_found');
 if(result.slotSchema===2)deny(409,'draft_requires_authored');
 if(!extended&&result.lane===2)deny(409,'draft_requires_v2');
 if(result.version!==command.expectedVersion||result.lane!==from)deny(409,'version_conflict');
 deny(409,route==='create'?'draft_capacity':'inactive_reference');
}
export default {async fetch(request,env){
 try{return await handle(request,env);}catch(e){
   if(e instanceof CatalogFault)return reply({error:e.code},e.status);
   return reply({error:'composer_unavailable'},503);
 }
}};
