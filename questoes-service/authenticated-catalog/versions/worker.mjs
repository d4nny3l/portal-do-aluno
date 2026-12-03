import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,scopeValues,assertSameActor,authorizedScope} from '../authority.mjs';
import {hasLanes} from '../composer/eligibility-v2.mjs';
import {hasMixed} from '../composer/journal.mjs';
import {enabled as authoringOn} from '../authoring/worker.mjs';
import {uuid,integer} from '../authoring/contract.mjs';
import {simulateVersions,VersionPlanError} from '../../../plataforma/salta-questoes/core/version-plan.mjs';
import {config,normalize,saveCommand} from './contract.mjs';
import {readSnapshot} from './snapshot.mjs';
import {context,publicPlan} from './projection.mjs';
import {recipesEnabled,publicMeta,receipt,item,list,appendRecipe,minimal,algo} from './recipe-journal.mjs';
import {hash,sign,unsign,TTL} from '../assembly/proposal.mjs';
export async function enabled(env,db){
 return env.QUESTOES_VERSION_PREVIEW_ENABLED==='true'&&env.QUESTOES_COMPOSER_ENABLED==='true'&&
  !!db?.batch&&await hasLanes(db)&&await hasMixed(db);
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie',
 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
const prefix='/questoes/v1/versions/', tag='salta.qvp.intent.v1';
async function planned(snapshot,input,features){
 let result;
 try{result=simulateVersions({snapshot,...input,allowAuthored:features.mixed,includeKeys:false});}
 catch(e){if(e instanceof VersionPlanError)deny(409,e.code);throw e;}
 return publicPlan(snapshot,result);
}
const sealed=async(k,tag,value)=>(await sign(k,[tag,value])).split('.')[1];
async function handle(req,env){
 const u=new URL(req.url),op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['context','preview','recipes','recipe','save-recipe'].includes(op))deny(404,'not_found');
 if(u.protocol!=='https:'||u.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==u.origin)deny(403,'origin_denied');
 const post=['preview','save-recipe'].includes(op);
 if(req.method!==(post?'POST':'GET'))deny(405,'method_denied');
 const params=u.searchParams,extras=op==='save-recipe'?[]:op==='recipe'?['id']:op==='recipes'?['id','beforeAt','beforeId']:['id','version'];
 const keys=new Set([...scopeNames,...extras]);
 if(u.search.length>800||[...params].some(([k,v])=>!v||!keys.delete(k))||scopeNames.some(n=>!params.has(n)))deny(400,'invalid_query');
 const id=params.get('id'),raw=params.get('version'),version=Number(raw);
 if(op!=='save-recipe'&&!uuid.test(id??''))deny(400,'version_input_invalid');
 if((op==='context'||op==='preview')&&(!integer(version,1,500)||String(version)!==raw))deny(400,'version_input_invalid');
 let before=null;
 if(op==='recipes'&&(params.has('beforeAt')||params.has('beforeId'))){
  const at=params.get('beforeAt'),savedAt=Number(at),cursorId=params.get('beforeId');
  if(!integer(savedAt,1,Number.MAX_SAFE_INTEGER)||String(savedAt)!==at||!uuid.test(cursorId??''))deny(400,'recipe_input_invalid');
  before={savedAt,id:cursorId};
 }
 const db=env.QUESTOES_CATALOG_DB;
 if(!await enabled(env,db)||!env.QUESTOES_AUTH?.fetch)deny(503,'version_preview_disabled');
 const recipeOn=await recipesEnabled(env,db);
 if(['recipes','recipe','save-recipe'].includes(op)&&!recipeOn)deny(503,'version_recipes_disabled');
 const s=scopeFrom(params),cookie=cookieFrom(req),a=await authenticate(env,cookie);
 if(a.role!=='teacher')deny(403,'teacher_required');
 const g=await authorizedScope(db,a,s),features={extended:env.QUESTOES_COMPOSER_V2_ENABLED==='true',mixed:await authoringOn(env,db)};
 const secret=env.QUESTOES_VERSION_RECIPE_KEY;
 const fresh=async(catalog=false)=>{
  const next=await authenticate(env,cookie);assertSameActor(a,next);
  const live=await authorizedScope(db,next,s);
  if(live.epoch!==g.epoch||live.expires_at!==g.expires_at)deny(403,'authority_changed');
  if(catalog&&live.generation!==g.generation)deny(409,'version_catalog_changed');
 };
 const ctx=async()=>sealed(secret,'qvp-context-v1',[await hash(cookie),a.id,a.epoch,a.expires_at,scopeValues(s),g.epoch,g.expires_at]);
 if(op==='recipes'){
  const rows=await list(db,a,s,g,id,before);
  await fresh();
  const last=rows[9];return json({recipes:rows.slice(0,10).map(publicMeta),next:rows.length>10?{savedAt:last.saved_at,id:last.id}:null});
 }
 if(op==='recipe'){
  const row=await item(db,a,s,g,id);if(!row){await fresh();deny(404,'recipe_not_found');}
  const meta=publicMeta(row);
  try{
   if(row.algorithm!==algo)deny(409,'recipe_algorithm_unavailable');
   const read=await readSnapshot(db,a,s,g,row.draft_id,row.draft_version,features,{historical:true});
   if(await hash(read.snapshot)!==row.canonical_hash||JSON.stringify(read.seal)!==row.sealed)deny(409,'recipe_snapshot_changed');
   const configuration=normalize(JSON.parse(row.config));
   const plan=await planned(read.snapshot,configuration,features);
   if(await hash(minimal(plan))!==row.order_hash||JSON.stringify(minimal(plan))!==row.ordering)deny(409,'recipe_order_changed');
   await fresh(true);await read.finalCheck();
   return json({recipe:meta,available:true,configuration,plan});
  }catch(e){
   if(!(e instanceof CatalogFault)||![404,409].includes(e.status))throw e;
   await fresh();return json({recipe:meta,available:false});
  }
 }
 if(op==='save-recipe'){
  const x=await saveCommand(req);let intent;
  try{intent=await unsign(secret,x.proposal);}catch{deny(400,'recipe_input_invalid');}
  if(intent?.tag!==tag||intent.ctx!==await ctx()||!uuid.test(intent.id??'')||!integer(intent.v,1,500)||!integer(intent.expires,1,Number.MAX_SAFE_INTEGER))deny(403,'recipe_context_changed');
  const fingerprint=await hash([tag,x.id,x.requestId,x.proposal]);
  const result=async()=>{
   const r=await receipt(db,a,s,g,x.requestId);await fresh();if(!r)return null;
   if(r.fingerprint!==fingerprint||r.id!==x.id||r.draft_id!==intent.id||r.draft_version!==intent.v)deny(409,'recipe_request_conflict');
   return json({receipt:{...publicMeta(r),requestId:r.request_id}});
  };
  const prior=await result();if(prior)return prior;
  if(intent.expires<Date.now())deny(409,'recipe_preview_expired');
  if(intent.gen!==g.generation)deny(409,'version_catalog_changed');
  const cfg=normalize(intent.config),read=await readSnapshot(db,a,s,g,intent.id,intent.v,features);
  const plan=await planned(read.snapshot,cfg,features),order=minimal(plan),orderHash=await hash(order),canonicalHash=await hash(read.snapshot);
  if(intent.order!==orderHash||intent.seal!==await sealed(secret,'qvp-canon-v1',[canonicalHash,read.seal]))deny(409,'recipe_snapshot_changed');
  await fresh(true);
  if(intent.expires<Date.now())deny(409,'recipe_preview_expired');
  await appendRecipe(db,a,s,g,{...x,fingerprint,draftId:intent.id,version:intent.v,config:cfg,seal:read.seal,canonicalHash,orderHash,order});
  const saved=await result();if(saved)return saved;
  await fresh(true);deny(409,'recipe_commit_conflict');
 }
 const input=op==='preview'?await config(req):null;
 const read=await readSnapshot(db,a,s,g,id,version,features),snapshot=read.snapshot;
 const result=input?await planned(snapshot,input,features):context(snapshot);
 if(input&&recipeOn){
  const proposal=await sign(secret,{tag,ctx:await ctx(),id,v:version,gen:g.generation,config:input,
   expires:Date.now()+TTL,order:await hash(minimal(result)),seal:await sealed(secret,'qvp-canon-v1',[await hash(snapshot),read.seal])});
  if(proposal.length<=14400)result.proposal=proposal;else result.recipeUnavailable=true;
 }
 await fresh(true);await read.finalCheck();
 return json(result);
}
export default {async fetch(req,env){try{return await handle(req,env);}catch(e){return e instanceof CatalogFault?json({error:e.code},e.status):json({error:'version_preview_unavailable'},503);}}};
