import {request} from 'node:https';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startApp} from './shell-loopback.mjs';
import {scopeA2 as shared,scopeB} from '../../tests/synthetic.mjs';

// Authenticate via the local Professor endpoint. Only Turnstile and account bindings are fixtures. These tests cover server authorization
// with synthetic principals, not live sign-in, cross-site cookies or deployed grants.
const command=(title,id=randomUUID(),expectedVersion=0)=>({
 id,title,expectedVersion,requestId:randomUUID(),slots:[]
});

async function principal(stage,name){
 const {user:username,password,challenge:turnstileToken}=stage.accounts.find(a=>a.user==='synthetic-'+name);
 const token=await new Promise((resolve,reject)=>{
  const req=request(stage.origin+'/auth/login',{method:'POST',rejectUnauthorized:false,
   headers:{Origin:stage.origin,'Content-Type':'application/json'}},res=>{
    res.resume();
    const raw=res.headers['set-cookie']?.find(value=>value.startsWith('__Host-salta_session='));
    if(res.statusCode!==200||!raw)return reject(Error('Local login failed: '+res.statusCode));
    resolve(raw.split(';')[0].slice('__Host-salta_session='.length));
   });
  req.on('error',reject);
  req.end(JSON.stringify({username,password,turnstileToken}));
 });
 const cookie='__Host-salta_session='+token;
 let continuity;
 const call=async(route,scope,body)=>{
  const path=scope?route+'?'+new URLSearchParams(scope):route;
  const headers={Origin:stage.origin,Cookie:cookie};
  if(route!=='capability'&&continuity)headers['X-Salta-Continuity']=continuity;
  if(body)headers['Content-Type']='application/json';
  const response=await stage.dispatch(path,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  assert.match(response.headers.get('Cache-Control')??'',/no-store/);
  return {status:response.status,data:await response.json()};
 };
 return {
  authenticated:async()=> (await stage.legacyAuth('session',cookie)).status===200,
  expire:()=>stage.expireTestSession(token),
  capability:()=>call('capability'),
  refresh:async()=>{
   const {status,data}=await call('capability');
   assert.equal(status,200);
   assert.equal(data.enabled,true);
   assert.equal(typeof data.continuity,'string');
   continuity=data.continuity;
   return data.scopes;
  },
  search:()=>call('catalog/search',shared),
  list:scope=>call('drafts',scope??shared),
  read:id=>call('draft',{...shared,id}),
  create:title=>call('draft/create',shared,command(title)),
  save:id=>call('draft/save',shared,command('Edição sintética',id,1))
 };
}

function refused(result,status,error){
 assert.equal(result.status,status);
 assert.deepEqual(result.data,{error});
}

async function checkPrivate(owner,own,other,title){
 const listing=await owner.list();
 assert.equal(listing.status,200);
 assert.deepEqual(listing.data.items.map(x=>[x.id,x.title]),[[own,title]]);
 const opened=await owner.read(own);
 assert.equal(opened.status,200);
 assert.deepEqual(opened.data.draft,{id:own,title,version:1,slots:[]});
 refused(await owner.read(other),404,'draft_not_found');
 refused(await owner.save(other),404,'draft_not_found');
}

async function checkBlocked(actor,id,status,error){
 refused(await actor.capability(),status,error);
 refused(await actor.search(),status,error);
 refused(await actor.list(),status,error);
 refused(await actor.read(id),status,error);
 refused(await actor.create('Tentativa recusada'),status,error);
 refused(await actor.save(id),status,error);
}

test('DEC80-B | autorização real do serviço local com contas sintéticas',async t=>{
 const stage=await startApp({nativeLogin:true,enabled:true,draftRecovery:true});
 t.after(()=>stage.close());
 const a=await principal(stage,'teacher-a'),b=await principal(stage,'teacher-b');
 for(const teacher of [a,b]){
  assert(await teacher.authenticated());
  const scopes=await teacher.refresh();
  assert(scopes.some(s=>Object.entries(shared).every(([k,v])=>s[k]===v)));
 }
 const alice=await a.create('Avaliação sintética A'),bruno=await b.create('Avaliação sintética B');
 assert.equal(alice.status,200);
 assert.equal(bruno.status,200);
 const first=alice.data.receipt.id,second=bruno.data.receipt.id;
 assert.notEqual(first,second);
 const snapshot=async()=> (await stage.db.prepare('SELECT owner_id, id, version, title FROM qcp_commits ORDER BY owner_id,id,version').all()).results;
 const original=await snapshot();
 assert.equal(original.length,2);

 await t.test('mesma instituição, turma e período, leitura e gravação privativas',async()=>{
  await checkPrivate(a,first,second,'Avaliação sintética A');
  await checkPrivate(b,second,first,'Avaliação sintética B');
  assert.deepEqual(await snapshot(),original);
 });
 await t.test('docente autenticado sem concessão não acessa diretamente o serviço',async()=>{
  const denied=await principal(stage,'no-entitlement');
  assert(await denied.authenticated());
  await checkBlocked(denied,first,403,'scope_denied');
  assert.deepEqual(await snapshot(),original);
 });
 await t.test('expiração da mesma sessão bloqueia leitura e escrita sem afetar o outro docente',async()=>{
  await a.expire();
  assert.equal(await a.authenticated(),false);
  await checkBlocked(a,first,401,'session_required');
  await checkPrivate(b,second,first,'Avaliação sintética B');
  assert.deepEqual(await snapshot(),original);
 });
 await t.test('revogação parcial invalida continuidade e restringe o acesso ao escopo remanescente',async()=>{
  const changed=await stage.db.prepare(`UPDATE qac_grants SET enabled=0,epoch=epoch+1
   WHERE principal_id='fixture-teacher-b' AND institution_id=? AND class_id=? AND period_id=?`)
   .bind(shared.institutionId,shared.classId,shared.periodId).run();
  assert.equal(changed.meta.changes,1);
  assert(await b.authenticated());
  refused(await b.list(),403,'session_changed');
  refused(await b.save(second),403,'session_changed');
  assert.deepEqual(await b.refresh(),[scopeB]);
  assert.equal((await b.list(scopeB)).status,200);
  refused(await b.read(second),403,'scope_denied');
  refused(await b.save(second),403,'scope_denied');
  assert.deepEqual(await snapshot(),original);
 });
 await t.test('revogação total bloqueia o Banco sem encerrar o login do Professor',async()=>{
  await stage.db.prepare("UPDATE qac_grants SET enabled=0,epoch=epoch+1 WHERE principal_id='fixture-teacher-b' AND enabled=1").run();
  assert(await b.authenticated());
  await checkBlocked(b,second,403,'scope_denied');
  assert.deepEqual(await snapshot(),original);
 });
});
