import test from 'node:test';import assert from 'node:assert/strict';
import {multiKeyFixture} from '../../assessments-service/tests/multi-key.test.mjs';
import {validateDefinition} from '../../assessments-service/definition.mjs';
import {pinnedSelection} from '../../corretor/v2/assessments/private-contract-adapter.mjs';
import {createCorrectionContext} from '../../corretor/v2/assessments/correction-context.mjs';
import {createLocalKeyBridge} from '../corretor-gabaritos.mjs';
import {importCardManifest} from '../../corretor/v2/omr/manifest.mjs';
import {createCaptureSession} from '../../corretor/v2/scan-safe/session.mjs';
const scope={institutionId:'synthetic-institution',classId:'synthetic-class',periodId:'synthetic-period'};
function setup(){const definition=multiKeyFixture(),checked=validateDefinition(definition),record={id:crypto.randomUUID(),revision:3,status:'issued',...scope,manifestHash:definition.manifest.contentHash,...checked};
 const selection=pinnedSelection({selectionId:crypto.randomUUID(),record});let epoch=1;
 const ctx=createCorrectionContext({client:{request(){throw Error('No per-card IO')}},view:()=>({generation:1,session:{principalId:'synthetic',epoch},record,scope,selection}),revoke(){},invalidate(){}});ctx.bind(selection);
 const {manifest,template}=importCardManifest(definition.manifest),keys=createLocalKeyBridge();keys.restorePrivate(record,manifest,template);
 return {keys,record,definition,manifest,template,ctx,selection,revoke:()=>{epoch++}};
}
test('v4 exact round-trip retains IDs, names, revisions, custom points and precision; selection is never persisted',()=>{
 const f=setup();assert.equal(f.keys.current().selectedKeyId,null);assert.equal(f.keys.isPrivate(),true);
 assert.deepEqual(f.keys.exportDefinition(f.definition.editorSnapshot),f.definition);
 assert.ok(!('selectedKeyId' in f.keys.exportDefinition(f.definition.editorSnapshot)));
 f.keys.duplicate('D');assert.notEqual(f.keys.edited().keyId,f.definition.keys[0].keyId);f.keys.paste('C C C');
 assert.equal(f.keys.current().keys[0].answers['question-1'],'A');
});
test('private capture pins authorized A while editor changes and chooses B; dirty or foreign/revoked binding cannot authorize another capture',()=>{
 const f=setup(),session=createCaptureSession(),{keys,manifest,template}=f;const A=keys.editorId();keys.select(A,manifest);
 const binding=f.ctx.binding(f.selection),token=session.begin(template,manifest,1);keys.begin(token,manifest,template,binding);
 keys.edit(f.definition.keys[1].keyId);keys.rename('B alterado');keys.select(keys.editorId(),manifest);
 assert.equal(keys.canCapture(manifest),false);assert.throws(()=>keys.begin({...token,captureId:token.captureId+1},manifest,template,binding),/Salve/);
 const observations=template.questions.map((q,i)=>({questionId:q.questionId,number:q.number,state:'read',reviewed:true,recognition:'strong',answer:f.definition.keys[0].answers[i].correct,page:1}));
 assert.equal(keys.score(token,manifest,template,observations,'disabled',binding).score.total,'10,00');
 assert.throws(()=>keys.score(token,manifest,template,observations,'disabled',{...binding}));f.revoke();assert.equal(f.ctx.binding(f.selection),null);assert.throws(()=>keys.score(token,manifest,template,observations,'disabled',f.ctx.binding(f.selection)));
});
test('missing authenticated capability blocks v4 before preparing or transmitting an operation',async()=>{
 const {createPrivateLibraryController}=await import('../../corretor/v2/assessments/private-library.mjs');let prepared=0;
 const controller=createPrivateLibraryController({client:{enabled:true,session:async()=>({principalId:'synthetic',epoch:1}),grants:async()=>[scope],prepareSave(){prepared++;throw Error('must not transmit')},classifyError:()=> 'error'},getDraft:()=>({definition:multiKeyFixture()})});
 await controller.initialize();controller.useScope(scope);await assert.rejects(()=>controller.save(),/todos os gabaritos/);assert.equal(prepared,0);
});
test('F01 pending edit never exports a partial private bundle',()=>{
 const f=setup();assert.throws(()=>f.keys.paste('Z Z Z'));assert.ok(f.keys.pendingEdits().length);assert.throws(()=>f.keys.exportDefinition(f.definition.editorSnapshot),/pendente/);
 f.keys.discardPendingEdits(true);assert.deepEqual(f.keys.exportDefinition(f.definition.editorSnapshot),f.definition);
});
test('FIX01 F02: private read-only contexts reject every academic mutation but allow inspection',()=>{
 for(const reason of ['archived','no-lifecycle']){
  const f=setup();f.keys.dispose();f.keys.restorePrivate({...f.record,archived:reason==='archived'},f.manifest,f.template,{readOnly:reason==='no-lifecycle'});
  const original=f.keys.current();f.keys.edit(f.definition.keys[1].keyId);
  for(const mutate of [()=>f.keys.create('D'),()=>f.keys.duplicate('D'),()=>f.keys.rename('D'),()=>f.keys.remove(true),()=>f.keys.toggle(f.template.questions[0].questionId,'A'),()=>f.keys.paste('A A A'),()=>f.keys.scoring('shared'),()=>f.keys.changeScoring({scoreDecimals:0}),()=>f.keys.amount(original.sections[0].sectionId,'1')])assert.throws(mutate,/somente leitura/);
  assert.deepEqual(f.keys.current(),original);assert.deepEqual(f.keys.pendingEdits(),[]);
 }
});
