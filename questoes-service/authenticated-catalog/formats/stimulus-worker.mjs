import {stimulusReady,shape} from '../../../plataforma/salta-questoes/core/contract.mjs';
import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,scopeValues,assertSameActor,authorizedScope} from '../authority.mjs';
import {digest,uuid,readBody} from '../editor/contract.mjs';
import {prepareStimulus} from './stimulus-contract.mjs';
import {stimulusSchema} from './stimulus-read.mjs';
import {mediaEnabled} from './media/reader.mjs';

const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}});
const keyed='institution_id=? AND class_id=? AND period_id=?';
const authSQL="EXISTS(SELECT 1 FROM qac_principals p JOIN qac_grants g ON p.id=g.principal_id WHERE p.id=? AND p.epoch=? AND p.enabled=1 AND p.role='owner' AND p.expires_at>? AND g.institution_id=? AND g.class_id=? AND g.period_id=? AND g.epoch=? AND g.enabled=1 AND g.expires_at>?)";
const tokens=(actor,scope,grant)=>[actor.id,actor.epoch,Date.now(),...scopeValues(scope),grant.epoch,Date.now()];
function exactOrigin(value){try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value;}catch{return false;}}
const isID=id=>typeof id==='string'&&id.startsWith('qs-')&&uuid.test(id.slice(3));
function parse(o,op){
 const changes=op==='create'||op==='revise';
 try{shape(o,['id','requestId','expectedVersion',...(changes?['stimulus']:op==='publish'?['approvalId']:[])],[],'stimulus');}
 catch{deny(400,'invalid_stimulus_command');}
 if(!isID(o.id)||typeof o.requestId!=='string'||!uuid.test(o.requestId)||!Number.isSafeInteger(o.expectedVersion)||
   (op==='create'?o.expectedVersion!==0:o.expectedVersion<1||(op==='withdraw'?o.expectedVersion>99:o.expectedVersion>98))||
   (op==='publish'&&(typeof o.approvalId!=='string'||!uuid.test(o.approvalId))))deny(400,'invalid_stimulus_command');
 return o;
}
async function route(request,env){
 const u=new URL(request.url),prefix='/questoes/v2/stimulus/',op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['create','revise','publish','withdraw'].includes(op))deny(404,'not_found');
 if(env.QUESTOES_SYNTHETIC_STIMULUS_ENABLED!=='true'||env.QUESTOES_SYNTHETIC_EDITOR_ENABLED!=='true'||
  !exactOrigin(env.QUESTOES_ADMITTED_ORIGIN)||!env.QUESTOES_AUTH?.fetch||!env.QUESTOES_CATALOG_DB?.batch||
  !env.QUESTOES_EDITOR_PRINCIPAL_ID||!env.QUESTOES_EDITOR_SCOPE)deny(503,'stimulus_disabled');
 if(u.protocol!=='https:'||request.headers.get('Origin')!==env.QUESTOES_ADMITTED_ORIGIN)deny(403,'origin_denied');
 if(request.method!=='POST')deny(405,'method_denied');
 const p=u.searchParams,allowed=new Set(scopeNames);
 if(u.search.length>500||[...p].length!==allowed.size||[...p].some(([k,v])=>!allowed.delete(k)||!v))deny(400,'invalid_query');
 const scope=scopeFrom(p),key=scopeValues(scope);
 if(key.join('/')!==env.QUESTOES_EDITOR_SCOPE)deny(403,'editor_scope_denied');
 const cookie=cookieFrom(request), db=env.QUESTOES_CATALOG_DB,a=await authenticate(env,cookie);
 if(a.role!=='owner'||a.id!==env.QUESTOES_EDITOR_PRINCIPAL_ID)deny(403,'editor_owner_required');
 const g=await authorizedScope(db,a,scope);
 if(!await stimulusSchema(db))deny(503,'stimulus_schema_required');
 const c=parse(await readBody(request),op),fingerprint=await digest({op,c});
 async function fresh(){
   const next=await authenticate(env,cookie);assertSameActor(a,next);
   const grant=await authorizedScope(db,next,scope);
   if(g.epoch!==grant.epoch||g.expires_at!==grant.expires_at)deny(403,'editor_authority_changed');
 }
 const receiptSQL="SELECT stimulus_id,seq,action,affected_revision,request_id,fingerprint FROM qst_events WHERE "+keyed+" AND request_id=? AND "+authSQL;
 const readReceipt=()=>db.prepare(receiptSQL).bind(...key,c.requestId,...tokens(a,scope,g));
 function report(r){
   if(r.fingerprint!==fingerprint)deny(409,'stimulus_operation_conflict');
   return reply({receipt:{id:r.stimulus_id,version:r.seq,action:r.action,revision:r.affected_revision,requestId:r.request_id}});
 }
 await fresh();
 const previous=await readReceipt().first();if(previous)return report(previous);
 const latest=await db.prepare("SELECT * FROM qst_events WHERE "+keyed+" AND stimulus_id=? AND "+authSQL+" ORDER BY seq DESC LIMIT 1")
  .bind(...key,c.id,...tokens(a,scope,g)).first();
 if((latest?.seq??0)!==c.expectedVersion)deny(409,'stimulus_version_conflict');
 const changes=op==='create'||op==='revise';
 let payload;
 if(changes){
   const requestedMedia=Object.hasOwn(c.stimulus??{},'assets');
   if(requestedMedia&&!await mediaEnabled(env))deny(503,'media_disabled');
   const revision=(latest?.revision??0)+1, s=prepareStimulus(c.stimulus,c.id,revision,{allowMedia:requestedMedia});
   payload={revision,affected:revision,action:'draft',canonical:JSON.stringify(s.canonical),publicBody:s.publicBody,digest:await digest(s.canonical),approval:null};
 }else{
   const {revision,canonical,digest,public_body:publicBody}=latest;
   if(op==='publish'&&JSON.parse(canonical).assets.length&&!await mediaEnabled(env))deny(503,'media_disabled');
   if(op==='publish'&&(latest.action!=='draft'||!stimulusReady(JSON.parse(canonical))))deny(409,'stimulus_publication_blocked');
   const active=op==='withdraw'?await db.prepare("SELECT revision FROM qst_current WHERE "+keyed+" AND stimulus_id=?").bind(...key,c.id).first():null;
   if(op==='withdraw'&&!active)deny(409,'stimulus_not_active');
   payload={revision,affected:active?.revision??revision,action:op,canonical,publicBody,digest,approval:c.approvalId??null};
 }
 await fresh();
 const insert=db.prepare("INSERT INTO qst_events(institution_id,class_id,period_id,stimulus_id,seq,revision,action,affected_revision,actor_id,request_id,fingerprint,digest,approval,canonical,public_body) "+
   "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE "+authSQL+
   " AND COALESCE((SELECT MAX(seq) FROM qst_events WHERE "+keyed+" AND stimulus_id=?),0)=?"+
   " AND NOT EXISTS(SELECT 1 FROM qst_events WHERE "+keyed+" AND request_id=?)"+
   " AND (?<>0 OR (SELECT count(*) FROM qst_events WHERE "+keyed+" AND seq=1)<30)"+
   " AND (? IS NULL OR EXISTS(SELECT 1 FROM qst_approvals WHERE id=? AND "+keyed+" AND stimulus_id=? AND revision=? AND digest=? AND authority='salta-synthetic-stimulus-v1'))")
  .bind(...key,c.id,c.expectedVersion+1,payload.revision,payload.action,payload.affected,a.id,c.requestId,fingerprint,payload.digest,payload.approval,payload.canonical,payload.publicBody,
   ...tokens(a,scope,g),...key,c.id,c.expectedVersion,...key,c.requestId,c.expectedVersion,...key,
   payload.approval,payload.approval,...key,c.id,payload.revision,payload.digest);
 const [,out]=await db.batch([insert,readReceipt()]);
 await fresh();
 if(!out.results.length)deny(409,'stimulus_conflict_or_approval_required');
 return report(out.results[0]);
}
export default {async fetch(request,env){try{return await route(request,env);}catch(e){
 if(e instanceof CatalogFault)return reply({error:e.code},e.status);
 return reply({error:'stimulus_unavailable'},503);
}}};
