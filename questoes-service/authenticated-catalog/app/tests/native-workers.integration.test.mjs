import {composePilot} from '../dec83-package.mjs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {nativeLoginFixture} from './native-login.mjs';
const require=createRequire(new URL('../../../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const script=name=>readFileSync(new URL('../../../../'+name+'-worker/worker.js',import.meta.url),'utf8');
const origin='https://d4nny3l.github.io',host='https://salta-stats.dannyel-moises.workers.dev';
const scope='?institutionId=inst-norte&classId=turma-dois&periodId=periodo-dois';
const api='/salta-questoes/api/';
for(const packaged of [false,true,'single'])test(packaged==='single'?'DEC83 | single-file gateway preserves historical routing and pilot isolation':packaged?'DEC83 | composed gateway preserves private assessments, administrative isolation and the pilot':'DEC83 | protected Workers serve the native pilot, never the administrative data',async t=>{
 const files=packaged?await composePilot():null;
 const privateCalls=[];
 if(packaged==='single'){
  const code=files['stats-gateway.mjs'];
  assert.equal(createHash('sha256').update(code).digest('hex'),'b92ee012574cae8799c31cfd17f128613ca086ca0860546d814cd0eaa2b36c9e');
  const [before,after]=code.split('export default (function(legacy){\n');
  assert.equal(before+'export {\n  lifecycle_entry_default as default\n};\n',files['stats-lifecycle-candidate.mjs']);
  assert.equal(after,files['stats-entry.mjs'].split('\n').slice(1).join('\n').replace('export default ','return ')+'\n})(lifecycle_entry_default);\n');
 }
 if(packaged)assert.equal(createHash('sha256').update(files['stats-entry.mjs']).digest('hex'),'75d06498450f8b08aebf9692c3c41f4a54d958138e25f051416f2f45ed10eb68');
 const {accounts,options}=nativeLoginFixture('const AUTH_API_URL = "https://local.invalid/auth";','https://local.invalid');
 const admin={user:'fixture-legacy',password:randomUUID(),challenge:accounts[0].challenge};
 const common={modules:true,compatibilityDate:'2026-09-29'};
 const config=(version,revision,enabled='true',offset=0)=>convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[
  {...common,name:'stats',...(packaged?{
    modules:(packaged==='single'?['stats-gateway.mjs']:['stats-entry.mjs','stats-lifecycle-candidate.mjs']).map(path=>({type:'ESModule',path,contents:files[path]})),
    ratelimits:Object.fromEntries(['PRIVATE_ACCOUNT_LIMITER','PRIVATE_IP_LIMITER','PRIVATE_WRITE_LIMITER','PRIVATE_PRINT_LIMITER'].map((k,i)=>[k,{namespace_id:String(11+i),simple:{limit:60,period:60}}]))
   }:{script:script('stats')}),
   bindings:{QUEST_NATIVE_ENABLED:enabled,QUEST_VERSION:{id:version},PRIVATE_GATEWAY_ENABLED:'true',PRIVATE_LIFECYCLE_ENABLED:'true'},
   serviceBindings:{AUTH:'auth',PRIVATE_ASSESSMENTS:async req=>{
    privateCalls.push([new URL(req.url).pathname,req.headers.get('X-Salta-Assessment-Lifecycle')]);
    return Response.json({synthetic:true});
   }},outboundService:()=>new Response(null,{status:403})},
  {...common,...options,name:'auth',script:(packaged?files['auth-entry.mjs']:script('auth'))+(offset?'\nconst now=Date.now;Date.now=()=>now()+'+offset+';':''),durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}},
   bindings:{...options.bindings,PROFESSOR_USER:admin.user,PROFESSOR_PASSWORD:admin.password,
    QUEST_NATIVE_ENABLED:enabled,QUEST_PILOT_REVISION:String(revision),QUEST_VERSION:{id:'auth-version'}}}
 ]});
 const mf=new Miniflare(config('first',1));
 t.after(()=>mf.dispose());
 const send=(path,cookie='',body,headers={},method=body?'POST':'GET')=>mf.dispatchFetch(host+path,{
  method,headers:{Origin:origin,Cookie:cookie,'CF-Connecting-IP':'127.0.0.1',...(body?{'Content-Type':'application/json'}:{}),...headers},
  ...(body?{body:JSON.stringify(body)}:{})});
 const panel=cookie=>send('/auth/session',cookie,null,{Accept:'application/vnd.salta.professor+json, application/json'});
 async function login(a,expected=200){
  const r=await send('/auth/login','',{username:a.user,password:a.password,turnstileToken:a.challenge});
  assert.equal(r.status,expected);
  if(expected!==200)return;
  const cookie=r.headers.getSetCookie().find(x=>x.startsWith('__Host-salta_session=')).split(';')[0];
  assert.equal((await send('/auth/session',cookie)).status,a===admin?200:401);
  const me=await panel(cookie);
  assert.equal(me.status,200);
  const data=await me.json();
  assert.equal(data.user,a.user);
  assert.equal(data.questPilot===true,a!==admin);
  assert.equal(data.questAllowed===true,accounts.slice(0,2).includes(a));
  return cookie;
 }
 const a=await login(accounts[0]),b=await login(accounts[1]),c=await login(accounts[2]),owner=await login(admin);
 const capability=cookie=>send(api+'capability',cookie);
 const headers={'Access-Control-Request-Headers':'x-salta-continuity, content-type','Access-Control-Request-Method':'POST'};
 const pre=await send(api+'draft/create','',null,headers,'OPTIONS');
 assert.equal(pre.status,204);
 assert.equal(pre.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal(pre.headers.get('Access-Control-Allow-Credentials'),'true');
 assert.equal((await send(api+'draft/create','',null,{...headers,Origin:'https://outside.invalid'},'OPTIONS')).status,403);
 assert.equal((await capability(c)).status,403);
 assert.equal((await capability(owner)).status,401);
 assert.equal((await capability('')).status,401);
 for(const who of [a,b,c])for(const route of ['/diario/frequencia/contrato','/admin/acessos-alunos'])
  assert.equal((await send(route,who)).status,401);
 if(packaged){
  for(const who of [a,b,c])assert.equal((await send('/assessments/v1/session',who)).status,401);
  assert.deepEqual(privateCalls,[]);
  assert.equal((await send('/assessments/v1/session',owner)).status,200);
  assert.deepEqual(privateCalls,[['/assessments/v1/session','salta-assessment-lifecycle-v1']]);
 }
 const bind=async cookie=>{
  const cap=await capability(cookie);
  assert.equal(cap.status,200);
  const {continuity}=await cap.json();
  return (path,body,suffix='')=>send(api+path+scope+suffix,cookie,body,{'X-Salta-Continuity':continuity});
 };
 const alice=await bind(a),bob=await bind(b);
 const make=title=>({id:randomUUID(),requestId:randomUUID(),title,expectedVersion:0,slots:[]});
 const one=make('A'),two=make('B');
 assert.equal((await alice('draft/create',one)).status,200);
 assert.equal((await bob('draft/create',two)).status,200);
 assert.equal((await alice('draft/create',one)).status,200);
 for(const [actor,own,other] of [[alice,one,two],[bob,two,one]]){
  assert.deepEqual((await (await actor('drafts')).json()).items.map(d=>d.id),[own.id]);
  assert.equal((await actor('draft',null,'&id='+other.id)).status,404);
  assert.equal((await actor('draft/save',{...other,expectedVersion:1,requestId:randomUUID()})).status,404);
 }
 const question=(await (await alice('catalog/search')).json()).items[0];
 const save={...one,expectedVersion:1,requestId:randomUUID(),slots:[{slotId:randomUUID(),questionId:question.id,revision:1,pointsMills:1000}]};
 assert.equal((await alice('draft/autosave',save)).status,200);
 assert.equal((await alice('draft/save',{...save,requestId:randomUUID()})).status,409);
 assert.equal((await send(api+'draft/create'+scope,c,one)).status,403);
 assert.equal((await send(api+'drafts'+scope,a)).status,403);
 assert.equal((await send('/auth/logout',a,{})).status,200);
 assert.equal((await capability(a)).status,401);
 assert.equal((await capability(b)).status,200);
 await mf.setOptions(config('off',1,'false'));
 assert.equal((await capability(b)).status,404);
 if(packaged){
  assert.equal((await send('/auth/session',owner)).status,200);
  assert.equal((await send('/assessments/v1/session',owner)).status,200);
  assert.equal(privateCalls.length,2);
 }
 await mf.setOptions(config('second',1));
 assert.equal((await capability(b)).status,403);
 await login(accounts[1],403);
 await mf.setOptions(config('second',2));
 const fresh=await login(accounts[0]);
 const reopened=await bind(fresh);
 assert.equal((await (await reopened('draft',null,'&id='+one.id)).json()).draft.version,2);
 assert.equal((await capability(b)).status,401);
 assert.equal((await send('/auth/session',owner)).status,200);
 // Advance only the test runtime clock, preserving the session and revision.
 await mf.setOptions(config('second',2,'true',1801000));
 assert.equal((await panel(fresh)).status,401);
 assert.equal((await capability(fresh)).status,401);
 assert.equal((await reopened('drafts')).status,401);
 assert.equal((await reopened('draft/create',make('expired'))).status,401);
});
