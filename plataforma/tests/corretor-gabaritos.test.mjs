import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalKeyBridge} from '../corretor-gabaritos.mjs';
import {createTemplate} from '../../corretor/v2/omr/template.mjs';
import {createCardManifest} from '../../corretor/v2/omr/render.mjs';
import {createCaptureSession} from '../../corretor/v2/scan-safe/session.mjs';

function fixture(){
 const sections=[{sectionId:'s1',label:'Bloco 1',type:'A-E',count:3,items:[1,2,3].map(n=>({questionId:'q'+n,number:n,originalOrder:n,type:'A-E'}))}];
 const template=createTemplate(sections,{templateId:'omr-a4',revision:8,title:'Sintética',identityMode:'none'});
 const manifest=createCardManifest(template);let id=0,changes=0;
 const keys=createLocalKeyBridge({idFactory:()=> '00000000-0000-4000-8000-'+String(++id).padStart(12,'0'),onChange:()=>changes++});
 const session=createCaptureSession();
 keys.start({manifest,template,metadata:{title:'Sintética',subject:'Matemática',kind:'Prova objetiva'},values:{s1:'9'},answers:{q1:'A',q2:'B',q3:'C'}});
 const A=keys.editorId(),begin=()=>{const token=session.begin(template,manifest,1);keys.begin(token,manifest,template);return token;};
 const obs=(answers=['A','B','C'])=>template.questions.map((q,i)=>({questionId:q.questionId,number:q.number,state:'read',reviewed:true,answer:answers[i],recognition:'strong',marks:[answers[i]],page:1}));
 const score=(token,answers,identity='disabled')=>keys.score(token,manifest,template,obs(answers),identity);
 return {keys,template,manifest,session,A,begin,score,changes:()=>changes};
}
test('E3-02 editor ID independent of explicit capture ID; A/B/C, copy, custom scoring, incomplete and no fallback',()=>{
 const f=fixture(),{keys,A,manifest}=f;
 assert.equal(keys.canCapture(manifest),false);keys.select(A,manifest);
 keys.duplicate('B');const B=keys.editorId();keys.scoring('custom');keys.amount('s1','6');keys.paste('C C C');
 keys.create('C');const C=keys.editorId();assert.equal(keys.current().selectedKeyId,A);assert.throws(()=>keys.select(C,manifest),/incompleto/);
 assert.equal(f.score(f.begin()).score.total,'9,00');
 keys.edit(B);keys.rename('Versão B');keys.select(B,manifest);assert.equal(f.score(f.begin(),['C','C','C']).score.total,'6,00');
 keys.edit(A);assert.equal(keys.current().selectedKeyId,B);keys.toggle('q1','A');assert.equal(keys.current().keys.find(k=>k.keyId===A).status.filled,2);
 assert.equal(keys.current().keys.find(k=>k.keyId===B).status.filled,3);
 keys.edit(B);keys.remove(true);assert.equal(keys.current().selectedKeyId,null);assert.equal(keys.canCapture(manifest),false);
 assert.throws(()=>keys.singleDraft());keys.edit(C);assert.throws(()=>keys.singleDraft(),/Complete/);
});
test('E3-02 open selector suspends new capture; original snapshot survives switch, edits and realignment',()=>{
 const f=fixture(),{keys,A,manifest,session,template}=f;
 keys.select(A,manifest);const original=f.begin();keys.expand(true);assert.equal(keys.canCapture(manifest),false);
 keys.duplicate('B');const B=keys.editorId();keys.scoring('custom');keys.amount('s1','3');keys.paste('C C C');
 keys.select(B,manifest);assert.equal(keys.canCapture(manifest),true);
 assert.equal(f.score(original).keyId,A);assert.equal(f.score(original).score.total,'9,00');
 const aligned=session.begin(template,manifest,1);keys.realign(original,aligned,manifest);assert.equal(f.score(aligned).keyId,A);
 assert.throws(()=>f.score(original),/indisponível/);
 assert.equal(f.score(f.begin(),['C','C','C']).score.total,'3,00');
});
test('E3-02 invalid draft scoring, foreign model and revoked/disposed context are fail closed',()=>{
 const f=fixture(),{keys,A,manifest}=f;
 keys.select(A,manifest);const token=f.begin();keys.amount('s1','');
 assert.equal(keys.canCapture(manifest),false);assert.equal(f.score(token).score.total,'9,00');
 keys.amount('s1','9');assert.equal(keys.canCapture(structuredClone(manifest)),false);
 keys.blockModel();assert.equal(keys.canCapture(manifest),false);assert.throws(()=>f.score(token),/indisponível/);
 assert.equal(keys.current().keys.length,1);keys.dispose();assert.equal(keys.active(),false);assert.throws(()=>f.score(token));
});


