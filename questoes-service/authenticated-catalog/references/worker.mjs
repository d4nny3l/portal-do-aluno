import {CatalogFault,authenticate,assertSameActor,cookieFrom,authorizedScope,scopeNames,scopeFrom,deny} from '../authority.mjs';
import catalog from '../formats/catalog-worker.mjs';
import {enabled,list,receipt,append,membership} from './journal.mjs';
const prefix='/questoes/v1/references/';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const qid=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const collection=v=>typeof v==='string'&&(v==='favorites'||uuid.test(v));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const response=(p,status=200)=>new Response(JSON.stringify(p),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private',
 'Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
function origin(base){try{return new URL(base).origin===base&&base.startsWith('https://');}catch{return false;}}
function numeric(raw,min,max){const v=Number(raw);if(!integer(v,min,max)||String(v)!==raw)deny(400,'invalid_reference_query');return v;}
async function body(req){
 if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json'||!req.body)deny(400,'invalid_reference_command');
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let buf='',size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;
   if(size>2500){await reader.cancel();deny(413,'reference_command_large');}buf+=decoder.decode(value,{stream:true});}
  return JSON.parse(buf+decoder.decode());
 }catch(e){if(e instanceof CatalogFault)throw e;deny(400,'invalid_reference_command');}
 finally{reader.releaseLock();}
}
async function command(req){
 const v=await body(req);
 if(!exact(v,['op','collection','title','pin','requestId','expectedVersion'])||!['create','rename','add','remove'].includes(v.op)||
  !collection(v.collection)||typeof v.requestId!=='string'||!uuid.test(v.requestId)||!integer(v.expectedVersion,0,4096))deny(400,'invalid_reference_command');
 const naming=v.op==='create'||v.op==='rename';
 let title=null,titleKey=null,pin=null;
 if(naming){
   if(v.collection==='favorites'||typeof v.title!=='string'||v.pin!==null)deny(400,'invalid_reference_command');
   title=v.title.normalize('NFC').trim();
   if(!title.length||[...title].length>120||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(title))deny(400,'invalid_reference_title');
   titleKey=title.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');
 }else{
   if(v.title!==null||!exact(v.pin,['id','revision'])||typeof v.pin.id!=='string'||!qid.test(v.pin.id)||!integer(v.pin.revision,1,2147483647))deny(400,'invalid_reference_pin');
   pin={id:v.pin.id,revision:v.pin.revision};
 }
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([v.op,v.collection,title,pin,v.expectedVersion])));
 return {op:v.op,collection:v.collection,title,titleKey,pin,requestId:v.requestId,expectedVersion:v.expectedVersion,
  fingerprint:[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')};
}
async function verifyPin(env,scope,pin,cookie){
 const u=new URL('/questoes/v2/catalog/item',env.QUESTOES_ADMITTED_ORIGIN);
 u.search=new URLSearchParams({...scope,id:pin.id,revision:String(pin.revision)});
 const r=await catalog.fetch(new Request(u,{headers:{Cookie:cookie,Origin:u.origin,Accept:'application/json'}}),env);
 await r.body?.cancel();
 if(r.status===404||r.status===409)deny(409,'exact_reference_unavailable');
 if(r.status===401||r.status===403)deny(r.status,'reference_authority_denied');
 if(r.status!==200||!r.headers.get('Content-Type')?.startsWith('application/json'))deny(503,'reference_catalog_unavailable');
}
function deliver(r,c){
 if(r.fingerprint!==c.fingerprint)deny(409,'reference_request_conflict');
 return response({receipt:{version:r.seq,requestId:r.request_id}});
}
async function route(req,env){
 const url=new URL(req.url),op=url.pathname.startsWith(prefix)?url.pathname.slice(prefix.length):'';
 if(!['list','membership','change'].includes(op))deny(404,'not_found');
 if(!origin(env.QUESTOES_ADMITTED_ORIGIN)||url.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==url.origin)deny(403,'origin_denied');
 if(req.method!==(op==='change'?'POST':'GET'))deny(405,'method_denied');
 if(!env.QUESTOES_AUTH?.fetch||!env.QUESTOES_CATALOG_DB?.batch)deny(503,'references_disabled');
 const p=url.searchParams,keys=new Set([...scopeNames,...(op==='list'?['collection','version','before']:op==='membership'?['collection','id','revision']:[])]);
 if(url.search.length>1000||[...p].some(([k,v])=>!v||!keys.delete(k)))deny(400,'invalid_reference_query');
 const s=scopeFrom(p),cookie=cookieFrom(req),db=env.QUESTOES_CATALOG_DB,a=await authenticate(env,cookie);
 if(a.role!=='teacher')deny(403,'teacher_required');
 const grant=await authorizedScope(db,a,s);
 if(!await enabled(env,db))deny(503,'references_disabled');
 async function fresh(){
  const again=await authenticate(env,cookie);assertSameActor(a,again);
  const g=await authorizedScope(db,again,s);
  if(g.epoch!==grant.epoch||g.expires_at!==grant.expires_at)deny(403,'authority_changed');
  return g;
 }
 if(op==='membership'){
   const c=p.get('collection'),id=p.get('id'),revision=numeric(p.get('revision'),1,2147483647);
   if(!collection(c)||!qid.test(id??''))deny(400,'invalid_reference_query');
   await fresh();const data=await membership(db,a,s,grant,c,{id,revision});await fresh();return response(data);
 }
 if(op==='list'){
   const id=p.get('collection')??'favorites',before=p.has('before')?numeric(p.get('before'),1,4096):4097,version=p.has('version')?numeric(p.get('version'),0,4096):null;
   if(!collection(id)||p.has('before')&&version===null)deny(400,'invalid_reference_query');
   await fresh();const data=await list(db,a,s,grant,id,before,version);await fresh();return response(data);
 }
 const c=await command(req);
 const replay=await receipt(db,a,s,grant,c.requestId);
 if(replay){await fresh();return deliver(replay,c);}
 if(c.op==='add')await verifyPin(env,s,c.pin,cookie);
 const current=await fresh();
 if(c.op==='add'&&current.generation!==grant.generation)deny(409,'reference_catalog_changed');
 const result=await append(db,a,s,grant,c);
 await fresh();
 if(result.receipt)return deliver(result.receipt,c);
 if(result.version!==c.expectedVersion)deny(409,'references_changed');
 deny(409,c.op==='add'?'reference_not_added':'reference_not_changed');
}
export default {async fetch(req,env){try{return await route(req,env);}catch(e){return e instanceof CatalogFault?response({error:e.code},e.status):response({error:'references_unavailable'},503);}}};
