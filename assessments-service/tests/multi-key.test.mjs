import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotFixture} from './editor-snapshot.test.mjs';
import {harness,packet} from './helpers.mjs';
import {validateDefinition,MULTI_KEY_SCHEMA,MULTI_KEY_CAPABILITY,MAX_MULTI_KEY_BYTES} from '../definition.mjs';
export function multiKeyFixture(){
 const d=snapshotFixture().definition;
 const sharedScoring={blocks:d.blocks,display:d.display,revision:1};
 const keys=['A','B','C'].map((name,i)=>({keyId:crypto.randomUUID(),name,keyRevision:1,scoringMode:i?'custom':'shared',customScoring:i?{blocks:d.blocks.map(b=>({...b,valueUnits:String((i+1)*30000)})),display:{score:'both',scoreDecimals:i-1},revision:1}:null,answers:d.answers.map(a=>({...a,correct:['A','B','C'][i]}))}));
 return {schemaVersion:MULTI_KEY_SCHEMA,title:d.title,subject:d.subject,kind:d.kind,date:d.date,manifest:d.manifest,editorSnapshot:d.editorSnapshot,sharedScoring,keys};
}
test('v4 preserves complete ordered keys, rejects incomplete/extra/ambiguous state, budgets UTF8',()=>{
 const d=multiKeyFixture();assert.deepEqual(validateDefinition(d).definition,d);assert.equal(validateDefinition(d).totalUnits,null);
 for(const mutate of [x=>x.keys.pop()&&x.keys[0].answers.pop(),x=>x.keys[1].keyId=x.keys[0].keyId,x=>x.keys[0].answers.reverse(),x=>x.keys[0].session='forbidden',x=>x.keys[0].keyRevision=0,x=>x.keys[1].customScoring.blocks[0].questionIds.reverse(),x=>x.keys[1].customScoring.display.scoreDecimals=3,x=>x.keys=[],x=>x.sharedScoring.blocks[0].valueUnits='0']){
  const bad=structuredClone(d);mutate(bad);assert.throws(()=>validateDefinition(bad));
 }
 const huge=structuredClone(d);huge.title='é'.repeat(MAX_MULTI_KEY_BYTES);assert.throws(()=>validateDefinition(huge));
});
test('v4 encrypted persistence, second authenticated session, duplicate, isolation, downgrade and valid historical replay',async t=>{
 const h=await harness();t.after(h.close);const id=crypto.randomUUID(),old=snapshotFixture().definition,p0=packet(0,{definition:old});
 assert.equal((await h.request('/assessments/'+id,{method:'PUT',data:p0})).status,201);
 const d=multiKeyFixture(),p=packet(1,{definition:d});assert.equal((await h.request('/assessments/'+id,{method:'PUT',data:p})).status,201);
 const get=await(await h.request('/assessments/'+id,{actor:'second'})).json();assert.deepEqual(get.record.definition,d);
 assert.equal((await h.request('/assessments/'+id,{actor:'b'})).status,404);
 assert.equal((await h.request('/assessments/'+id,{method:'PUT',data:p0})).status,200);
 const downgrade=await h.request('/assessments/'+id,{method:'PUT',data:packet(2,{definition:old})});assert.equal(downgrade.status,409);assert.equal((await downgrade.json()).code,'multi_key_required');
 const copy=crypto.randomUUID();assert.equal((await h.request('/assessments/'+id+'/duplicate',{method:'POST',data:{requestId:crypto.randomUUID(),newId:copy,sourceRevision:2}})).status,201);
 assert.deepEqual((await(await h.request('/assessments/'+copy)).json()).record.definition,d);
 const list=await(await h.request('/assessments')).json();assert.ok(list.assessments.every(a=>!Object.hasOwn(a,'totalUnits')));
 assert.ok(!JSON.stringify(list).includes('answers'));assert.ok(!JSON.stringify(list).includes('keys'));
 const print=await(await h.request('/assessments/'+id+'/revisions/2/print')).json();assert.ok(print.svg);assert.ok(!JSON.stringify(print).includes('correct'));
 assert.equal((await(await h.request('/session')).json()).multiKeyLibraryVersion,MULTI_KEY_CAPABILITY);
 assert.ok(!h.db.sqlite.prepare('SELECT encrypted_json FROM av_revisions WHERE assessment_id=? AND revision=2').get(id).encrypted_json.includes('customScoring'));
});
test('v4 byte budget fits HTTP and encrypted D1 row; oversize, CAS failure and revocation never partially persist',async t=>{
 const h=await harness();t.after(h.close);
 const d=multiKeyFixture(),key={...d.keys[0],name:'é'.repeat(160)},size=x=>Buffer.byteLength(JSON.stringify(x));
 d.keys=[];const count=Math.floor((MAX_MULTI_KEY_BYTES-size(d))/(size(key)+1));
 d.keys=Array.from({length:count},()=>({...structuredClone(key),keyId:crypto.randomUUID()}));
 assert.ok(size(d)<=MAX_MULTI_KEY_BYTES);assert.ok(size(d)>MAX_MULTI_KEY_BYTES-1000);
 const id=crypto.randomUUID(),p=packet(0,{definition:d});assert.ok(size(p)<1_000_000);
 const response=await h.request('/assessments/'+id,{method:'PUT',data:p});assert.equal(response.status,201);
 const row=h.db.sqlite.prepare('SELECT * FROM av_revisions WHERE assessment_id=?').get(id);
 assert.ok(size(row)<2_000_000);assert.deepEqual((await(await h.request('/assessments/'+id)).json()).record.definition,d);
 const tooLarge=structuredClone(d);tooLarge.keys.push({...key,keyId:crypto.randomUUID()});assert.ok(size(tooLarge)>MAX_MULTI_KEY_BYTES);assert.throws(()=>validateDefinition(tooLarge));
 assert.equal((await h.request('/assessments/'+id,{method:'PUT',data:packet(1,{definition:tooLarge})})).status,400);
 assert.equal((await h.request('/assessments/'+id,{method:'PUT',data:packet(0,{definition:d})})).status,409);
 h.db.failSql=sql=>sql.includes('INSERT INTO av_requests');
 assert.equal((await h.request('/assessments/'+id,{method:'PUT',data:packet(1,{definition:d})})).status,503);h.db.failSql=null;
 assert.equal(h.db.sqlite.prepare('SELECT count(*) n FROM av_revisions WHERE assessment_id=?').get(id).n,1);
 h.db.sqlite.prepare("UPDATE av_grants SET enabled=0 WHERE principal_id='synthetic-teacher-a'").run();
 assert.equal((await h.request('/assessments/'+id)).status,403);
 t.diagnostic(JSON.stringify({keys:count,definitionBytes:size(d),requestBytes:size(p),encryptedRowBytes:size(row)}));
});
