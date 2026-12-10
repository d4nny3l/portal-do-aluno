import {CatalogFault,authenticate,authorizedScope,assertSameActor,deny,cookieFrom,scopeFrom,scopeNames,scopeValues} from '../authority.mjs';
import {hasLanes} from '../composer/eligibility-v2.mjs';
import {hasRecovery} from '../composer/draft-list.mjs';
import {latest,append,readReceipt} from '../composer/journal.mjs';
import {candidatePool,choices,criteria,match,uuid} from './pool.mjs';
import {configured,hash,sign,unsign,TTL} from './proposal.mjs';

const prefix='/questoes/v1/assembly/',tag='salta.assembly.v1';
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private',
 'Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
export const enabled=env=>env.QUESTOES_ASSEMBLY_ENABLED==='true'&&env.QUESTOES_COMPOSER_ENABLED==='true'&&configured(env.QUESTOES_ASSEMBLY_KEY);
async function body(req){
 if(!req.body||req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')deny(400,'invalid_assembly_body');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf8',{fatal:true});let data='',n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;
  if(n>20000){await reader.cancel();deny(413,'assembly_body_too_large');}data+=decoder.decode(value,{stream:true});}
  return JSON.parse(data+decoder.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'invalid_assembly_body');}finally{reader.releaseLock();}
}
function receiptOf(r,cmd,lane){
 if(r.slot_schema!==1||r.id!==cmd.id||r.version!==cmd.expectedVersion+1||r.lane!==lane||r.fingerprint!==cmd.fingerprint)deny(409,'assembly_request_conflict');
 return respond({receipt:{id:r.id,version:r.version,requestId:r.request_id},lane});
}
function activeDraft(row){
 let slots,availability;
 try{slots=JSON.parse(row.slots);availability=JSON.parse(row.availability);}catch{deny(503,'assembly_draft_invalid');}
 if(!Array.isArray(slots)||!availability||slots.some(s=>availability[s.slotId]!==1))deny(409,'assembly_existing_unavailable');
 return slots;
}
async function route(req,env){
 const u=new URL(req.url),op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['options','preview','apply'].includes(op))deny(404,'not_found');
 if(u.protocol!=='https:'||u.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==u.origin)deny(403,'origin_denied');
 if(req.method!==(op==='options'?'GET':'POST'))deny(405,'method_denied');
 const db=env.QUESTOES_CATALOG_DB;
 if(!enabled(env)||!db?.batch||!env.QUESTOES_AUTH?.fetch)deny(503,'assembly_disabled');
 const params=u.searchParams,keys=new Set(scopeNames);
 if(u.search.length>500||[...params].length!==keys.size||[...params].some(([k,v])=>!v||!keys.delete(k)))deny(400,'invalid_scope');
 const scope=scopeFrom(params),cookie=cookieFrom(req),a=await authenticate(env,cookie);
 if(a.role!=='teacher')deny(403,'teacher_required');
 const g=await authorizedScope(db,a,scope),migrated=await hasLanes(db),extended=env.QUESTOES_COMPOSER_V2_ENABLED==='true'&&migrated;
 const ctx=await hash([await hash(cookie),a.id,a.epoch,a.expires_at,scopeValues(scope),g.epoch,g.expires_at]);
 const secret=env.QUESTOES_ASSEMBLY_KEY;
 async function fresh(catalog=false){
   const again=await authenticate(env,cookie);assertSameActor(a,again);
   const ng=await authorizedScope(db,again,scope);
   if(ng.epoch!==g.epoch||ng.expires_at!==g.expires_at)deny(403,'authority_changed');
   if(catalog&&ng.generation!==g.generation)deny(409,'assembly_catalog_changed');
 }
 if(op==='options'){
   await fresh(true);const rows=await candidatePool(db,scope,g,[],[{filter:{}}],extended);
   await fresh(true);return respond(choices(rows));
 }
 const x=await body(req);
 if(op==='preview'){
   const c=criteria(x);
   await fresh(true);
   const row=await latest(db,a,scope,g,c.draftId,{migrated,extended});
   if(!row)deny(404,'draft_not_found');
   if(row.slot_schema===2)deny(409,'assembly_mixed_draft_unsupported');
   if(row.lane===2&&!extended)deny(409,'draft_requires_v2');
   if(row.version!==c.version)deny(409,'version_conflict');
   const slots=activeDraft(row);
   if(slots.length+c.count>24)deny(409,'assembly_draft_capacity');
   const existing=slots.map(y=>y.questionId),seed=await hash([ctx,c,g.generation,row.lane]);
   const rows=await candidatePool(db,scope,g,existing,c.quotas,extended);
   const result=match({actor:a,rows,criteria:c,existing,seed});
   const target=row.lane===2||result.found.some(i=>i.attachment==='text-v2')?2:1;
   const added=result.found.map(i=>({slotId:crypto.randomUUID(),questionId:i.id,revision:i.revision,pointsMills:c.pointsMills}));
   const items=result.found.map(({attachment,...i})=>({...i,pointsMills:c.pointsMills}));
   const payload={tag,ctx,expires:Date.now()+TTL,generation:g.generation,criteria:c,seed,baseLane:row.lane,target,
    baseHash:await hash([row.title,row.slots]),added};
   const proposal=result.complete?await sign(secret,payload):null;
   if(proposal&&proposal.length>14400)deny(409,'assembly_proposal_bound');
   await fresh(true);
   const current=await latest(db,a,scope,g,c.draftId,{migrated,extended});
   if(!current||current.version!==row.version||current.lane!==row.lane)deny(409,'version_conflict');
   await fresh(true);
   return respond({complete:result.complete,items,counts:result.counts,requiresUpgrade:row.lane===1&&target===2,proposal});
 }
 if(!exact(x,['proposal','requestId','consentV2'])||!uuid.test(x.requestId??'')||typeof x.consentV2!=='boolean')deny(400,'invalid_assembly_command');
 const p=await unsign(secret,x.proposal);
 if(p?.tag!==tag||p.ctx!==ctx||(p.target!==1&&p.target!==2)||(p.baseLane!==1&&p.baseLane!==2)||!Array.isArray(p.added)||!p.added.length||
    !uuid.test(p.criteria?.draftId??'')||!Number.isSafeInteger(p.criteria?.version)||!Number.isSafeInteger(p.expires))
  deny(403,'assembly_context_changed');
 const upgrade=p.baseLane===1&&p.target===2;
 if(x.consentV2!==upgrade)deny(400,'assembly_upgrade_confirmation');
 const c={id:p.criteria.draftId,expectedVersion:p.criteria.version,requestId:x.requestId,fingerprint:await hash([tag,x.proposal,x.consentV2])};
 const original=await readReceipt(db,a,scope,g,c.requestId,{migrated});
 if(original){await fresh();return receiptOf(original,c,p.target);}
 if(p.expires<Date.now())deny(409,'assembly_preview_expired');
 if(p.target===2&&!extended)deny(409,'draft_requires_v2');
 if(p.generation!==g.generation)deny(409,'assembly_catalog_changed');
 const row=await latest(db,a,scope,g,c.id,{migrated,extended});
 if(row?.slot_schema===2)deny(409,'assembly_mixed_draft_unsupported');
 if(!row||row.version!==c.expectedVersion||row.lane!==p.baseLane||await hash([row.title,row.slots])!==p.baseHash)deny(409,'version_conflict');
 const old=activeDraft(row),slots=[...old,...p.added];
 if(slots.length>24||new Set(slots.map(s=>s.slotId)).size!==slots.length||
   p.added.some((s,i)=>old.some(y=>y.questionId===s.questionId)||p.added.slice(0,i).some(y=>y.questionId===s.questionId)))deny(409,'assembly_draft_capacity');
 const savedAt=await hasRecovery(db)?Date.now():null;
 await fresh(true);
 if(p.expires<Date.now())deny(409,'assembly_preview_expired');
 const result=await append(db,a,scope,g,{...c,title:row.title,slots:JSON.stringify(slots)},{migrated,lane:p.target,from:p.baseLane,upgrade,savedAt,expectedGeneration:p.generation});
 await fresh();
 if(result.receipt)return receiptOf(result.receipt,c,p.target);
 if(result.version!==c.expectedVersion)deny(409,'version_conflict');
 await fresh(true);deny(409,'assembly_unavailable_reference');
}
export default {async fetch(req,env){try{return await route(req,env);}catch(e){return e instanceof CatalogFault?respond({error:e.code},e.status):respond({error:'assembly_unavailable'},503);}}};
