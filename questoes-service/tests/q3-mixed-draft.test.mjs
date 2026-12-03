import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createLocalVersionPreview} from '../version-preview.mjs';
import {createDraftRepository} from '../draft-repository.mjs';
import {createLocalAuthoredDraft} from '../authored-draft.mjs';
import {createHash} from 'node:crypto';
import {createLocalRepository,RepositoryError} from '../repository.mjs';

const sql=readFileSync(new URL('../migrations/0001_questions_local.sql',import.meta.url),'utf8');
const CLOCK=1740000000000, issuer='salta-auth-synthetic';
const ownerIdentity={issuer,id:'owner-test',subject:'Titular-FIXTURE'};
const schoolA={institutionId:'escola-a',classId:'turma-1',periodId:'periodo-1'};
const schoolB={institutionId:'escola-b',classId:'turma-2',periodId:'periodo-2'};
const grant=(scope)=>({...scope,enabled:true,epoch:2,expiresAt:CLOCK+72000});
const line=value=>[{kind:'text',value}];
const license={status:'verified',license:'Autorização sintética',evidence:'https://example.invalid/q1-proof',attribution:'Fixture Q1',reproduction:true,adaptation:false};
const source={id:'fonte-teste',institution:null,exam:'Prova sintética',year:null,booklet:null,originalItem:null,page:null,url:null,author:'Fixture Q1',adapted:false,rights:license};
const topic={stage:'ef',schoolYear:'ano-08',mode:null,unit:null,topic:'equacoes',subtopic:null,curriculum:[],tags:[]};
const sha=b=>createHash('sha256').update(b).digest('hex');
const show=(id='questao-teste',revision=1)=>structuredClone({
 schema:'salta.questao.v1',id,revision,scope:'official',assessmentId:null,state:'draft',discipline:'matematica',difficulty:'media',
 title:'Questão de teste',content:{stem:line('Quanto vale 2 + 2?'),response:{kind:'multiple_choice',options:[
   {id:'a',body:line('3')},{id:'b',body:line('4')}
 ],correct:['b']}},resolution:line('A resposta de teste é quatro.'),
 sources:[source],assets:[],classifications:[topic],issues:[]
});
const profile=(id,role,scope=schoolA)=>({id,issuer,subject:id,role,enabled:true,epoch:3,expiresAt:CLOCK+45000,grants:[grant(scope)]});
const err=(code,status)=>e=>e instanceof RepositoryError&&e.code===code&&e.status===status;
function fixture({db=new DatabaseSync(':memory:'),image, assetReady,reopen=false}={}){
 if(image)db.deserialize(image);else if(!reopen)db.exec(sql);
 const claims=new Map([
   ['owner',{...profile(ownerIdentity.id,'owner'),...ownerIdentity}],['a',profile('prof-a','teacher')],
   ['b',profile('prof-b','teacher',schoolB)],['student',profile('student-test','student')],
   ['forged-owner',profile('no-provisioned-owner','owner')],['wrong-issuer',{...profile(ownerIdentity.id,'owner'),...ownerIdentity,issuer:'wrong-issuer'}]
 ]);
 const base={db,owner:ownerIdentity,clock:()=>CLOCK,resolvePrincipal:token=>claims.get(token),assetReady};
 const repo=createLocalRepository(base);
 return {db,claims,repo,opts:base};
}
const read=(r,id='questao-teste',extra={})=>r.getOfficial('a',{scope:schoolA,id,...extra});
const save=(r,q,request='save-1')=>r.saveQuestion('owner',{requestId:request,expectedHead:q.revision-1,question:q});
const review=(r,q,request='review-1')=>r.requestReview('owner',{requestId:request,id:q.id,revision:q.revision});
const live=(r,q,expectedEpoch=0,request='publish-1')=>r.publish('owner',{requestId:request,id:q.id,revision:q.revision,expectedEpoch});
function published(r,q=show()){
 save(r,q);review(r,q);return live(r,q);
}

