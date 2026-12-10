import {CatalogFault,authenticate,authorizedScope,assertSameActor,deny,cookieFrom,scopeFrom,scopeNames} from '../authority.mjs';
import {hasLanes} from '../composer/eligibility-v2.mjs';
import {hasRecovery,recoveryOn} from '../composer/draft-list.mjs';
import {latest,append,readReceipt,hasMixed} from '../composer/journal.mjs';
import {authored,safeEdit,json,hash,exact,integer,uuid,qid} from './contract.mjs';
import {listAuthored,getAuthored,getAuthorReceipt,writeAuthored,authoredLabels} from './journal.mjs';
const prefix='/questoes/v1/authoring/';
export async function enabled(env,db){
 return env.QUESTOES_AUTHORING_ENABLED==='true'&&env.QUESTOES_COMPOSER_ENABLED==='true'&&!!db?.batch&&await hasMixed(db);
}
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private',
 'Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
const boundedRevision=raw=>typeof raw==='string'&&String(Number(raw))===raw&&integer(Number(raw),1,100)?Number(raw):null;
function authorReceipt(row,c){
 if(row.fingerprint!==c.fingerprint)deny(409,'author_request_conflict');
 return response({receipt:{id:row.item_id,revision:row.revision,draftId:row.draft_id,draftVersion:row.draft_version,requestId:row.request_id}});
}
function mixedReceipt(row,c){
 if(row.slot_schema!==2||row.fingerprint!==c.fingerprint||row.id!==c.id||row.version!==c.expectedVersion+1)deny(409,'mixed_request_conflict');
 return response({receipt:{id:row.id,version:row.version,requestId:row.request_id},lane:row.lane,slotSchema:2});
}
function editableTitle(v){
 if(typeof v!=='string')deny(400,'mixed_invalid_draft');
 const t=v.normalize('NFC').trim();
 if(!t||[...t].length>120||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(t))deny(400,'mixed_invalid_draft');
 return t;
}
async function handle(req,env){
 const u=new URL(req.url),op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['list','item','create','revise','draft','save','autosave'].includes(op))deny(404,'not_found');
 if(u.protocol!=='https:'||u.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==u.origin)deny(403,'origin_denied');
 const read=['list','item','draft'].includes(op);
 if(req.method!==(read?'GET':'POST'))deny(405,'method_denied');
 const p=u.searchParams,keys=new Set([...scopeNames,...(read?['draftId']:[]),...(op==='item'?['id','revision']:[])]);
 if(u.search.length>1000||[...p].length!==keys.size||[...p].some(([k,v])=>!v||!keys.delete(k)))deny(400,'invalid_scope');
 const db=env.QUESTOES_CATALOG_DB,scope=scopeFrom(p),cookie=cookieFrom(req);
 if(!env.QUESTOES_AUTH?.fetch||!db?.batch)deny(503,'authoring_disabled');
 const a=await authenticate(env,cookie);
 if(a.role!=='teacher')deny(403,'teacher_required');
 const g=await authorizedScope(db,a,scope);
 if(!await enabled(env,db))deny(503,'authoring_disabled');
 const migrated=await hasLanes(db),extended=migrated&&env.QUESTOES_COMPOSER_V2_ENABLED==='true';
 const current=id=>latest(db,a,scope,g,id,{migrated,extended,mixed:true});
 async function fresh(){
   const again=await authenticate(env,cookie);assertSameActor(a,again);
   const current=await authorizedScope(db,again,scope);
   if(current.epoch!==g.epoch||current.expires_at!==g.expires_at)deny(403,'authority_changed');
 }
 async function draft(id){
   const row=await current(id);
   if(!row)deny(404,'draft_not_found');
   if(row.lane===2&&!extended)deny(409,'draft_requires_v2');
   return row;
 }
 if(read){
   const id=p.get('draftId');if(!uuid.test(id??''))deny(400,'authored_input_invalid');
   await fresh();
   const row=await draft(id);
   if(op==='draft'){
     const availability=JSON.parse(row.availability),labels=row.slot_schema===2?await authoredLabels(db,a,scope,g,id,row.slots):new Map();
     const slots=JSON.parse(row.slots).map(x=>({...x,availability:availability[x.slotId]===1?'active':'unavailable',...(labels.has(x.slotId)?{label:labels.get(x.slotId)}:{})}));
     await fresh();return response({draft:{id,version:row.version,title:row.title,slots,lane:row.lane,slotSchema:row.slot_schema}});
   }
   if(op==='list'){
     const {results}=await listAuthored(db,a,scope,g,id);if(results.length>24)deny(503,'authoring_unavailable');
     await fresh();return response({draftId:id,items:results});
   }
   const question=p.get('id'),rev=boundedRevision(p.get('revision'));if(!uuid.test(question??'')||!rev)deny(400,'authored_input_invalid');
   const r=await getAuthored(db,a,scope,g,id,question,rev);
   if(!r)deny(404,'authored_not_found');
   const safe=safeEdit(r);await fresh();return response({draftId:id,item:safe});
 }
 const x=await json(req);
 if(op==='create'||op==='revise'){
   if(!exact(x,['draftId','expectedDraftVersion','id','expectedRevision','requestId','item'])||!uuid.test(x.draftId??'')||!uuid.test(x.id??'')||
    !uuid.test(x.requestId??'')||!integer(x.expectedDraftVersion,1,500)||!integer(x.expectedRevision,op==='create'?0:1,op==='create'?0:99))deny(400,'authored_input_invalid');
   await draft(x.draftId);
   const persisted=JSON.stringify(authored(x.item,x.draftId,x.id,x.expectedRevision+1));
   if(persisted.length>22000)deny(413,'authored_body_large');
   const c={...x,itemId:x.id,persisted,fingerprint:await hash(['authored-v1',op,x.draftId,x.expectedDraftVersion,x.id,x.expectedRevision,persisted])};
   const original=await getAuthorReceipt(db,a,scope,g,c.draftId,c.requestId);
   if(original){await fresh();return authorReceipt(original,c);}
   await fresh();
   const result=await writeAuthored(db,a,scope,g,c);
   await fresh();if(result.receipt)return authorReceipt(result.receipt,c);
   if(result.version!==c.expectedDraftVersion)deny(409,'author_draft_changed');
   deny(409,op==='create'?'author_capacity_or_exists':'author_revision_conflict');
 }
 if(op==='autosave'&&!await recoveryOn(env,db))deny(503,'draft_recovery_disabled');
 if(!exact(x,['id','requestId','expectedVersion','title','slots','promote','upgrade'])||!uuid.test(x.id??'')||!uuid.test(x.requestId??'')||
  !integer(x.expectedVersion,1,499)||typeof x.promote!=='boolean'||typeof x.upgrade!=='boolean'||!Array.isArray(x.slots)||x.slots.length>24)
   deny(400,'mixed_invalid_draft');
 if(op==='autosave'&&(x.promote||x.upgrade))deny(400,'mixed_explicit_confirmation');
 const title=editableTitle(x.title),seen=new Set();
 const slots=x.slots.map(s=>{
   if(!exact(s,['slotId','sourceKind','questionId','revision','pointsMills'])||!uuid.test(s.slotId??'')||seen.has(s.slotId)||
      !['official','authored'].includes(s.sourceKind)||!(s.sourceKind==='authored'?uuid:qid).test(s.questionId??'')||
      !integer(s.revision,1,s.sourceKind==='authored'?100:2147483647)||!integer(s.pointsMills,1,1000000))deny(400,'mixed_invalid_slot');
   seen.add(s.slotId);return {slotId:s.slotId,sourceKind:s.sourceKind,questionId:s.questionId,revision:s.revision,pointsMills:s.pointsMills};
 });
 const c={id:x.id,requestId:x.requestId,expectedVersion:x.expectedVersion,title,slots:JSON.stringify(slots),
  fingerprint:await hash(['mixed-v1',x.id,x.expectedVersion,title,slots,x.promote,x.upgrade])};
 const prior=await readReceipt(db,a,scope,g,c.requestId,{migrated});
 if(prior){await draft(c.id);await fresh();return mixedReceipt(prior,c);}
 const row=await draft(c.id);
 if(row.version!==c.expectedVersion)deny(409,'version_conflict');
 if(x.promote!==(row.slot_schema===1)||x.promote&&!slots.some(s=>s.sourceKind==='authored')||
   x.upgrade&&(row.lane!==1||!extended))deny(409,'mixed_explicit_confirmation');
 if(op==='autosave'){
   const old=JSON.parse(row.slots);
   if(slots.some(s=>s.sourceKind==='authored'&&!old.some(o=>o.slotId===s.slotId&&o.sourceKind==='authored'&&o.questionId===s.questionId&&o.revision===s.revision)))
     deny(400,'authored_attachment_requires_confirmation');
 }
 const savedAt=await hasRecovery(db)?Date.now():null;
 await fresh();
 const result=await append(db,a,scope,g,c,{migrated,lane:x.upgrade?2:row.lane,from:row.lane,upgrade:x.upgrade,savedAt,slotSchema:2,fromSchema:row.slot_schema});
 await fresh();
 if(result.receipt)return mixedReceipt(result.receipt,c);
 if(result.version!==c.expectedVersion)deny(409,'version_conflict');
 deny(409,'inactive_reference');
}
export default {async fetch(req,env){try{return await handle(req,env);}catch(e){return e instanceof CatalogFault?response({error:e.code},e.status):response({error:'authoring_unavailable'},503);}}};
