import {CatalogFault,deny,cookieFrom,authenticate,scopeNames,scopeFrom,assertSameActor,authorizedScope,authorizedGrants} from '../authority.mjs';
import {configuredCursorSecret,cursorContext,cursorRead,cursorWrite,parseSearch,parseRef} from '../queries.mjs';

import {searchV2,pinnedV2} from './queries-v2.mjs';
import {detailV2} from './projection.mjs';
import {stimulusSchema,materializeStimuli} from './stimulus-read.mjs';
import {mediaEnabled,requestedAsset,verifyMedia} from './media/reader.mjs';
import {requireFamilyGuard} from './readiness.mjs';
const capability='salta-questions-read-only-catalog-v2-formats';
const prefix='/questoes/v2';
const routes=new Map([
 [prefix+'/session',[]],[prefix+'/grants',[]],
 [prefix+'/catalog/search',[...scopeNames,'q','id','stage','topic','difficulty','bncc','limit','cursor']],
 [prefix+'/catalog/item',[...scopeNames,'id','revision']],
 [prefix+'/catalog/media',[...scopeNames,'id','revision','sourceKind','sourceId','sourceRevision','assetId']]
]);
const headers=Object.freeze({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private',
 'Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validOrigin(origin){
 try{const x=new URL(origin);return x.protocol==='https:'&&x.origin===origin;}catch{return false;}
}
function authorizedEnv(env){
 if(env.QUESTOES_FORMATS_CATALOG_ENABLED!=='true')deny(503,'formats_catalog_disabled');
 if(env.QUESTOES_READ_ONLY_ENABLED!=='true'||!validOrigin(env.QUESTOES_ADMITTED_ORIGIN)||
  !env.QUESTOES_AUTH?.fetch||!env.QUESTOES_CATALOG_DB?.prepare||!configuredCursorSecret(env.QUESTOES_CURSOR_SIGNING_SECRET))deny(503,'catalog_disabled');
}
function parameters(url,names){
 if(url.search.length>4000)deny(400,'invalid_query');
 const seen=new Set();
 for(const [k,v] of url.searchParams){
   if(!names.includes(k)||seen.has(k)||v==='')deny(400,'invalid_query');
   seen.add(k);
 }
 return url.searchParams;
}
const metadataScope=c=>Object.fromEntries(scopeNames.map(k=>[k,c[k]]));
async function handle(request,env){
 const url=new URL(request.url),names=routes.get(url.pathname);
 if(!names)deny(404,'not_found');
 authorizedEnv(env);
 if(url.protocol!=='https:'||request.headers.get('Origin')!==env.QUESTOES_ADMITTED_ORIGIN)deny(403,'origin_denied');
 if(request.method!=='GET')deny(405,'method_denied');
 const cookie=cookieFrom(request), db=env.QUESTOES_CATALOG_DB;
 const actor=await authenticate(env,cookie), p=parameters(url,names);
 await requireFamilyGuard(db);
 const freshActor=async()=>{const fresh=await authenticate(env,cookie);assertSameActor(actor,fresh);return fresh;};
 if(url.pathname.endsWith('/session')||url.pathname.endsWith('/grants')){
   const list=await authorizedGrants(db,actor);
   const second=await authorizedGrants(db,await freshActor());
   if(!same(list,second))deny(403,'authority_changed');
   return url.pathname.endsWith('/session')?json({authenticated:true,capability,role:actor.role,hasGrant:list.length>0}):
     json({grants:list.map(metadataScope)});
 }
 const scope=scopeFrom(p), grant=await authorizedScope(db,actor,scope);
 const adopted=await stimulusSchema(db), media=await mediaEnabled(env);
 // Verify live Auth before final D1 authority/generation check. These are
 // point-in-time reads, not a distributed transaction with logout.
 const stillAuthorized=async()=>{
   const second=await authorizedScope(db,await freshActor(),scope);
   if(second.epoch!==grant.epoch||second.expires_at!==grant.expires_at)deny(403,'authority_changed');
   if(second.generation!==grant.generation)deny(409,'catalog_snapshot_changed');
 };
 if(url.pathname.endsWith('/catalog/search')){
   const q=parseSearch(p), sig='v2:'+(await cursorContext(actor,scope,grant,q,cookie)), secret=env.QUESTOES_CURSOR_SIGNING_SECRET;
   const last=await cursorRead(secret,q.cursor,sig), result=await searchV2(db,actor,scope,grant,q,last,adopted,media);
   const next=result.more?await cursorWrite(secret,result.items.at(-1).id,sig):null;
   await stillAuthorized();return json({scope,items:result.items,cursor:next});
 }
 const asset=url.pathname.endsWith('/catalog/media')?requestedAsset(p):null;
 const item=await pinnedV2(db,actor,scope,grant,parseRef(p),adopted,media);
 const projected=item?await materializeStimuli(db,scope,detailV2(item),adopted):null;
 if(!projected){await stillAuthorized();deny(404,'item_not_found');}
 const verified=await verifyMedia(env,scope,projected,media,asset);
 await stillAuthorized();
 if(asset)return new Response(verified,{headers:{...headers,'Content-Type':'image/png','Cross-Origin-Resource-Policy':'same-origin'}});
 return json({scope,item:verified});
}
export default {async fetch(request,env){
 try{return await handle(request,env);}catch(error){
   if(error instanceof CatalogFault)return json({error:error.code},error.status);
   // Do not reflect SQL, cookie, search data, storage keys, or upstream errors.
   return json({error:'catalog_unavailable'},503);
 }
}};
