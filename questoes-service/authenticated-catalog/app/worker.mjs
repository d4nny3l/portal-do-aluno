import {CatalogFault,authenticate,cookieFrom,authorizedGrants,scopeNames,scopeFrom,authorizedScope,deny} from '../authority.mjs';
import v2 from '../formats/catalog-worker.mjs';
import v1 from '../worker.mjs';
import {recipesEnabled as recipesOn} from '../versions/recipe-journal.mjs';
import a4,{enabled as a4On} from '../a4/worker.mjs';
import versions,{enabled as versionsOn} from '../versions/worker.mjs';
import history,{enabled as historyOn} from '../history/worker.mjs';
import composer from '../composer/worker.mjs';
import {hasLanes} from '../composer/eligibility-v2.mjs';
import {recoveryOn} from '../composer/draft-list.mjs';
import references from '../references/worker.mjs';
import assembly,{enabled as assemblyOn} from '../assembly/worker.mjs';
import authoring,{enabled as authoringOn} from '../authoring/worker.mjs';
import {enabled as referencesOn} from '../references/journal.mjs';

const prefix='/salta-questoes/api/';
const sc=scopeNames, entry=new Map([
 ['a4/source',['GET',[...sc,'id','letter'],a4,'/questoes/v1/a4/source']],
 ['a4/arrange',['POST',[...sc,'id','letter'],a4,'/questoes/v1/a4/arrange']],
 ['versions/save-recipe',['POST',sc,versions,'/questoes/v1/versions/save-recipe']],
 ['versions/recipes',['GET',[...sc,'id','beforeAt','beforeId'],versions,'/questoes/v1/versions/recipes']],
 ['versions/recipe',['GET',[...sc,'id'],versions,'/questoes/v1/versions/recipe']],
 ['versions/context',['GET',[...sc,'id','version'],versions,'/questoes/v1/versions/context']],
 ['versions/preview',['POST',[...sc,'id','version'],versions,'/questoes/v1/versions/preview']],
 ['history/list',['GET',[...sc,'id','before'],history,'/questoes/v1/history/list']],
 ['history/version',['GET',[...sc,'id','version'],history,'/questoes/v1/history/version']],
 ['history/clone',['POST',sc,history,'/questoes/v1/history/clone']],
 ['capability',['GET',[],null,null]],['catalog/search',['GET',[...sc,'q','id','stage','topic','difficulty','bncc','limit','cursor'],v2,'/questoes/v2/catalog/search']],
 ['catalog/item',['GET',[...sc,'id','revision'],v2,'/questoes/v2/catalog/item']],
 ['catalog/media',['GET',[...sc,'id','revision','sourceKind','sourceId','sourceRevision','assetId'],v2,'/questoes/v2/catalog/media']],
 ['compatible/item',['GET',[...sc,'id','revision'],v1,'/questoes/v1/catalog/item']],
 ['authoring/list',['GET',[...sc,'draftId'],authoring,'/questoes/v1/authoring/list']],
 ['authoring/item',['GET',[...sc,'draftId','id','revision'],authoring,'/questoes/v1/authoring/item']],
 ['authoring/create',['POST',sc,authoring,'/questoes/v1/authoring/create']],
 ['authoring/revise',['POST',sc,authoring,'/questoes/v1/authoring/revise']],
 ['authoring/draft',['GET',[...sc,'draftId'],authoring,'/questoes/v1/authoring/draft']],
 ['authoring/save',['POST',sc,authoring,'/questoes/v1/authoring/save']],
 ['authoring/autosave',['POST',sc,authoring,'/questoes/v1/authoring/autosave']],
 ['assembly/options',['GET',sc,assembly,'/questoes/v1/assembly/options']],
 ['assembly/preview',['POST',sc,assembly,'/questoes/v1/assembly/preview']],
 ['assembly/apply',['POST',sc,assembly,'/questoes/v1/assembly/apply']],
 ['references',['GET',[...sc,'collection','version','before'],references,'/questoes/v1/references/list']],
 ['references/membership',['GET',[...sc,'collection','id','revision'],references,'/questoes/v1/references/membership']],
 ['references/change',['POST',sc,references,'/questoes/v1/references/change']],
 ['drafts',['GET',[...sc,'q','sort','cursor'],composer,'/questoes/v1/composer/list']],
 ['draft/autosave',['POST',sc,composer,'/questoes/v1/composer/autosave']],
 ['draft-v2/autosave',['POST',sc,composer,'/questoes/v2/composer/autosave']],
 ['draft-v2/eligible',['GET',[...sc,'id','revision'],composer,'/questoes/v2/composer/eligible']],
 ['draft-v2',['GET',[...sc,'id'],composer,'/questoes/v2/composer/draft']],
 ['draft-v2/save',['POST',sc,composer,'/questoes/v2/composer/save']],
 ['draft',['GET',[...sc,'id'],composer,'/questoes/v1/composer/draft']],
 ['draft/create',['POST',sc,composer,'/questoes/v1/composer/create']],['draft/save',['POST',sc,composer,'/questoes/v1/composer/save']]
]);
const h={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Vary':'Origin, Cookie','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...h,'Content-Type':'application/json; charset=utf-8'}});
function checkedOrigin(s){try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s;}catch{return false;}}
async function continuity(env,cookie,actor,grants){
 // Not authentication: a scope/session continuity tag, unusable without the independently validated native cookie.
 const e=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',e.encode(env.QUESTOES_APP_CONTINUITY_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('HMAC',key,e.encode(JSON.stringify([cookie,actor.id,actor.epoch,grants])));
 return [...new Uint8Array(signature)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
async function handle(req,env){
 const u=new URL(req.url),path=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 const route=entry.get(path);if(!route)deny(404,'not_found');
 if(env.QUESTOES_APP_ENABLED!=='true'||!checkedOrigin(env.QUESTOES_APP_ORIGIN)||!checkedOrigin(env.QUESTOES_ADMITTED_ORIGIN)||
  env.QUESTOES_READ_ONLY_ENABLED!=='true'||env.QUESTOES_FORMATS_CATALOG_ENABLED!=='true'||
  env.QUESTOES_COMPOSER_ENABLED!=='true'||typeof env.QUESTOES_APP_CONTINUITY_KEY!=='string'||env.QUESTOES_APP_CONTINUITY_KEY.length<32)deny(503,'app_disabled');
 const from=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
 if(u.origin!==env.QUESTOES_APP_ORIGIN||from&&from!==u.origin||site&&!['same-origin','none'].includes(site)||
   req.method==='POST'&&from!==u.origin)deny(403,'origin_denied');
 const [method,allowed,service,target]=route;
 if(req.method!==method)deny(405,'method_denied');
 if(u.search.length>4000)deny(400,'invalid_query');
 const keys=new Set();
 for(const [name,val]of u.searchParams){if(!val||keys.has(name)||!allowed.includes(name))deny(400,'invalid_query');keys.add(name);}
 const cookie=cookieFrom(req), actor=await authenticate(env,cookie),db=env.QUESTOES_CATALOG_DB;
 if(actor.role!=='teacher')deny(403,'teacher_required');
 const records=await authorizedGrants(db,actor);if(!records.length)deny(403,'scope_denied');
 if(!service)return json({enabled:true,contract:'salta-questions-app-v1',scopes:records.map(g=>Object.fromEntries(sc.map(k=>[k,g[k]]))),
  technicalA4:await a4On(env,db),versionPreview:await versionsOn(env,db),versionRecipes:await versionsOn(env,db)&&await recipesOn(env,db),draftHistory:await historyOn(env,db),privateAuthoring:await authoringOn(env,db),autoAssembly:assemblyOn(env),teacherReferences:await referencesOn(env,db),draftRecovery:await recoveryOn(env,db),composerV2:env.QUESTOES_COMPOSER_V2_ENABLED==='true'&&await hasLanes(db),continuity:await continuity(env,cookie,actor,records)});
 if(req.headers.get('X-Salta-Continuity')!==await continuity(env,cookie,actor,records))deny(403,'session_changed');
 await authorizedScope(db,actor,scopeFrom(u.searchParams));
 const content=req.headers.get('Content-Type');
 if(method==='POST'&&content?.split(';')[0].trim()!=='application/json')deny(400,'invalid_draft');
 const r=await service.fetch(new Request(env.QUESTOES_ADMITTED_ORIGIN+target+u.search,{
   method,headers:{Cookie:cookie,Origin:env.QUESTOES_ADMITTED_ORIGIN,Accept:path==='catalog/media'?'image/png':'application/json',
     ...(content?{'Content-Type':content}:{})},...(method==='POST'?{body:req.body,duplex:'half'}:{})
 }),env);
 const outType=r.headers.get('Content-Type')?.split(';')[0].trim();
 if(path==='compatible/item'){
   if(r.status===404)return json({attachable:false});
   if(r.ok&&outType==='application/json')return json({attachable:true});
 }
 if(r.status>=300&&r.status<400||outType!=='application/json'&&(path!=='catalog/media'||outType!=='image/png'))deny(503,'app_unavailable');
 if(outType==='image/png')return new Response(r.body,{status:r.status,headers:{...h,'Content-Type':'image/png','Cross-Origin-Resource-Policy':'same-origin'}});
 return new Response(r.body,{status:r.status,headers:{...h,'Content-Type':'application/json; charset=utf-8'}});
}
export default {async fetch(request,env){try{return await handle(request,env);}catch(e){
 if(e instanceof CatalogFault)return json({error:e.code},e.status);return json({error:'app_unavailable'},503);
}}};
