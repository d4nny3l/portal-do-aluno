import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {migration,secret,seed,scope,definition} from '../../assessments-service/tests/helpers.mjs';
import {createPrivateAssessmentClient} from '../../corretor/v2/assessments/private-client.mjs';
import {ASSESSMENT_LIFECYCLE_VERSION as version} from '../../corretor/v2/assessments/lifecycle.mjs';
import {EDITOR_SNAPSHOT_CAPABILITY} from '../../corretor/v2/assessments/editor-snapshot.mjs';
import {LIMITERS,PORTAL_ORIGIN as origin} from '../../assessments-service/gateway-lifecycle.mjs';
import {MULTI_KEY_CAPABILITY} from '../../assessments-service/definition.mjs';
import {syntheticNativeExample} from '../../plataforma/tests/salta-questoes-q4-c1-native-card.test.mjs';

const require=createRequire(new URL('../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
const local='https://q4-c1-workerd.invalid', database='q4-c1-synthetic-private-only';
const bundle=async(entry,external=[])=>(await build({entryPoints:[path(entry)],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external})).outputFiles[0].text;
const n=async(db,sql)=>Number(await db.prepare(sql).first('n'));

test('real local Auth/D1/Custody + unchanged client: new V4 draft, receipt+GET retry, original and denied context preserved',async t=>{
 const state=await mkdtemp(join(tmpdir(),'salta-q4-c1-synthetic-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(state,{recursive:true,force:true});});
 const [library,custody]=await Promise.all([bundle('../../assessments-service/worker.mjs'),bundle('../../assessments-service/custody/worker.mjs',['cloudflare:workers'])]);
 const gateway=(await build({stdin:{resolveDir:path('../../assessments-service/'),sourcefile:'q4-c1-gateway.mjs',contents:
   "import {createStatsGateway} from './gateway-lifecycle.mjs';export default createStatsGateway({fetch:()=>new Response('Non-library route blocked', {status:404})});"},
   bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const ratelimits=Object.fromEntries(LIMITERS.map((name,i)=>[name,{namespace_id:String(995101+i),simple:{limit:120,period:60}}]));
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[
  {name:'gateway',script:gateway,modules:true,compatibilityDate:'2026-10-01',
   bindings:{PRIVATE_GATEWAY_ENABLED:'true',PRIVATE_LIFECYCLE_ENABLED:'true',PRIVATE_ASSESSMENTS_ORIGIN:'https://gateway'},ratelimits,
   serviceBindings:{AUTH:'auth',PRIVATE_ASSESSMENTS:'library'}},
  {name:'library',script:library,modules:true,compatibilityDate:'2026-10-01',bindings:{ENABLE_ASSESSMENTS:'true',
   ENABLE_ASSESSMENT_LIFECYCLE:'true',ASSESSMENT_RETENTION_POLICY:version,PORTAL_ORIGIN:'https://gateway',
   ASSESSMENT_KEYRING:JSON.stringify({1:secret()}),ASSESSMENT_ACTIVE_KEY_VERSION:'1'},
   d1Databases:{ASSESSMENTS_DB:database},serviceBindings:{AUTH:'auth',ASSESSMENT_CUSTODY:{name:'custody',entrypoint:'CustodyWriter'}}},
  {name:'custody',script:custody,modules:true,compatibilityDate:'2026-10-01',bindings:{CUSTODY_DATABASE_ID:database,CUSTODY_CUSTODIAN:'synthetic-only'},
   d1Databases:{PRIMARY_ASSESSMENTS_DB:database},durableObjects:{JOURNAL:{className:'CustodyLedger',useSQLite:true}}},
  {name:'operator',script:'export default {fetch:(request,env)=>env.OPERATOR.fetch(request)}',modules:true,compatibilityDate:'2026-10-01',
   serviceBindings:{OPERATOR:{name:'custody',entrypoint:'CustodyOperator'}}},
  {name:'auth',script:readFileSync(path('../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}}
 ]});
 options.isolatedResourcePersistencePath=state;options.resourcePersistencePath=state;mf=new Miniflare(options);
 const db=await mf.getD1Database('ASSESSMENTS_DB','library');
 for(const source of [migration,readFileSync(path('../../assessments-service/migrations/0002_assessment_lifecycle.sql'),'utf8')]){
   for(const stmt of source.replace(/^--.*$/gm,'').split(/;\s*(?=CREATE|DROP|ALTER|INSERT|PRAGMA|$)/).map(x=>x.trim()).filter(Boolean))
     await db.exec(stmt.replace(/\s+/g,' ')+';');
 }
 await seed(db);
 const op=await mf.getWorker('operator');
 for(const action of ['initialize','open']){
  const rr=await op.fetch('https://operator.invalid/',{method:'POST',body:JSON.stringify({action})});
  assert.equal(rr.status,200,await rr.text());
 }
 const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'), sessions=ns.get(ns.idFromName('salta-professor-sessions'));
 const token=async user=>{
  const id=secret(),r=await sessions.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({id,user,expiresAt:Math.floor(Date.now()/1000)+1800})});
  assert.equal(r.status,204,await r.text());return id;
 };
 const [a,reopened,b]=await Promise.all([token('synthetic-login-a'),token('synthetic-login-a'),token('synthetic-login-b')]);
 const put=[];
 function client(session,{lost=null}={}){
  return createPrivateAssessmentClient({enabled:true,baseUrl:local+'/assessments/v1',
   fetchFn:async(url,opts)=>{
    const u=new URL(url),method=opts.method;
    assert.equal(u.origin,local);
    assert(['GET','PUT'].includes(method)&&!u.pathname.includes('/selections')&&
      !u.pathname.endsWith('/print'),'Only local native draft creation/readback is allowed.');
    if(method==='PUT'){
     const d=JSON.parse(opts.body);
     assert.equal(d.status,'draft');assert.equal(d.expectedRevision,0);
     put.push({path:u.pathname,body:opts.body});
    }
    const headers=new Headers(opts.headers);headers.set('Origin',origin);headers.set('CF-Connecting-IP','192.0.2.177');
    if(session)headers.set('Cookie','__Host-salta_session='+session);
    const r=await mf.dispatchFetch(local+u.pathname+u.search,{method,headers,body:opts.body}).catch(err=>{
     console.error('Local dispatch failed for '+method+' '+u.pathname+': '+err.message);throw err;
    });
    if(method==='PUT'&&lost?.once){lost.once=false;assert.equal(r.status,201);await r.arrayBuffer();throw Error('Lost local response after confirmed worker commit');}
    return r;
   }});
 }
 const sameFirst=client(a), another=client(b), second=client(reopened);
 const s=await sameFirst.session(), grants=await sameFirst.grants();
 assert.equal(s.principalId,'synthetic-teacher-a');
 assert.equal(s.multiKeyLibraryVersion,MULTI_KEY_CAPABILITY);assert.equal(s.editorSnapshotVersion,EDITOR_SNAPSHOT_CAPABILITY);
 assert.equal(s.assessmentLifecycleVersion,version);assert(grants.some(g=>Object.keys(scope).every(k=>g[k]===scope[k])));
 await assert.rejects(()=>client(null).session(),{status:401});
 const old=await sameFirst.saveAndVerify(sameFirst.prepareSave({definition:definition(),scope,status:'draft',lifecycleVersion:version}));
 const original=await sameFirst.open(old.receipt.id,1);
 const fixture=syntheticNativeExample(), proof=fixture.handoff.prepare(fixture.input);
 assert.equal(proof.issuable,false);
 const disconnected=client(a,{lost:{once:true}});
 const save=disconnected.prepareSave({definition:proof.privateDefinition,scope,expectedRevision:0,status:'draft',lifecycleVersion:version});
 await assert.rejects(()=>disconnected.saveAndVerify(save),{code:'network',retryable:true});
 const accepted=await second.saveAndVerify(save);
 assert.equal(accepted.receipt.replayed,true);assert.equal(accepted.receipt.revision,1);
 assert.notEqual(accepted.receipt.id,old.receipt.id);
 assert.equal(accepted.receipt.manifestHash,proof.publicProof.manifestHash);
 assert.deepEqual(accepted.record.definition,proof.privateDefinition);
 assert.deepEqual(await second.open(accepted.receipt.id,1),accepted.record);
 assert.deepEqual(put[1],put[2],'Same path, requestId/body, scope and expectedRevision after lost response.');
 assert.equal(await n(db,'SELECT count(*) AS n FROM av_assessments'),2);
 assert.equal(await n(db,'SELECT count(*) AS n FROM av_revisions'),2);
 assert.equal(await n(db,'SELECT count(*) AS n FROM av_requests'),2);
 assert.equal(await n(db,'SELECT count(*) AS n FROM av_selections'),0);
 assert.deepEqual(await second.open(old.receipt.id,1),original);
 const list=await second.list(null,scope);
 assert.doesNotMatch(JSON.stringify(list),/answers|editorSnapshot|Rubrica/);
 await assert.rejects(()=>another.open(accepted.receipt.id,1),{status:404});
 const outsider=second.prepareSave({definition:proof.privateDefinition,scope:{...scope,classId:'not-granted'},status:'draft',lifecycleVersion:version});
 await assert.rejects(()=>second.saveAndVerify(outsider),{status:403});
 await db.prepare("UPDATE av_grants SET enabled=0,epoch=2 WHERE principal_id='synthetic-teacher-a'").run();
 await assert.rejects(()=>second.open(accepted.receipt.id,1),{status:403});
 await assert.rejects(()=>second.saveAndVerify(save),{status:403});
 assert.equal(await n(db,'SELECT count(*) AS n FROM av_revisions'),2);
});
