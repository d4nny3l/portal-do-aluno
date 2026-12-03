import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,assertSameActor,authorizedScope} from '../authority.mjs';
import {hasLanes} from '../composer/eligibility-v2.mjs';
import {hasMixed} from '../composer/journal.mjs';
import {enabled as authoringOn} from '../authoring/worker.mjs';
import {uuid,integer} from '../authoring/contract.mjs';
import {simulateVersions,VersionPlanError} from '../../../plataforma/salta-questoes/core/version-plan.mjs';
import {config} from './contract.mjs';
import {readSnapshot} from './snapshot.mjs';
import {context,publicPlan} from './projection.mjs';
export async function enabled(env,db){
 return env.QUESTOES_VERSION_PREVIEW_ENABLED==='true'&&env.QUESTOES_COMPOSER_ENABLED==='true'&&
  !!db?.batch&&await hasLanes(db)&&await hasMixed(db);
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie',
 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
const prefix='/questoes/v1/versions/';
async function handle(req,env){
 const u=new URL(req.url),op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['context','preview'].includes(op))deny(404,'not_found');
 if(u.protocol!=='https:'||u.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==u.origin)deny(403,'origin_denied');
 if(req.method!==(op==='context'?'GET':'POST'))deny(405,'method_denied');
 const params=u.searchParams,keys=new Set([...scopeNames,'id','version']);
 if(u.search.length>800||[...params].length!==keys.size||[...params].some(([k,v])=>!v||!keys.delete(k)))deny(400,'invalid_query');
 const id=params.get('id'),raw=params.get('version'),version=Number(raw);
 if(!uuid.test(id)||!integer(version,1,500)||String(version)!==raw)deny(400,'version_input_invalid');
 const db=env.QUESTOES_CATALOG_DB;
 if(!await enabled(env,db)||!env.QUESTOES_AUTH?.fetch)deny(503,'version_preview_disabled');
 const s=scopeFrom(params),cookie=cookieFrom(req),a=await authenticate(env,cookie);
 if(a.role!=='teacher')deny(403,'teacher_required');
 const g=await authorizedScope(db,a,s),features={extended:env.QUESTOES_COMPOSER_V2_ENABLED==='true',mixed:await authoringOn(env,db)};
 const input=op==='preview'?await config(req):null;
 const {snapshot,finalCheck}=await readSnapshot(db,a,s,g,id,version,features);
 let result;
 if(!input)result=context(snapshot);
 else {
  let plan;
  try{plan=simulateVersions({snapshot,...input,allowAuthored:features.mixed,includeKeys:false});}
  catch(e){if(e instanceof VersionPlanError)deny(409,e.code);throw e;}
  result=publicPlan(snapshot,plan);
 }
 const next=await authenticate(env,cookie);assertSameActor(a,next);
 const live=await authorizedScope(db,next,s);
 if(live.epoch!==g.epoch||live.expires_at!==g.expires_at)deny(403,'authority_changed');
 if(live.generation!==g.generation)deny(409,'version_catalog_changed');
 await finalCheck();
 return json(result);
}
export default {async fetch(req,env){try{return await handle(req,env);}catch(e){return e instanceof CatalogFault?json({error:e.code},e.status):json({error:'version_preview_unavailable'},503);}}};
