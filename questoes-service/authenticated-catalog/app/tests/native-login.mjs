// Loopback only. No live identity provider, credentials or challenge traffic.
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';

export function nativeLoginFixture(html,legacyOrigin){
 const challenge=randomUUID();
 const accounts=['teacher-a','teacher-b','no-entitlement'].map(name=>({user:'synthetic-'+name,password:randomUUID(),challenge}));
 const passwords={QUEST_PILOT_ENABLED:'true',QUEST_PILOT_REVISION:'1',
  QUEST_PILOT_A:accounts[0].password,QUEST_PILOT_B:accounts[1].password,QUEST_PILOT_DENIED:accounts[2].password};
 const source='const AUTH_API_URL = "'+legacyOrigin+'/auth";';
 assert.equal(html.split(source).length,2);
 const page=html.replace(source,'const AUTH_API_URL = "/auth";');
 const limits=namespace_id=>({namespace_id,simple:{limit:10,period:60}});
 const options={
  bindings:{...passwords,PROFESSOR_USER:'fixture-admin',PROFESSOR_PASSWORD:randomUUID(),TURNSTILE_SECRET_KEY:randomUUID()},
  ratelimits:{LOGIN_IP_LIMITER:limits('1'),LOGIN_ACCOUNT_LIMITER:limits('2')},
  outboundService:async request=>{
   if(request.url!=='https://challenges.cloudflare.com/turnstile/v0/siteverify'||request.method!=='POST')
    return new Response(null,{status:403});
   const body=await request.json();
   return Response.json({success:body.response===challenge&&body.secret===options.bindings.TURNSTILE_SECRET_KEY,
    hostname:'d4nny3l.github.io',action:'professor_login'});
  }
 };
 async function serve(req,u,stats,reply){
  const method=new Map([['/auth/login','POST'],['/auth/session','GET'],['/auth/logout','POST']]).get(u.pathname);
  if(!method||u.search||method!==req.method)return reply('',404);
  if(method==='POST'&&req.headers.origin!==u.origin)return reply('',403);
  const chunks=[];let length=0;
  for await(const c of req){length+=c.length;if(length>4096)return reply('',413);chunks.push(c);}
  const headers={'CF-Connecting-IP':'127.0.0.1','Content-Type':'application/json'};
  if(req.headers.origin)headers.Origin=req.headers.origin;
  if(req.headers.cookie)headers.Cookie=req.headers.cookie;
  const r=await stats.fetch(u.href,{method,headers,...(length?{body:Buffer.concat(chunks)}:{})});
  const out={'Content-Type':'application/json'};
  const cookies=r.headers.getSetCookie();
  if(cookies.length)out['Set-Cookie']=cookies;
  return reply(await r.text(),r.status,out);
 }
 return {page,options,serve,accounts,account:accounts[1]};
}