const mediaSql=readFileSync(new URL('../migrations/0002_questions_media_local.sql',import.meta.url),'utf8');
const draftSql=readFileSync(new URL('../migrations/0003_assessment_drafts_local.sql',import.meta.url),'utf8');
const sameScopeTeacher=profile('prof-c','teacher',schoolA);
function draftFixture({db=new DatabaseSync(':memory:'),image,reopen=false}={}){
 const f=fixture({db,image,reopen});
 if(!image&&!reopen){db.exec(mediaSql);db.exec(draftSql);}
 f.claims.set('c',structuredClone(sameScopeTeacher));
 const opts={...f.opts,cursorKey:new Uint8Array(32).fill(17)};
 return {...f,opts,drafts:createDraftRepository(opts)};
}
const authoredSql=readFileSync(new URL('../migrations/0004_local_authored_draft_questions.sql',import.meta.url),'utf8');
function authFixture({db=new DatabaseSync(':memory:'),image,reopen=false}={}){
 const f=draftFixture({db,image,reopen});
 if(!image&&!reopen)db.exec(authoredSql);
 return {...f,authored:createLocalAuthoredDraft(f.opts)};
}
const makeDraft=(f,requestId='draft-start',who='a',scope=schoolA)=>f.drafts.createDraft(who,{scope,requestId});
const ans=(id,body)=>({id,body:line(body)});
const objective=(title='Autoral em Matemática')=>({
 title,content:{stem:line('Quanto é 2 + 2?'),response:{kind:'multiple_choice',
  options:[ans('opt-a','3'),ans('opt-b','4')],correct:['opt-b']}},
 resolution:line('Quatro.')
});
const manual=(space,expected,criteria,kind='discursive')=>({
 title:'Questão discursiva',content:{stem:line('Explique seu raciocínio.'),response:{kind,space,expected,criteria}}
});
const data=(d,item=objective(),requestId='author-start',extra={})=>({draftId:d.id,expectedDraftRevision:d.revision,requestId,scope:schoolA,item,...extra});
const rev=(r,d,rev=r.revision,scope=schoolA)=>({id:r.id,draftId:d.id,revision:rev,scope});
const receipt=(f,d,requestId,who='a')=>f.authored.getReceipt(who,{scope:schoolA,draftId:d.id,requestId});
const count=(f,table)=>f.db.prepare('SELECT count(*) AS n FROM '+table).get().n;

