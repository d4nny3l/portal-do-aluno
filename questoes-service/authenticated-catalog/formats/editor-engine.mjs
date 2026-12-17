import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,assertSameActor,authorizedScope} from '../authority.mjs';
import {command,readBody,itemId,digest,prepareQuestion,ready} from '../editor/contract.mjs';
import {receipt,current,append} from '../editor/journal.mjs';

import {LEGACY,EXTENDED,projectV2,family} from './projection.mjs';
import {requireFamilyGuard} from './readiness.mjs';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'no-store, private','Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
const roles=['item','create','revise','review','publish','withdraw'];
function exactOrigin(value){try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value;}catch{return false;}}
function configured(env){
 if(env.QUESTOES_SYNTHETIC_EDITOR_ENABLED!=='true'||!exactOrigin(env.QUESTOES_ADMITTED_ORIGIN)||
   !env.QUESTOES_AUTH?.fetch||!env.QUESTOES_CATALOG_DB?.batch||
   !env.QUESTOES_EDITOR_PRINCIPAL_ID||!env.QUESTOES_EDITOR_SCOPE)deny(503,'editor_disabled');
}
function report(r,fingerprint){
 if(r.fingerprint!==fingerprint)deny(409,'editor_request_conflict');
 return json({receipt:{id:r.item_id,version:r.seq,action:r.action,revision:r.affected_revision,requestId:r.request_id}});
}
async function route(request,env,extended){
 const url=new URL(request.url),prefix=extended?'/questoes/v2/editor/':'/questoes/v1/editor/',op=url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length):'';
 if(!roles.includes(op))deny(404,'not_found');
 configured(env);
 if(extended&&env.QUESTOES_FORMATS_EDITOR_ENABLED!=='true')deny(503,'formats_editor_disabled');
 if(url.protocol!=='https:'||request.headers.get('Origin')!==env.QUESTOES_ADMITTED_ORIGIN)deny(403,'origin_denied');
 const read=op==='item';
 if(request.method!==(read?'GET':'POST'))deny(405,'method_denied');
 const p=url.searchParams,allowed=new Set(read?[...scopeNames,'id']:scopeNames);
 if(url.search.length>500||[...p].length!==allowed.size||[...p].some(([k,v])=>!allowed.delete(k)||!v))deny(400,'invalid_query');
 const scope=scopeFrom(p);
 if(scopeNames.map(k=>scope[k]).join('/')!==env.QUESTOES_EDITOR_SCOPE)deny(403,'editor_scope_denied');
 const cookie=cookieFrom(request), db=env.QUESTOES_CATALOG_DB, actor=await authenticate(env,cookie);
 if(actor.role!=='owner'||actor.id!==env.QUESTOES_EDITOR_PRINCIPAL_ID)deny(403,'editor_owner_required');
 const grant=await authorizedScope(db,actor,scope);
 if(extended)await requireFamilyGuard(db);
 const visible=row=>row&&(extended||family(row)==='v1');
 async function fresh(){
   const a=await authenticate(env,cookie);assertSameActor(actor,a);
   const g=await authorizedScope(db,a,scope);
   if(g.epoch!==grant.epoch||g.expires_at!==grant.expires_at)deny(403,'editor_authority_changed');
 }
 if(read){
   const id=p.get('id');if(!itemId(id))deny(400,'invalid_editorial_command');
   await fresh();const row=await current(db,actor,scope,grant,id);
   if(!visible(row))deny(404,'editor_item_not_found');
   const state=row.action==='publish'?'published':row.action==='withdraw'?(row.revision===row.affected_revision?'archived':'draft'):row.action;
   const pointer=row.pointer?.split(':');
   return json({version:row.seq,question:{...JSON.parse(row.question),state},publication:pointer?{state:pointer[0]==='publish'?'active':'withdrawn',revision:Number(pointer[1])}:null});
 }
 const c=command(await readBody(request),op);
 if(op!=='withdraw'&&c.expectedVersion>=99)deny(409,'editor_capacity');
 const fingerprint=await digest({operation:op,command:c});
 await fresh();
 const prior=await receipt(db,actor,scope,grant,c.requestId);
 if(prior){
   if(!extended&&!visible(await current(db,actor,scope,grant,prior.item_id)))deny(404,'editor_item_not_found');
   return report(prior,fingerprint);
 }
 const row=await current(db,actor,scope,grant,c.id);
 if(row&&!visible(row))deny(404,'editor_item_not_found');
 if(op==='create'&&row)deny(409,'editor_version_conflict');
 if(op!=='create'&&!row)deny(404,'editor_item_not_found');
 if((row?.seq??0)!==c.expectedVersion)deny(409,'editor_version_conflict');
 const pointer=row?.pointer??null;
 let e;
 if(op==='create'||op==='revise'){
   const revision=(row?.revision??0)+1;
   const data=prepareQuestion(c.question,c.id,revision,extended?{types:[...LEGACY,...EXTENDED],project:projectV2}:undefined);
   if(row&&family(row)!==family(data))deny(409,'editor_format_family_conflict');
   e={action:'draft',revision,affected:revision,digest:await digest(data.q),
     witness:null,question:JSON.stringify(data.q),projection:data.projection,terms:data.terms};
 }else{
   if(op==='review'&&row.action!=='draft'||op==='publish'&&row.action!=='review'||op==='withdraw'&&!pointer?.startsWith('publish:'))
     deny(409,'editor_transition_denied');
   if(op!=='withdraw')ready(JSON.parse(row.question));
   e={action:op,revision:row.revision,affected:op==='withdraw'?Number(pointer.slice(8)):row.revision,digest:row.digest,
      witness:op==='review'?c.witnessId:op==='publish'?row.witness:null,question:row.question,projection:row.projection,terms:row.terms};
   if(op==='publish'&&!e.witness)deny(409,'editor_rights_unverified');
 }
 await fresh();const result=await append(db,actor,scope,grant,c,{...e,pointer,fingerprint});
 await fresh();
 if(!result){
   const after=await current(db,actor,scope,grant,c.id);
   if((after?.seq??0)!==c.expectedVersion)deny(409,'editor_version_conflict');
   deny(409,e.witness?'editor_rights_or_pointer_unverified':'editor_scope_or_pointer_conflict');
 }
 return report(result,fingerprint);
}
export function editorialWorker({extended=false}={}){return {async fetch(request,env){
 try{return await route(request,env,extended);}catch(e){
   if(e instanceof CatalogFault)return json({error:e.code},e.status);
   return json({error:'editor_unavailable'},503);
 }
}};}
