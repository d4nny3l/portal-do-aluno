import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {nativeLoginFixture} from './native-login.mjs';
const require=createRequire(new URL('../../../../assessments-lab/package.json',import.meta.url));
const {build}=require('esbuild'),{Miniflare,convertV4MiniflareOptions}=require('miniflare');

// Test harness only. The internal probes below are never exposed by a Worker.
const harness=`
 import auth from '../../../../auth-worker/worker.js';
 export {SessionStore} from '../../../../auth-worker/worker.js';
 import stats from '../../../../stats-worker/worker.js';
 import {professorAccess} from '../professor-access.mjs';
 export default {fetch(r,e){
  const u=new URL(r.url);
  const env={...e};
  if(u.hostname==='off.invalid')env.QUEST_PILOT_ENABLED='false';
  if(u.hostname==='rotated.invalid')env.QUEST_PILOT_REVISION='2';
  if(u.hostname==='collision.invalid')env.QUEST_PILOT_A=e.PROFESSOR_PASSWORD;
  const access=professorAccess(auth,env);
  if(u.pathname==='/session')return access.questions.fetch(r);
  if(u.pathname==='/native')return auth.fetch(new Request('https://salta-auth/session',r),env);
  const AUTH=u.pathname.startsWith('/auth/')?access.professor:{fetch:x=>auth.fetch(x,env)};
  return stats.fetch(r,{AUTH});
 }};
`;
test('DEC82 | Professor and Banco share one session without granting administrative authority',async t=>{
 const origin='https://d4nny3l.github.io';
 const {accounts,options}=nativeLoginFixture('const AUTH_API_URL = "https://local.invalid/auth";','https://local.invalid');
 const admin={user:'fixture-admin',password:randomUUID(),challenge:accounts[0].challenge};
 const script=(await build({stdin:{contents:harness,resolveDir:fileURLToPath(new URL('.',import.meta.url))},
   bundle:true,write:false,format:'esm',platform:'browser'})).outputFiles[0].text;
 const worker={...options,bindings:{...options.bindings,PROFESSOR_USER:admin.user,PROFESSOR_PASSWORD:admin.password,
  QUEST_PILOT_ENABLED:'true',QUEST_PILOT_REVISION:'1',QUEST_PILOT_A:accounts[0].password,
  QUEST_PILOT_B:accounts[1].password,QUEST_PILOT_DENIED:accounts[2].password},
  script,modules:true,compatibilityDate:'2026-09-29',durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}};
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[worker]}));
 t.after(()=>mf.dispose());
 const call=(path,cookie='',host='stats.invalid',body)=>mf.dispatchFetch('https://'+host+path,{
  headers:{Origin:origin,Cookie:cookie,'CF-Connecting-IP':'127.0.0.1','Content-Type':'application/json'},
  ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const login=(account,host)=>call('/auth/login','',host,{username:account.user,password:account.password,
  turnstileToken:account.challenge,role:'admin',audience:'admin'});
 const enter=async account=>{
  const r=await login(account);
  assert.equal(r.status,200);
  const cookie=r.headers.getSetCookie().find(x=>x.startsWith('__Host-salta_session='));
  assert(cookie?.includes('HttpOnly')&&cookie.includes('Secure'));
  return cookie.split(';')[0];
 };
 const cookies=[];
 for(const account of accounts){
  const cookie=await enter(account);
  cookies.push(cookie);
  assert.equal((await (await call('/auth/session',cookie)).json()).user,account.user);
  const q=await call('/session',cookie);
  if(account===accounts[2])assert.equal(q.status,403);
  else assert.equal((await q.json()).user,account.user);
  for(const path of ['/native','/diario/frequencia/contrato','/admin/acessos-alunos'])
   assert.equal((await call(path,cookie)).status,401,path);
 }
 assert.equal(new Set(cookies).size,3);
 const privileged=await enter(admin);
 assert.equal((await call('/native',privileged)).status,200);
 assert.equal((await call('/session',privileged)).status,401);
 for(const host of ['off.invalid','collision.invalid','rotated.invalid']){
  assert.equal((await call('/session',cookies[0],host)).status,401);
  assert.equal((await call('/auth/session',cookies[0],host)).status,401);
  assert.equal((await call('/native',privileged,host)).status,200);
 }
 assert.equal((await login(accounts[0],'off.invalid')).status,401);
 assert.equal((await login({...accounts[0],password:accounts[1].password})).status,401);
 assert.equal((await call('/auth/logout',cookies[0],undefined,{})).status,200);
 assert.equal((await call('/session',cookies[0])).status,401);
 assert.equal((await call('/auth/session',cookies[0])).status,401);
 assert.equal((await call('/session',cookies[1])).status,200);
});
