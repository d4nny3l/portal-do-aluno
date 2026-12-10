import {editorialWorker} from './editor-engine.mjs';
import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,scopeValues,authorizedScope} from '../authority.mjs';
import {command,readBody} from '../editor/contract.mjs';
import {current,receipt} from '../editor/journal.mjs';
import {mediaEnabled,mediaInstalled} from './media/reader.mjs';

const writer=editorialWorker({extended:true});
const relevant=new Set(['create','revise','review','publish']);
const failure=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie',
 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
function origin(value){try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value;}catch{return false;}}
async function requireSafeClosedMutation(request,env,op,url){
 const params=url.searchParams,names=new Set(scopeNames);
 if(url.search.length>500||[...params].length!==names.size||[...params].some(([k,v])=>!names.delete(k)||!v))deny(400,'invalid_query');
 const scope=scopeFrom(params),key=scopeValues(scope),db=env.QUESTOES_CATALOG_DB;
 if(key.join('/')!==env.QUESTOES_EDITOR_SCOPE)deny(403,'editor_scope_denied');
 const actor=await authenticate(env,cookieFrom(request));
 if(actor.role!=='owner'||actor.id!==env.QUESTOES_EDITOR_PRINCIPAL_ID)deny(403,'editor_owner_required');
 const grant=await authorizedScope(db,actor,scope);
 const c=command(await readBody(request.clone()),op);
 // Receipts are immutable. The same engine still verifies the exact fingerprint;
 // delegation of an already issued receipt cannot create an editorial event.
 if(await receipt(db,actor,scope,grant,c.requestId))return;
 const read=await current(db,actor,scope,grant,c.id);
 if(op!=='create'&&!read)deny(404,'editor_item_not_found');
 // Reject a future expected version here too; otherwise it could become current
 // before the engine reads the row. The engine repeats final CAS and authority.
 if((read?.seq??0)!==c.expectedVersion)deny(409,'editor_version_conflict');
 const q=Object.hasOwn(c,'question')?c.question:JSON.parse(read.question);
 if(Array.isArray(q?.assets)&&q.assets.length>0)deny(503,'media_disabled');
 if(!await mediaInstalled(db))return; // 0007 by itself cannot admit media-bearing stimuli.
 const refs=[q?.content?.stimulus,...(Array.isArray(q?.content?.children)?q.content.children:[]).map(x=>x?.stimulus)]
  .filter(x=>x&&typeof x.id==='string'&&Number.isSafeInteger(x.revision));
 if(!refs.length)return;
 const {results}=await db.prepare("SELECT DISTINCT e.stimulus_id,e.revision FROM qst_events e JOIN json_each(?) j ON e.stimulus_id=json_extract(j.value,'$.id') AND e.revision=json_extract(j.value,'$.revision') WHERE e.institution_id=? AND e.class_id=? AND e.period_id=? AND json_array_length(e.canonical,'$.assets')=0")
  .bind(JSON.stringify(refs),...key).all();
 if(!refs.every(r=>results.some(x=>x.stimulus_id===r.id&&x.revision===r.revision)))deny(503,'media_disabled');
}
export default {async fetch(request,env){
 try{
   const url=new URL(request.url), prefix='/questoes/v2/editor/',op=url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length):'';
   if(request.method==='POST'&&relevant.has(op)&&env.QUESTOES_FORMATS_EDITOR_ENABLED==='true'&&
      env.QUESTOES_SYNTHETIC_EDITOR_ENABLED==='true'&&origin(env.QUESTOES_ADMITTED_ORIGIN)&&
      env.QUESTOES_AUTH?.fetch&&env.QUESTOES_CATALOG_DB?.batch&&env.QUESTOES_EDITOR_PRINCIPAL_ID&&env.QUESTOES_EDITOR_SCOPE&&
      url.protocol==='https:'&&request.headers.get('Origin')===env.QUESTOES_ADMITTED_ORIGIN&& !await mediaEnabled(env))
     await requireSafeClosedMutation(request,env,op,url);
   return await writer.fetch(request,env);
 }catch(e){return e instanceof CatalogFault?failure(e.status,e.code):failure(503,'editor_unavailable');}
}};
