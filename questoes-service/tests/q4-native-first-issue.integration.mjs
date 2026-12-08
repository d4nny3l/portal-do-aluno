import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {migration,secret,seed,scope,definition} from '../../assessments-service/tests/helpers.mjs';
import {ASSESSMENT_LIFECYCLE_VERSION as version} from '../../corretor/v2/assessments/lifecycle.mjs';
import {LIMITERS,PORTAL_ORIGIN as origin} from '../../assessments-service/gateway-lifecycle.mjs';
import {objective,operation} from './fixtures/q4-native-issued-fixture.mjs';
import {validateDefinition} from '../../assessments-service/definition.mjs';

const require=createRequire(new URL('../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url)),local='https://native-first-synthetic.invalid';
const database='native-first-synthetic-disposable',purpose='synthetic-objective-first-issue-v1',id=()=>crypto.randomUUID();
const bundle=async(entry,external=[])=>(await build({entryPoints:[entry],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external})).outputFiles[0].text;
const row=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const n=async(db,table)=>Number((await row(db,`SELECT count(*) AS n FROM ${table}`)).n);

test('private RPC alone seals synthetic V4 and ordinary library stays byte-equivalent and isolated',async t=>{
 const state=await mkdtemp(join(tmpdir(),'salta-native-first-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(state,{recursive:true,force:true});});
 const [library,archived,issuer,custody]=await Promise.all([
  bundle(path('../../assessments-service/worker.mjs')),bundle(join(process.env.SALTA_NATIVE_ARCHIVE,'assessments-service/worker.mjs')),
  bundle(path('../../assessments-service/native-first-issue.mjs'),['cloudflare:workers']),bundle(path('../../assessments-service/custody/worker.mjs'),['cloudflare:workers'])]);
 const gw=(await build({stdin:{resolveDir:path('../../assessments-service/'),sourcefile:'isolated-gateway.mjs',contents:
 "import {createStatsGateway} from './gateway-lifecycle.mjs';export default createStatsGateway({fetch:()=>new Response(null,{status:404})});"},
 bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const ratelimits=Object.fromEntries(LIMITERS.map((k,i)=>[k,{namespace_id:String(987150+i),simple:{limit:120,period:60}}]));
 const provision=secret()+secret(),native={modules:true,compatibilityDate:'2026-10-01',bindings:{
  ENABLE_ASSESSMENTS:'true',ENABLE_ASSESSMENT_LIFECYCLE:'true',ASSESSMENT_RETENTION_POLICY:version,PORTAL_ORIGIN:origin,
  ASSESSMENT_KEYRING:JSON.stringify({1:secret()}),ASSESSMENT_ACTIVE_KEY_VERSION:'1'},
 d1Databases:{ASSESSMENTS_DB:database},serviceBindings:{AUTH:'auth',ASSESSMENT_CUSTODY:{name:'custody',entrypoint:'CustodyWriter'}}};
 const gateway=name=>({name,script:gw,modules:true,compatibilityDate:'2026-10-01',routes:['d4nny3l.github.io/*'],
  bindings:{PRIVATE_GATEWAY_ENABLED:'true',PRIVATE_LIFECYCLE_ENABLED:'true',PRIVATE_ASSESSMENTS_ORIGIN:name==='gateway'?'https://gateway':'https://archive-gateway'},ratelimits,
  serviceBindings:{AUTH:'auth-proxy',PRIVATE_ASSESSMENTS:name==='gateway'?'library':'archive-library'}});
 const authProxy=`export default {fetch(r,e){const u=new URL(r.url);if(u.origin!=='https://salta-auth'||u.pathname!=='/session'||r.headers.has('Origin'))return new Response('Invalid internal auth binding request',{status:403});return e.AUTH.fetch(r)}}`;
 const fixtureBindings={...native.bindings,AVS_NATIVE_ALLOWED:purpose,AVS_SYNTHETIC_ISSUE:'true',
  AVS_SYNTHETIC_SCOPE:Object.values(scope).join('/'),AVS_SYNTHETIC_ACTOR:'synthetic-teacher-a',AVS_SYNTHETIC_KEY:provision};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[
  gateway('gateway'),gateway('archive-gateway'),
  {...native,name:'library',script:library,routes:['d4nny3l.github.io/*'],bindings:{...native.bindings,PORTAL_ORIGIN:'https://gateway'}},
  {...native,name:'archive-library',script:archived,routes:['d4nny3l.github.io/*'],bindings:{...native.bindings,PORTAL_ORIGIN:'https://archive-gateway'}},
  {...native,name:'issuer-local',script:issuer,bindings:fixtureBindings},
  {...native,name:'issuer-off',script:issuer,bindings:{...fixtureBindings,AVS_SYNTHETIC_ISSUE:'false'}},
  {name:'rpc-harness',modules:true,compatibilityDate:'2026-10-01',
   script:`export default {fetch(r,e){const u=new URL(r.url),h=new Headers(r.headers),privateRequest=new Request('https://synthetic-issue-private.invalid/',{method:r.method,headers:h,body:r.method==='POST'?r.body:undefined});const binding=u.pathname==='/off'?e.OFF:e.ISSUER;return r.method==='POST'?binding.issue(privateRequest):binding.inspect(privateRequest,u.searchParams.get('id'),1)}}`,
   serviceBindings:{ISSUER:{name:'issuer-local',entrypoint:'SyntheticIssuer'},OFF:{name:'issuer-off',entrypoint:'SyntheticIssuer'}}},
  {name:'custody',script:custody,modules:true,compatibilityDate:'2026-10-01',bindings:{CUSTODY_DATABASE_ID:database,CUSTODY_CUSTODIAN:'synthetic-only'},
   d1Databases:{PRIMARY_ASSESSMENTS_DB:database},durableObjects:{JOURNAL:{className:'CustodyLedger',useSQLite:true}}},
  {name:'operator',script:'export default {fetch:(r,e)=>e.OPERATOR.fetch(r)}',modules:true,compatibilityDate:'2026-10-01',
   serviceBindings:{OPERATOR:{name:'custody',entrypoint:'CustodyOperator'}}},
  {name:'auth',script:readFileSync(path('../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}},
  {name:'auth-proxy',script:authProxy,modules:true,compatibilityDate:'2026-09-29',serviceBindings:{AUTH:'auth'}}
 ]});options.isolatedResourcePersistencePath=state;options.resourcePersistencePath=state;mf=new Miniflare(options);
 const db=await mf.getD1Database('ASSESSMENTS_DB','library');
 for(const source of [migration,readFileSync(path('../../assessments-service/migrations/0002_assessment_lifecycle.sql'),'utf8')])
  for(const stmt of source.replace(/^--.*$/gm,'').split(/;\s*(?=CREATE|DROP|ALTER|INSERT|PRAGMA|$)/u).map(x=>x.trim()).filter(Boolean))
   await db.exec(stmt.replace(/\s+/gu,' ')+';');
 await seed(db);
 const operator=await mf.getWorker('operator');
 for(const action of ['initialize','open']){
  const r=await operator.fetch('https://operator.invalid/',{method:'POST',body:JSON.stringify({action})});assert.equal(r.status,200,await r.text());
 }
 const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'),session=ns.get(ns.idFromName('salta-professor-sessions'));
 const token=async user=>{
  const value=secret(),r=await session.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({
   id:value,user,expiresAt:Math.floor(Date.now()/1000)+1800})});assert.equal(r.status,204);
  return '__Host-salta_session='+value;
 };
 const [teacher,nextSession,other]=await Promise.all([token('synthetic-login-a'),token('synthetic-login-a'),token('synthetic-login-b')]);
 const publicWorker=await mf.getWorker('gateway'),oldWorker=await mf.getWorker('archive-gateway'),rpc=await mf.getWorker('rpc-harness'),libraryWorker=await mf.getWorker('library');
 const common=(suffix,method='GET',payload=null,cookie=teacher,worker=publicWorker,originHeader=origin)=>worker.fetch(origin+'/assessments/v1/'+suffix,{
  method,headers:{...(originHeader?{Origin:originHeader}:{}),'CF-Connecting-IP':'192.0.2.177',...(cookie?{Cookie:cookie}:{}),...(payload?{'Content-Type':'application/json'}:{})},
  ...(payload?{body:JSON.stringify(payload)}:{})});
 const pending=(payload,cookie=teacher,disabled=false)=>rpc.fetch(local+(disabled?'/off':'/issue'),{method:'POST',
  headers:{...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const privateRead=(target,cookie=teacher)=>rpc.fetch(local+'/inspect?id='+target,{headers:{Cookie:cookie}});
 const expect=async(response,status)=>{const r=await response,body=await r.text();assert.equal(r.status,status,body);return [body,r.headers.get('Cache-Control')];};
 const parsed=async(r,status)=>JSON.parse((await expect(r,status))[0]);
 const stockID=id(),stock={...scope,requestId:id(),expectedRevision:0,status:'issued',definition:definition(),lifecycleVersion:version};
 const pathOf=x=>'assessments/'+x;
 await expect(common(pathOf(stockID),'PUT',stock,teacher,oldWorker,null),403);
 await expect(common(pathOf(stockID),'PUT',stock,teacher,oldWorker,'https://attacker.invalid'),403);
 await expect(libraryWorker.fetch(origin+'/assessments/v1/'+stockID,{method:'GET',headers:{Origin:origin,Cookie:teacher}}),403);
 await expect(common(pathOf(stockID),'PUT',stock,teacher,oldWorker),201);
 const oldReplay=await expect(common(pathOf(stockID),'PUT',stock,teacher,oldWorker),200);
 const oldDetail=await expect(common(pathOf(stockID), 'GET',null,teacher,oldWorker),200);
 assert.deepEqual(await expect(common(pathOf(stockID),'PUT',stock),200),oldReplay);
 assert.deepEqual(await expect(common(pathOf(stockID)),200),oldDetail);
 const make=objective([5,5,5,5]),sourceId=id(),source={...stock,requestId:id(),status:'draft',definition:make.source};
 await expect(common(pathOf(sourceId),'PUT',source,teacher,oldWorker),201);
 const exactSource=await expect(common(pathOf(sourceId)),200),storedSource=JSON.parse(exactSource[0]).record.definition;
 const issuedFromStored=structuredClone(storedSource),issueDate='2026-01-16';
 issuedFromStored.date=issueDate;issuedFromStored.manifest.header.date=issueDate;
 issuedFromStored.editorSnapshot.header.date=issueDate;issuedFromStored.editorSnapshot.fields.assessmentDate=issueDate;
 const withoutIdentity=structuredClone(issuedFromStored.manifest);delete withoutIdentity.identityCode.student;
 withoutIdentity.identityCode.columns.forEach(column=>column.printedDigit='');withoutIdentity.identityBubbles.forEach(bubble=>bubble.filled=false);
 let manifestHash=0xcbf29ce484222325n;for(const character of JSON.stringify(withoutIdentity)){manifestHash^=BigInt(character.charCodeAt(0));manifestHash=BigInt.asUintN(64,manifestHash*0x100000001b3n)}
 issuedFromStored.manifest.contentHash=manifestHash.toString(16).padStart(16,'0');
 const issued=validateDefinition(issuedFromStored).definition;
 const undated=x=>{const copy=structuredClone(x);delete copy.date;delete copy.manifest.contentHash;delete copy.manifest.header.date;delete copy.editorSnapshot.header.date;delete copy.editorSnapshot.fields.assessmentDate;return copy};
 assert.deepEqual(undated(issued),undated(storedSource));
 const op=()=>operation({sourceId,source:storedSource,issued,scope,key:provision});
 await expect(pending(await op()),503);
 const ddl=readFileSync(path('../../assessments-service/migrations/0003_synthetic_native_first_issue.sql'),'utf8');
 await db.batch(ddl.split(/^-- avs:stmt\s*$/mu).slice(1).map(x=>db.prepare(x.trim())));
 assert.deepEqual(await expect(common(pathOf(stockID),'PUT',stock),200),oldReplay);
 assert.deepEqual(await expect(common(pathOf(stockID)),200),oldDetail);
 await expect(common(pathOf(stockID)+'/revisions/1/print'),200);
 const newStock=id();await expect(common(pathOf(newStock),'PUT',{...stock,requestId:id()}),201);
 await expect(common('selections','POST',{requestId:id(),selectionId:id(),assessmentId:stockID,revision:1}),201);
 const good=await op();
 await expect(pending(good,teacher,true),503);await expect(pending(good,other),403);await expect(pending(good,null),401);
 await expect(common('synthetic-issue','POST',good),404);
 await expect(common(pathOf(good.id),'PUT',{...good.command,syntheticFirstIssue:good.permit}),400);
 assert.match(good.permit,/^[0-9a-f]{64}$/u);const forgedPermit=(good.permit[0]==='0'?'1':'0')+good.permit.slice(1);
 await expect(pending({...good,permit:forgedPermit}),403);
 const expired=await operation({sourceId,source:storedSource,issued,scope,key:provision,expires:Date.now()-2000});
 await expect(pending(expired),409);
 assert.throws(()=>objective([4,4,4,0]),/manual_or_unsupported_response/u);
 await db.exec("CREATE TRIGGER qa_force_seal_failure BEFORE INSERT ON avs_native_seals BEGIN SELECT RAISE(ABORT,'qa forced synthetic seal failure'); END;");
 const rejected=await op();
 const tables=['av_assessments','av_revisions','av_requests','av_lifecycle_fences','av_selections','avs_native_seals','av_retention_holds'];
 const counts=()=>Promise.all(tables.map(k=>n(db,k))),before=await counts();
 await expect(pending(rejected),503);
 assert.deepEqual(await counts(),before);
 assert.deepEqual(await expect(common(pathOf(sourceId)),200),exactSource);
 await db.exec('DROP TRIGGER qa_force_seal_failure;');

 const lost=await pending(good);assert.equal(lost.status,201,await lost.clone().text());await lost.arrayBuffer(); // intentionally discarded at caller
 const replayed=await parsed(pending(good,nextSession),200);assert.equal(replayed.replayed,true);assert.equal(replayed.id,good.id);
 const readback=await parsed(privateRead(good.id),200);assert.deepEqual(readback,{id:good.id,revision:1,status:'issued',purpose,
  manifestHash:make.issued.manifest.contentHash,proofHash:replayed.proofHash});
 assert.doesNotMatch(JSON.stringify(readback),/answers|definition|keys|correct/u);
 assert.equal(await n(db,'avs_native_seals'),1);assert.equal(await n(db,'av_retention_holds'),0);
 assert.equal(await n(db,'av_selections'),1);
 const revisions=await row(db,'SELECT status,encrypted_json FROM av_revisions WHERE assessment_id=?',good.id);
 assert.equal(revisions.status,'issued');assert.doesNotMatch(revisions.encrypted_json,/Questão sintética|Alternativa sintética|correct/u);
 for(const suffix of ['', '/revisions', '/revisions/1', '/revisions/1/print','/status'])await expect(common(pathOf(good.id)+suffix),404);
 await expect(common('selections','POST',{requestId:id(),selectionId:id(),assessmentId:good.id,revision:1}),404);
 await assert.rejects(db.prepare("INSERT INTO av_selections VALUES(?,?,?,?,?,?)").bind(id(),'synthetic-teacher-a',good.id,1,readback.manifestHash,'2026-01-16').run(),/synthetic outcome not selectable/u);
 assert(!JSON.parse((await expect(common('assessments'),200))[0]).assessments.some(x=>x.id===good.id));
 await expect(privateRead(good.id,other),403);
 await expect(common(pathOf(sourceId),'PUT',{...source,requestId:id(),expectedRevision:1}),503);
 assert.deepEqual(await expect(common(pathOf(sourceId)),200),exactSource);
 assert.equal(await n(db,'avs_native_seals'),1);
 assert.deepEqual(await expect(common(pathOf(stockID)),200),oldDetail);
});
