// Synthetic HTTPS same-origin gateway; never a production entry point.
import {cookieFrom} from '../authority.mjs';

const apiPrefix='/stage/api';
const known=new Map([
 ['/session',['GET',[]]],['/grants',['GET',[]]],
 ['/catalog/search',['GET',['institutionId','classId','periodId','q','id','stage','topic','difficulty','bncc','limit','cursor']]],
 ['/catalog/item',['GET',['institutionId','classId','periodId','id','revision']]],
 ['/logout',['POST',[]]]
]);
const h={'Cache-Control':'no-store, private','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
const expired='__Host-salta_session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax';
const asJson=(body,status,more={})=>new Response(JSON.stringify(body),{status,headers:{...h,'Content-Type':'application/json; charset=utf-8',...more}});
const asset=(value,type)=>new Response(value,{headers:{...h,'Content-Type':type}});
export function createSyntheticStagingGateway({origin,upstreamOrigin,allowlistedAssets,assetBytes,authFetch,catalogFetch,enabled=()=>false}){
 if(new URL(origin).origin!==origin||!/^https:\/\/127\.0\.0\.1:\d+$/u.test(origin)||upstreamOrigin!=='https://questoes-staging-gateway.invalid')
   throw Error('Only dedicated staging loopback config is allowed.');
 return async request=>{
   const url=new URL(request.url),from=request.headers.get('Origin'),site=request.headers.get('Sec-Fetch-Site');
   if(url.origin!==origin||from&&from!==origin||site&&!['same-origin','none'].includes(site))return asJson({error:'origin_denied'},403);
   if(request.method==='GET'&&!url.search&&Object.hasOwn(allowlistedAssets,url.pathname)){
      const [file,type]=allowlistedAssets[url.pathname];return asset(await assetBytes(file),type);
   }
   if(!url.pathname.startsWith(apiPrefix+'/'))return asJson({error:'not_found'},404);
   const path=url.pathname.slice(apiPrefix.length),entry=known.get(path);
   if(!entry)return asJson({error:'not_found'},404);
   if(request.method!==entry[0])return asJson({error:'method_denied'},405);
   if(path!=='/logout'&&!enabled())return asJson({error:'catalog_disabled'},503);
   if(url.search.length>4000)return asJson({error:'invalid_query'},400);
   const fields=new Set();
   for(const [k] of url.searchParams){
     if(!entry[1].includes(k)||fields.has(k))return asJson({error:'invalid_query'},400);
     fields.add(k);
   }
   let cookie;
   try{cookie=cookieFrom(request);}catch{return asJson({error:'session_required'},401);}
   try{
     if(path==='/logout'){
       if(from!==origin)return asJson({error:'origin_denied'},403);
       const r=await authFetch(new Request('https://salta-auth/logout',{method:'POST',headers:{Cookie:cookie}}));
       if(r.status!==200||(await r.json().catch(()=>null))?.ok!==true)return asJson({error:'logout_unconfirmed'},503);
       return asJson({ok:true},200,{'Set-Cookie':expired});
     }
     const r=await catalogFetch(new Request(upstreamOrigin+'/questoes/v1'+path+url.search,{
       method:'GET',headers:{Cookie:cookie,Origin:upstreamOrigin,Accept:'application/json'}
     }));
     if(r.status>=300&&r.status<400||r.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return asJson({error:'catalog_unavailable'},503);
     const body=await r.json();
     if(!enabled())return asJson({error:'catalog_disabled'},503);
     return asJson(body,r.status);
   }catch{return asJson({error:'staging_unavailable'},503);}
 };
}