const mixedSql=readFileSync(new URL('../migrations/0005_local_mixed_draft_layout.sql',import.meta.url),'utf8');
function mixedFixture({image}={}){
 const f=authFixture({image});if(!image)f.db.exec(mixedSql);
 const opts={...f.opts,mixedMode:true};
 return {...f,mixed:createDraftRepository(opts),preview:createLocalVersionPreview(opts)};
}
const get=(f,d,credential='a',scope=schoolA)=>f.mixed.getDraft(credential,{id:d.id,scope});
const act=(f,d,requestId,command,credential='a',scope=schoolA)=>f.mixed.apply(credential,{id:d.id,scope,requestId,expectedRevision:d.revision,command});
const typedRef=(sourceKind,r)=>({sourceKind,id:r.id,revision:r.revision});
const refs=d=>d.slots.map(({sourceKind,id,revision})=>[sourceKind,id,revision]);
const versions=(f,d,extra={})=>f.preview.preview('a',{id:d.id,scope:schoolA,expectedRevision:d.revision,seed:'combinações-teste',modes:{A:'original',B:'both',C:'original'},...extra});
function official(f,id='oficial-ref'){
 const q=show(id);save(f.repo,q,'save-'+id);review(f.repo,q,'review-'+id);live(f.repo,q,0,'pub-'+id);return q;
}
test('mixed attachment uses the existing add receipt; official tables stay an ordered subset and old hashes replay',()=>{
 const f=mixedFixture();
 try{
   const initial=makeDraft(f),o=official(f);
   const bare={scope:schoolA,id:initial.id,expectedRevision:1,requestId:'ordinary-old',command:{type:'add',refs:[{id:o.id,revision:1}]}};
   const existing=f.drafts.apply('a',bare);
   const q=f.authored.create('a',data(existing));
   const result=act(f,existing,'attach-private',{type:'add',position:1,refs:[typedRef('authored',q)]});
   const state=get(f,result);
   assert.equal(result.action,'add');assert.equal(result.revision,3);
   assert.deepEqual(refs(state),[['authored',q.id,1],['official',o.id,1]]);
   assert.deepEqual(state.slots.map(s=>s.position),[1,2]);assert.equal(state.totalPointsMilli,2000);
   const legacyTables=f.db.prepare('SELECT question_id,position FROM q3_slots WHERE draft_id=? AND version=3').all(initial.id);
   assert.deepEqual(legacyTables.map(x=>({...x})),[{question_id:o.id,position:1}]);
   assert.deepEqual(f.mixed.apply('a',bare),{...existing,replayed:true});
   assert.deepEqual(f.mixed.getReceipt('a',{scope:schoolA,requestId:'attach-private'}),{...result,replayed:true});
   assert.equal(count(f,'q1_questions'),1);assert.equal(count(f,'q1_publications'),1);
   assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{f.db.close();}
});
test('complete mixed order, scoring and history survive undo across the cutover and redo keeps precise slots',()=>{
 const f=mixedFixture();
 try{
   const start=makeDraft(f),o=official(f),a=f.authored.create('a',data(start));
   const r2=act(f,start,'official-first',{type:'add',refs:[typedRef('official',o)]});
   const cut=act(f,r2,'author-next',{type:'add',refs:[typedRef('authored',a)]});
   const [of,au]=get(f,cut).slots;
   const moved=act(f,cut,'authored-move',{type:'move',slotId:au.slotId,position:1});
   const individual=act(f,moved,'scoring-mode',{type:'scoring',mode:'individual'});
   const rated=act(f,individual,'points-author',{type:'points',slotId:au.slotId,pointsMilli:3200});
   assert.deepEqual(get(f,rated).slots.map(x=>[x.slotId,x.pointsMilli]),[[au.slotId,3200],[of.slotId,1000]]);
   assert.equal(get(f,rated).totalPointsMilli,4200);
   let cursor=rated;
   for(let i=0;i<4;i++)cursor=act(f,cursor,'undo-'+i,{type:'undo'});
   assert.deepEqual(refs(get(f,cursor)),[['official',o.id,1]]);
   assert.equal(get(f,cursor).canRedo,true);
   for(let i=0;i<4;i++)cursor=act(f,cursor,'redo-'+i,{type:'redo'});
   assert.deepEqual(get(f,cursor).slots.map(x=>[x.slotId,x.pointsMilli]),[[au.slotId,3200],[of.slotId,1000]]);
   const removed=act(f,cursor,'remove-author',{type:'remove',slotId:au.slotId});
   assert.deepEqual(refs(get(f,removed)),[['official',o.id,1]]);
   const again=act(f,removed,'restore-author',{type:'undo'});
   assert.deepEqual(refs(get(f,again)),[['authored',a.id,1],['official',o.id,1]]);
   assert.equal({...f.db.prepare('SELECT first_revision FROM q3m_managed WHERE draft_id=?').get(start.id)}.first_revision,3);
   assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{f.db.close();}
});
test('legacy callers never project or mutate a managed subset; separately scoped header has no content',()=>{
 const f=mixedFixture();
 try{
   const d=makeDraft(f),q=f.authored.create('a',data(d));
   const attached=act(f,d,'managed-add',{type:'add',refs:[typedRef('authored',q)]});
   assert.throws(()=>f.drafts.getDraft('a',{scope:schoolA,id:d.id}),err('mixed_mode_required',409));
   assert.throws(()=>f.drafts.listDrafts('a',{scope:schoolA}),err('mixed_mode_required',409));
   assert.throws(()=>f.drafts.getReceipt('a',{scope:schoolA,requestId:'managed-add'}),err('mixed_mode_required',409));
   assert.throws(()=>f.drafts.getDraftHeader('a',{scope:schoolA,id:d.id}),err('mixed_mode_required',409));
   assert.throws(()=>f.drafts.apply('a',{scope:schoolA,id:d.id,expectedRevision:2,requestId:'legacy-edit',
     command:{type:'title',title:'Não será salvo'}}),err('mixed_mode_required',409));
   const header=createDraftRepository({...f.opts,allowManagedHeader:true});
   assert.deepEqual(header.getDraftHeader('a',{scope:schoolA,id:d.id}),{id:d.id,revision:attached.revision});
   assert.throws(()=>header.getDraft('a',{scope:schoolA,id:d.id}),err('mixed_mode_required',409));
   assert.throws(()=>header.getDraftHeader('c',{scope:schoolA,id:d.id}),err('draft_absent',404));
   assert.throws(()=>createLocalVersionPreview(f.opts).preview('a',{scope:schoolA,id:d.id,expectedRevision:2,seed:'legado',
     modes:{A:'original',B:'questions',C:'original'}}),err('mixed_mode_required',409));
   // A legacy SQL writer cannot advance the head without a complete overlay.
   f.db.exec('BEGIN IMMEDIATE');
   try{
     f.db.prepare("INSERT INTO q3_versions VALUES(?,3,2,3,2,'[]','sem layout','shared',1000)").run(d.id);
     assert.throws(()=>f.db.prepare('UPDATE q3_drafts SET head=3 WHERE id=?').run(d.id),/complete ordered layout/);
   }finally{f.db.exec('ROLLBACK');}
   assert.equal(get(f,attached).revision,2);
 }finally{f.db.close();}
});
test('same-draft authoring remains authorized after cutover and later revisions never replace attached refs',()=>{
 const f=mixedFixture();
 try{
   const d=makeDraft(f),q=f.authored.create('a',data(d));
   const cut=act(f,d,'attach-original',{type:'add',refs:[typedRef('authored',q)]});
   const next=objective('Outro enunciado');next.content.response.correct=['opt-a'];
   const edited=f.authored.revise('a',data(cut,next,'edit-after-cutover',{id:q.id,expectedRevision:1}));
   assert.equal(edited.revision,2);
   assert.equal(receipt(f,d,'edit-after-cutover').replayed,true);
   const extra=f.authored.create('a',data(cut,objective('Cadastro privado novo'),'new-after-cutover'));
   assert.equal(extra.revision,1);
   assert.equal(get(f,cut).revision,2);assert.deepEqual(refs(get(f,cut)),[['authored',q.id,1]]);
   assert.deepEqual(f.authored.getAuthoredRevision('a',rev(q,d)).question.content.response.correct,['opt-b']);
   assert.throws(()=>act(f,cut,'duplicate-revision',{type:'add',refs:[typedRef('authored',edited)]}),err('draft_question_duplicate',409));
   const ownedOther=makeDraft(f,'same-teacher-different-draft');
   assert.throws(()=>act(f,ownedOther,'wrong-draft-source',{type:'add',refs:[typedRef('authored',q)]}),err('mixed_author_ref_absent',404));
   assert.throws(()=>act(f,cut,'unauthorized-actor',{type:'add',refs:[typedRef('authored',extra)]},'c'),err('draft_absent',404));
   assert.throws(()=>f.authored.getAuthoredRevision('c',rev(q,d)),err('draft_absent',404));
   assert.equal(count(f,'q1_questions'),0);
 }finally{f.db.close();}
});
test('mixed logical versions preserve ordered authored/discursive refs and typed private keys without a physical approval',()=>{
 const f=mixedFixture();
 try{
   const d=makeDraft(f),o=official(f),a=f.authored.create('a',data(d));
   const x=f.authored.create('a',data(d,manual({kind:'lines',amount:4},null,['Rubrica privada da docente.']),'author-disc'));
   const attached=act(f,d,'attach-mixed',{type:'add',refs:[typedRef('official',o),typedRef('authored',a),typedRef('authored',x)]});
   const before=f.db.prepare('SELECT total_changes() AS n').get().n;
   const p=versions(f,attached,{fixedSlots:[{slotId:get(f,attached).slots[0].slotId,position:1}]});
   assert.equal(Object.hasOwn(p,'correction'),false);
   assert.equal(JSON.stringify(p).includes('Rubrica privada'),false);
   for(const v of p.versions){
     assert.deepEqual(v.items.map(r=>[r.sourceKind,r.id,r.revision,r.pointsMilli]),[
       ['official',o.id,1,1000],['authored',a.id,1,1000],['authored',x.id,1,1000]]);
     assert.equal(v.items.at(-1).discursive,true);
   }
   const full=versions(f,attached,{includeKeys:true});
   assert.deepEqual(full.correction[0].items[1].responses[0].selected,[{id:'opt-b',marker:'b)'}]);
   assert.deepEqual(full.correction[1].items.at(-1).responses[0].criteria,['Rubrica privada da docente.']);
   assert.equal(full.q4.sharedPhysicalManifestProved,false);
   assert.equal(f.db.prepare('SELECT total_changes() AS n').get().n,before);
   const bad=act(f,attached,'move-discursive-first',{type:'move',slotId:get(f,attached).slots[2].slotId,position:1});
   assert.throws(()=>versions(f,bad),err('version_snapshot_blocked',409)); // no silent move by the simulator
   assert.equal(get(f,bad).slots[0].id,x.id);
 }finally{f.db.close();}
});
test('whole mixed batch rolls back on a held official reference and existing old authored-state reopen persists',()=>{
 const f=mixedFixture();let known,image;
 try{
   const d=makeDraft(f),a=f.authored.create('a',data(d)),o=official(f);
   f.repo.suspend('owner',{requestId:'held',id:o.id,revision:1,expectedEpoch:1,state:'held'});
   assert.throws(()=>act(f,d,'try-held',{type:'add',refs:[typedRef('authored',a),typedRef('official',o)]}),err('draft_catalog_changed',409));
   assert.equal(get(f,d).revision,1);assert.equal(count(f,'q3m_managed'),0);
   assert.equal(f.mixed.getReceipt('a',{scope:schoolA,requestId:'try-held'}),null);
   const state=act(f,d,'only-author',{type:'add',refs:[typedRef('authored',a)]});
   known={state,view:versions(f,state)};image=f.db.serialize();
 }finally{f.db.close();}
 const restored=mixedFixture({image});
 try{
   assert.deepEqual(versions(restored,known.state),known.view);
   assert.equal(restored.mixed.getReceipt('a',{scope:schoolA,requestId:'only-author'}).revision,2);
   assert.deepEqual(restored.db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{restored.db.close();}
});
