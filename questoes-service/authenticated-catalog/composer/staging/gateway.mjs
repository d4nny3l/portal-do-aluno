import {createHmac,randomBytes} from 'node:crypto';
import {cookieFrom} from '../../authority.mjs';
const prefix='/stage/api/composer/', originFixture='https://questoes-staging-gateway.invalid';
const meta={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin, Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const reply=(b,s)=>new Response(JSON.stringify(b),{status:s,headers:meta});
export function createComposerBridge({origin,existing,dispatch,enabled=()=>false}){
 if(!/^https:\/\/127\.0\.0\.1:\d+$/u.test(origin))throw Error('Only synthetic HTTPS loopback');
 const key=randomBytes(32);
 const lease=cookie=>createHmac('sha256',key).update(cookie).digest('base64url');
 return async request=>{
   const url=new URL(request.url);
   if(!url.pathname.startsWith(prefix))return existing(request);
   const route=url.pathname.slice(prefix.length), from=request.headers.get('Origin'), site=request.headers.get('Sec-Fetch-Site');
   if(url.origin!==origin||(from&&from!==origin)||(site&&!['same-origin','none'].includes(site)))return reply({error:'origin_denied'},403);
   if(!['create','save','draft','availability'].includes(route))return reply({error:'not_found'},404);
   const mutation=['create','save'].includes(route);
   if(request.method!==(mutation?'POST':'GET'))return reply({error:'method_denied'},405);
   if(mutation&&from!==origin)return reply({error:'origin_denied'},403);
   if(!enabled())return reply({error:'composer_disabled'},503);
   let cookie;
   try{cookie=cookieFrom(request);}catch{return reply({error:'session_required'},401);}
   if(route==='availability'){
     if(url.search)return reply({error:'invalid_query'},400);
     const proxy=await existing(new Request(origin+'/stage/api/session',{headers:request.headers}));
     if(!enabled())return reply({error:'composer_disabled'},503);
     const session=await proxy.json();
     if(!proxy.ok)return reply(session,proxy.status);
     return session.role==='teacher'&&session.hasGrant===true?reply({available:true,lease:lease(cookie)},200):reply({error:'teacher_required'},403);
   }
   if(request.headers.get('X-Composer-Session')!==lease(cookie))return reply({error:'session_changed'},403);
   try{
     const r=await dispatch(originFixture+'/questoes/v1/composer/'+route+url.search,{
       method:request.method,headers:{Cookie:cookie,Origin:originFixture,Accept:'application/json',
       ...(mutation?{'Content-Type':request.headers.get('Content-Type')??''}:{})},
       ...(mutation?{body:await request.arrayBuffer()}:{})
     });
     if(!enabled())return reply({error:'composer_disabled'},503);
     if(r.status>=300&&r.status<400||r.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return reply({error:'composer_unavailable'},503);
     return reply(await r.json(),r.status);
   }catch{return reply({error:'composer_unavailable'},503);}
 };
}