test('FIX02 F01 rejected paste preserves applied key/revision but blocks all new captures, not the original photograph',()=>{
 const f=fixture(),{keys,A,manifest,template}=f;keys.select(A,manifest);
 const token=f.begin(),before=keys.current();
 assert.throws(()=>keys.paste('C C Z'));
 assert.deepEqual(keys.current(),before);
 assert.equal(keys.canCapture(manifest),false);
 assert.throws(()=>keys.assertCanCapture(manifest),/pendente/);
 assert.throws(()=>keys.begin({...token,captureId:token.captureId+1},manifest,template),/pendente/);
 assert.equal(f.score(token).score.total,'9,00');
 const aligned=f.session.begin(template,manifest,1);keys.realign(token,aligned,manifest);
 assert.equal(f.score(aligned).score.total,'9,00');
 assert.equal(keys.pendingEdits()[0].keyId,A);
 keys.paste('A B C');assert.equal(keys.pendingEdits().length,0);assert.equal(keys.canCapture(manifest),true);
});
test('FIX02 F01 pending submissions belong to their key/field and survive unrelated edits, selection, render notifications and capture invalidation',()=>{
 const f=fixture(),{keys,A,manifest}=f;keys.select(A,manifest);keys.duplicate('B');const B=keys.editorId();keys.edit(A);
 assert.throws(()=>keys.paste('C C Z'));keys.edit(B);keys.select(B,manifest);keys.rename('Outra versão');keys.amount('s1','9');
 keys.expand(true);keys.expand(false);keys.invalidate();
 assert.equal(keys.canCapture(manifest),false);assert.equal(keys.pendingEdits()[0].keyId,A);
 keys.paste('A B C');assert.equal(keys.canCapture(manifest),false,'editing B cannot clear A');
 keys.edit(A);keys.paste('A B C');assert.equal(keys.canCapture(manifest),true);
});
test('FIX02 F01 explicit discard preserves valid keys, answers, revisions and in-flight score; closing context drops pending state',()=>{
 const f=fixture(),{keys,A,manifest}=f;keys.select(A,manifest);const token=f.begin(),before=keys.current();
 assert.throws(()=>keys.paste('C C Z'));assert.throws(()=>keys.discardPendingEdits(),/Confirme/);
 keys.discardPendingEdits(true);assert.deepEqual(keys.current(),before);assert.equal(keys.canCapture(manifest),true);
 assert.equal(f.score(token).score.total,'9,00');assert.equal(keys.pendingEdits().length,0);
 assert.throws(()=>keys.paste('C C Z'));keys.dispose();assert.equal(keys.pendingEdits().length,0);
 keys.start({manifest,template:f.template,metadata:before.metadata,values:{s1:'9'},answers:{q1:'A',q2:'B',q3:'C'}});
 keys.select(keys.editorId(),manifest);assert.equal(keys.canCapture(manifest),true);
});
test('FIX02 F01 rejected scoring input is atomic, field-specific and recoverable without discarding the answer key',()=>{
 const f=fixture(),{keys,A,manifest}=f;keys.select(A,manifest);const before=keys.current();
 assert.throws(()=>keys.changeScoring({scoreDecimals:{invalid:true}}));
 assert.deepEqual(keys.current(),before);assert.equal(keys.canCapture(manifest),false);
 keys.amount('s1','9');keys.paste('A B C');assert.equal(keys.canCapture(manifest),false,'unrelated fields cannot clear rejected precision');
 keys.changeScoring({scoreDecimals:2});assert.equal(keys.canCapture(manifest),true);
 const valid=keys.current();assert.throws(()=>keys.changeScoring({values:{s1:{invalid:true}}}));
 assert.deepEqual(keys.current(),valid);assert.equal(keys.canCapture(manifest),false);
 keys.amount('s1','9');assert.equal(keys.canCapture(manifest),true);
 keys.amount('s1','');assert.equal(keys.pendingEdits().length,0,'an applied incomplete value is not a rejected submission');
 assert.equal(keys.canCapture(manifest),false);keys.amount('s1','9');assert.equal(keys.canCapture(manifest),true);
});

test('FIX02 F01 two rejected keys/fields recover independently; deleting a key is not silent discard of its pending submission',()=>{
 const f=fixture(),{keys,A,manifest}=f;keys.select(A,manifest);assert.throws(()=>keys.paste('C C Z'));
 keys.duplicate('B');const B=keys.editorId();assert.throws(()=>keys.scoring('invalid'));
 assert.equal(keys.pendingEdits().length,2);assert.ok(Object.isFrozen(keys.pendingEdits()));assert.ok(Object.isFrozen(keys.pendingEdits()[0]));
 keys.scoring('shared');assert.equal(keys.pendingEdits().length,1);assert.equal(keys.pendingEdits()[0].keyId,A);
 keys.edit(A);keys.remove(true);keys.select(B,manifest);assert.equal(keys.canCapture(manifest),false);
 keys.discardPendingEdits(true);assert.equal(keys.canCapture(manifest),true);assert.equal(keys.current().keys.length,1);
});
