import {CatalogFault,authenticate,authorizedScope,assertSameActor,deny,cookieFrom,scopeFrom,scopeNames} from '../authority.mjs';
import {hasLanes} from '../composer/eligibility-v2.mjs';
import {hasMixed,latest,readReceipt} from '../composer/journal.mjs';
import {hasRecovery} from '../composer/draft-list.mjs';
import {enabled as authoringOn} from '../authoring/worker.mjs';
import {TECHNICAL,uuid,number,cloneCommand} from './contract.mjs';
import {historyRows,cloneReady,cloneAtomic} from './journal.mjs';
const prefix='/questoes/v1/history/';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie',
 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
export const enabled=async(env,db)=>env.QUESTOES_HISTORY_ENABLED==='true'&&env.QUESTOES_COMPOSER_ENABLED==='true'&&!!db?.batch&&await hasLanes(db)&&await hasRecovery(db)&&await hasMixed(db);
function summary(row,extended,mixed){
 const technical=row.fingerprint===TECHNICAL&&row.version===1&&row.lane===1&&row.count===0;
 const permitted=(row.lane===1||extended)&&(row.slot_schema===1||mixed);
 return {version:row.version,...(permitted?{title:row.title,count:row.count}:{}),savedAt:technical?null:row.saved_at??null,
  kind:technical?'technical':'recorded',lane:row.lane,available:permitted,
  ...(technical?{reason:'technical'}:!permitted?{reason:'unavailable'}:row.slot_schema===2?{reason:'mixed'}:{})};
}
async function handle(req,env){
 const u=new URL(req.url),route=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['list','version','clone'].includes(route))deny(404,'not_found');
 if(u.protocol!=='https:'||u.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==u.origin)deny(403,'origin_denied');
 if(req.method!==(route==='clone'?'POST':'GET'))deny(405,'method_denied');
 const required=[...scopeNames,...(route==='clone'?[]:route==='version'?['id','version']:['id'])];
 const allowed=new Set([...required,...(route==='list'?['before']:[])]);
 const params=u.searchParams;
 if(u.search.length>800||[...params].some(([k,v])=>!v||!allowed.delete(k))||required.some(k=>!params.has(k)))deny(400,'invalid_query');
 const db=env.QUESTOES_CATALOG_DB,cookie=cookieFrom(req);
 if(!await enabled(env,db)||!env.QUESTOES_AUTH?.fetch)deny(503,'history_disabled');
 const scope=scopeFrom(params),actor=await authenticate(env,cookie);
 if(actor.role!=='teacher')deny(403,'teacher_required');
 const grant=await authorizedScope(db,actor,scope);
 const extended=env.QUESTOES_COMPOSER_V2_ENABLED==='true',mixed=await authoringOn(env,db);
 const fresh=async(catalog=false)=>{
  const a=await authenticate(env,cookie);assertSameActor(actor,a);
  const g=await authorizedScope(db,a,scope);
  if(g.epoch!==grant.epoch||g.expires_at!==grant.expires_at)deny(403,'authority_changed');
  if(catalog&&g.generation!==grant.generation)deny(409,'history_catalog_changed');
 };
 if(route==='clone'){
  const x=await cloneCommand(req),lane=x.consentV2?2:1;
  if(lane===2&&!extended)deny(409,'draft_requires_v2');
  const receipt=async()=>{const row=await readReceipt(db,actor,scope,grant,x.requestId,{migrated:true});await fresh();
   if(!row)return null;
   if(row.fingerprint!==x.fingerprint||row.slot_schema!==1||row.lane!==lane||row.version!==lane||row.id!==x.id)deny(409,'history_clone_conflict');
   return reply({receipt:{id:row.id,version:row.version,requestId:row.request_id},lane});
  };
  const replay=await receipt();if(replay)return replay;
  const rows=await historyRows(db,actor,scope,grant,x.sourceId,x.sourceVersion+1);
  const source=rows.find(v=>v.version===x.sourceVersion);
  await fresh(true);
  if(!source)deny(404,'draft_version_not_found');
  if(source.slot_schema===2)deny(409,'history_mixed_clone_unavailable');
  if(source.fingerprint===TECHNICAL)deny(409,'history_technical_version');
  if(source.lane!==lane)deny(409,'history_clone_confirmation');
  await cloneAtomic(db,actor,scope,grant,x,lane);
  const committed=await receipt();if(committed)return committed;
  await fresh(true);deny(409,'history_clone_unavailable');
 }
 const id=params.get('id');if(!uuid.test(id))deny(400,'invalid_history_draft');
 if(route==='list'){
  const before=params.has('before')?number(params.get('before'),501):501;
  const rows=await historyRows(db,actor,scope,grant,id,before);
  await fresh();
  if(!rows.length&&before===501)deny(404,'draft_not_found');
  return reply({versions:rows.slice(0,10).map(row=>summary(row,extended,mixed)),next:rows.length===11?rows[9].version:null});
 }
 const version=number(params.get('version'),500),rows=await historyRows(db,actor,scope,grant,id,version+1);
 const row=rows.find(v=>v.version===version);
 if(!row){await fresh();deny(404,'draft_version_not_found');}
 const meta=summary(row,extended,mixed);
 if(!meta.available||meta.kind==='technical'){await fresh();return reply({version:meta});}
 const exact=await latest(db,actor,scope,grant,id,{migrated:true,extended,mixed,exactVersion:version});
 if(!exact||exact.version!==version||exact.slot_schema!==row.slot_schema||exact.lane!==row.lane)deny(409,'history_version_unavailable');
 const availability=JSON.parse(exact.availability),slots=JSON.parse(exact.slots).map((s,i)=>({
  ordinal:i+1,sourceKind:s.sourceKind??'official',pointsMills:s.pointsMills,availability:availability[s.slotId]===1?'active':'unavailable',
  ...(availability[s.slotId]===1?{id:s.questionId,revision:s.revision}:{})
 }));
 if(row.slot_schema===1){
  meta.canClone=slots.every(s=>s.availability==='active')&&await cloneReady(db,actor,scope,grant,id,version,row.lane);
  if(!meta.canClone)meta.reason=slots.some(s=>s.availability==='unavailable')?'inactive':'unattested';
 }
 await fresh(true);
 return reply({version:meta,slots});
}
export default {async fetch(req,env){try{return await handle(req,env);}catch(e){return e instanceof CatalogFault?reply({error:e.code},e.status):reply({error:'history_unavailable'},503);}}};
