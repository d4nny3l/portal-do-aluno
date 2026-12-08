import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildBackend,verifyDependencies,matrix,sha256,ROOT} from '../build.mjs';
import {assertScope,assertMatrixUpdate,verifyScope,SCOPE_BASE} from '../integrity.mjs';
test('#81/Q2-A runtime graph pins all 21 inputs, 16 unchanged main dependencies, v4 contract evolution and the candidate bundle',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'salta-minimal-build-'));try{
  verifyScope();assert.equal(verifyDependencies().inputs.length,21);assert.equal(matrix.inputs.filter(x=>x.comparison==='identical').length,16);
  assert.equal(matrix.inputs.filter(x=>x.path.startsWith('assessments-service/')).length,5);
  const b=await buildBackend(dir);assert.equal(sha256(b.code),matrix.expectedBundleSha256);
  const repeated=await buildBackend(path.join(dir,'repeat'));assert.equal(repeated.code,b.code);assert.equal(repeated.manifest.artifactSha256,b.manifest.artifactSha256);
  assert.equal(b.manifest.deploymentPerformed,false);assert.equal(b.manifest.secretsIncluded,false);
  assert.ok(b.manifest.status.startsWith('candidate'));assert.ok(!b.manifest.inputs.some(x=>/tests|fixtures|stats-worker|auth-worker/.test(x.path)));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('source/dependency and scope mutations fail closed without weakening existing frontend guard',()=>{
 for(const p of ['stats-worker/worker.js','auth-worker/worker.js','corretor/v2/omr/render.mjs','plataforma/corretor-v2.css','plataforma/professor-theme.css','assessments-lab/crypto/encryption.js','assessments-service/migrations/0002.sql','assessments-service/wrangler.toml','assessments-service/deploy.mjs'])assert.throws(()=>assertScope([p]),/Forbidden/);
 assert.throws(()=>verifyDependencies(p=>p==='assessments-service/worker.mjs'?Buffer.from('unapproved'):readFileSync(path.join(ROOT,p))),/Unapproved/);
 assert.throws(()=>verifyDependencies(p=>p==='assessments-lab/crypto/encryption.js'?Buffer.from('unapproved'):readFileSync(path.join(ROOT,p))),/Unapproved/);
});
test('#136 incremental scope and historical matrix fail closed on unrelated changes',()=>{
 const before=JSON.parse(execFileSync('git',['show',SCOPE_BASE+':assessments-service/dependencies.json'],{cwd:ROOT,encoding:'utf8'}));
 const historicalMatrix=JSON.parse(execFileSync('git',['show','aa1c8faeef8003272b399679524f1ed1efd1c674:assessments-service/dependencies.json'],{cwd:ROOT,encoding:'utf8'}));
 assert.equal(assertMatrixUpdate(before,historicalMatrix),true);
 assert.doesNotThrow(()=>assertScope(['assessments-service/worker.mjs','assessments-service/dependencies.json','assessments-service/tests/lifecycle-d1.integration.mjs']));
 for(const p of ['plataforma/corretor-v2.html','laboratorio/salta-omr-capture-lab/js/app.js','assessments-service/gateway-lifecycle.mjs','assessments-service/custody/worker.mjs','assessments-service/migrations/0002_assessment_lifecycle.sql','assessments-service/build.mjs','.github/workflows/test-assessments-embedded.yml'])assert.throws(()=>assertScope([p]),/Forbidden/);
 for(const mutate of [
  m=>m.main=SCOPE_BASE,
  m=>m.backendSource=SCOPE_BASE,
  m=>m.inputs.find(x=>x.path==='assessments-service/custody-client.mjs').candidateBlob='0'.repeat(40),
  m=>m.inputs.find(x=>x.path==='assessments-service/worker.mjs').mainBlob='0'.repeat(40),
  m=>m.inputs.pop(),
 ]){const altered=structuredClone(historicalMatrix);mutate(altered);assert.throws(()=>assertMatrixUpdate(before,altered),/Unauthorized/)}
});
test('independent custody artifact and private/operator configurations are pinned and disjoint',async()=>{
 const {buildCustody}=await import('../custody/build.mjs'),{custodyConfig,operatorConfig,DATABASE_ID}=await import('../custody/config.mjs');
 const dir=await mkdtemp(path.join(tmpdir(),'salta-custody-build-'));try{
  const b=await buildCustody(dir);assert.equal(sha256(b.code),b.manifest.artifactSha256);assert.equal(b.manifest.inputs.length,2);
  const c=custodyConfig(path.join(dir,'custody.mjs')),o=operatorConfig();
  assert.equal(c.workers_dev,false);assert.equal(c.preview_urls,false);assert.deepEqual(c.routes,[]);assert.equal(c.d1_databases[0].database_id,DATABASE_ID);assert.deepEqual(c.migrations[0].new_sqlite_classes,['CustodyLedger']);
  assert.equal(c.vars.CUSTODY_CUSTODIAN,'SALTA-owner');assert.equal(o.services[0].entrypoint,'CustodyOperator');assert.equal(o.services[0].remote,true);assert.equal(o.workers_dev,false);assert.deepEqual(o.routes,[]);assert(!o.durable_objects);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('E3-03 exact matrix permits only worker/definition evolution and rejects unrelated pins or scopes',async()=>{
 const {verifyE303Matrix,verifyQ2AMatrix,assertE303Context,E303_BASE}=await import('../../scripts/verify-e3-03-scope.mjs');
 const verifyCandidateMatrix=matrix.stage==='q2a-e3-03'?verifyQ2AMatrix:verifyE303Matrix;
 assert.equal(verifyCandidateMatrix(matrix),true);
 for(const change of [m=>m.main='0'.repeat(40),m=>m.inputs.pop(),m=>m.inputs.find(x=>x.path==='assessments-service/definition.mjs').sha256='0'.repeat(64),m=>m.inputs.find(x=>x.path==='assessments-service/custody-client.mjs').candidateBlob='0'.repeat(40),m=>m.inputs.find(x=>x.path==='assessments-service/worker.mjs').mainBlob='0'.repeat(40)]){
  const changed=structuredClone(matrix);change(changed);assert.throws(()=>verifyCandidateMatrix(changed));
 }
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:ROOT,encoding:'utf8'}).trim(),repo={full_name:'d4nny3l/portal-do-aluno'};
 const event={repository:repo,pull_request:{number:180,head:{ref:'codex/cor-e3-03',sha:head,repo},base:{ref:'main',sha:E303_BASE,repo}}};assert.doesNotThrow(()=>assertE303Context(event));
 for(const change of [e=>e.pull_request.number=179,e=>delete e.pull_request.number,e=>e.pull_request.head.ref='other',e=>e.pull_request.base.sha='0'.repeat(40),e=>e.repository.full_name='other/repo']){const e=structuredClone(event);change(e);assert.throws(()=>assertE303Context(e));}
});

test('Q2-A E3-03 extension pins the exact Worker successor and preserves every other published protected source',async()=>{
 const {verifyQ2AScope,verifyQ2AMatrix}=await import('../../scripts/verify-e3-03-scope.mjs');
 assert.equal(verifyQ2AScope(),true);
 assert.equal(verifyQ2AMatrix(matrix),true);
 const altered=structuredClone(matrix);
 altered.inputs.find(x=>x.path==='assessments-service/native-persistence.mjs').candidateBlob='0'.repeat(40);
 assert.throws(()=>verifyQ2AMatrix(altered));
});
