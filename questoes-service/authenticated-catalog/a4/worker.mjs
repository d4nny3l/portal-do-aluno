import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,scopeValues,assertSameActor,authorizedScope} from '../authority.mjs';
import {enabled as authoringOn} from '../authoring/worker.mjs';
import {uuid} from '../authoring/contract.mjs';
import {recipesEnabled,item} from '../versions/recipe-journal.mjs';
import {readExactRecipe} from '../versions/read-recipe.mjs';
import {configured,hash,sign,unsign} from '../assembly/proposal.mjs';
import {display} from './display.mjs';
import {mode,letters,measurements} from './contract.mjs';
export const enabled=async(env,db)=>env.QUESTOES_A4_TECHNICAL_ENABLED==='true'&&env.QUESTOES_COMPOSER_ENABLED==='true'&&
 !!env.QUESTOES_A4_ENGINE?.fetch&&configured(env.QUESTOES_A4_TECHNICAL_KEY)&&await recipesEnabled(env,db);
const base='https://salta-a4-private.invalid',prefix='/questoes/v1/a4/',tag='salta.a4.technical.intent.v1',ttl=3*60*1000;
const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie',
 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}});
async function engine(env,path,data){
 const req=new Request(base+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
 const response=await env.QUESTOES_A4_ENGINE.fetch(req);
 const r=await response.json();
 if(response.ok)return r;
 if(response.status===409&&r.error==='a4_whole_item_no_fit')deny(409,r.error);
 deny(503,'a4_engine_unavailable');
}
async function handle(req,env){
 const u=new URL(req.url),op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
 if(!['source','arrange'].includes(op))deny(404,'not_found');
 if(u.protocol!=='https:'||u.origin!==env.QUESTOES_ADMITTED_ORIGIN||req.headers.get('Origin')!==u.origin)deny(403,'origin_denied');
 if(req.method!==(op==='arrange'?'POST':'GET'))deny(405,'method_denied');
 const keys=new Set([...scopeNames,'id','letter']),params=u.searchParams;
 if(u.search.length>800||[...params].length!==keys.size||[...params].some(([k,v])=>!v||!keys.delete(k)))deny(400,'invalid_query');
 const id=params.get('id'),letter=params.get('letter');
 if(!uuid.test(id??'')||!letters.includes(letter))deny(400,'a4_input');
 const db=env.QUESTOES_CATALOG_DB;
 if(!await enabled(env,db)||!env.QUESTOES_AUTH?.fetch)deny(503,'a4_preview_disabled');
 const scope=scopeFrom(params),cookie=cookieFrom(req),a=await authenticate(env,cookie);
 if(a.role!=='teacher')deny(403,'teacher_required');
 const g=await authorizedScope(db,a,scope),features={extended:env.QUESTOES_COMPOSER_V2_ENABLED==='true',mixed:await authoringOn(env,db)};
 const x=op==='arrange'?await measurements(req):null,secret=env.QUESTOES_A4_TECHNICAL_KEY;
 const ctx=(await sign(secret,['context',await hash(cookie),a.id,a.epoch,a.expires_at,scopeValues(scope),g.epoch,g.expires_at])).split('.')[1];
 let claim;
 if(x){
  try{claim=await unsign(secret,x.ticket);}catch{deny(400,'a4_input');}
  if(claim?.tag!==tag||claim.id!==id||claim.letter!==letter||claim.ctx!==ctx||claim.expires<Date.now())deny(409,'a4_source_changed');
  if(claim.generation!==g.generation)deny(409,'a4_source_changed');
 }
 const row=await item(db,a,scope,g,id);
 if(!row)deny(404,'recipe_not_found');
 let read;
 try{read=await readExactRecipe(db,a,scope,g,row,features);}catch(e){
  if(e instanceof CatalogFault&&[404,409].includes(e.status))deny(409,'a4_recipe_unavailable');
  throw e;
 }
 const {variant,items}=display(read,letter),{profile,header}=await engine(env,'/header');
 const geometry=await hash([profile,header.sha256]),visible=await hash(items);
 let payload;
 if(!x){
  const ticket=await sign(secret,{tag,id,letter,ctx,geometry,visible,version:row.draft_version,generation:g.generation,expires:Date.now()+ttl});
  payload={kind:'technical-only',physicalOutputProved:false,recipeId:id,draftVersion:row.draft_version,letter,fontMode:mode,
    profile,header,items,ticket};
 }else{
  if(claim.version!==row.draft_version||claim.visible!==visible||claim.geometry!==geometry||
  x.measurements.length!==items.length||!x.measurements.every((m,i)=>m.slotId===items[i].slotId))deny(409,'a4_source_changed');
  payload=await engine(env,'/layout',{variant,measurements:x.measurements,headerSha:header.sha256});
  if(payload.kind!=='technical-only'||payload.physicalOutputProved!==false||
    !Array.isArray(payload.logicalSlotOrder)||payload.logicalSlotOrder.length!==items.length||
    !payload.logicalSlotOrder.every((id,i)=>id===items[i].slotId))deny(503,'a4_engine_unavailable');
 }
 const next=await authenticate(env,cookie);assertSameActor(a,next);
 const grant=await authorizedScope(db,next,scope);
 if(grant.epoch!==g.epoch||grant.expires_at!==g.expires_at)deny(403,'authority_changed');
 if(grant.generation!==g.generation)deny(409,'a4_source_changed');
 await read.finalCheck();
 return reply(payload);
}
export default {async fetch(req,env){try{return await handle(req,env);}catch(e){return e instanceof CatalogFault?reply({error:e.code},e.status):reply({error:'a4_preview_unavailable'},503);}}};
