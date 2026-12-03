import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createDraftRepository} from '../draft-repository.mjs';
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
const create=(r,requestId='create-first',title='Simulado de Matemática',who='a',scope=schoolA)=>r.createDraft(who,{scope,requestId,title});
const get=(r,id,who='a',scope=schoolA)=>r.getDraft(who,{scope,id});
const receipt=(r,requestId,who='a',scope=schoolA)=>r.getReceipt(who,{scope,requestId});
const act=(r,id,expectedRevision,requestId,command,who='a',scope=schoolA)=>r.apply(who,{scope,id,requestId,expectedRevision,command});
const ids=d=>d.slots.map(p=>p.id);
function seed(repo,id,n=1){
 const q=show(id,n);
 save(repo,q,'save-'+id+'-'+n);review(repo,q,'review-'+id+'-'+n);live(repo,q,n-1,'live-'+id+'-'+n);return q;
}
function add(...refs){return {type:'add',refs:refs.map(x=>({id:x.id,revision:x.revision}))};}
test('real repository runs a working draft journey with stable refs, manual order and milli-point totals',()=>{
 const f=draftFixture();
 try{
  const a=seed(f.repo,'questao-a'),b=seed(f.repo,'questao-b'),c=seed(f.repo,'questao-c');
  const base=create(f.drafts);assert.equal(base.revision,1);assert.equal(base.replayed,false);
  const {id}=base, applied=act(f.drafts,id,1,'add-two',add(a,b));
  assert.equal(applied.revision,2);assert.deepEqual(receipt(f.drafts,'add-two'),{...applied,replayed:true});
  let d=get(f.drafts,id);assert.deepEqual(ids(d),[a.id,b.id]);assert.equal(d.totalPointsMilli,2000);
  const [slotA,slotB]=d.slots.map(s=>s.slotId);
  act(f.drafts,id,2,'move-b',{type:'move',slotId:slotB,position:1});
  act(f.drafts,id,3,'shared',{type:'scoring',mode:'shared',pointsMilli:1750});
  const afterScoring=get(f.drafts,id);assert.deepEqual(ids(afterScoring),[b.id,a.id]);assert.equal(afterScoring.totalPointsMilli,3500);
  act(f.drafts,id,4,'individual',{type:'scoring',mode:'individual'});
  act(f.drafts,id,5,'points-b',{type:'points',slotId:slotB,pointsMilli:500});
  act(f.drafts,id,6,'add-c',add(c));
  d=get(f.drafts,id);assert.deepEqual(d.slots.map(s=>s.pointsMilli),[500,1750,1750]);assert.equal(d.totalPointsMilli,4000);
  assert.equal(d.slots[1].slotId,slotA);assert.equal(d.slots[0].slotId,slotB);
  act(f.drafts,id,7,'remove-a',{type:'remove',slotId:slotA});
  d=get(f.drafts,id);assert.deepEqual(ids(d),[b.id,c.id]);assert.deepEqual(d.slots.map(s=>s.position),[1,2]);
  assert.ok(d.slots.every(s=>s.available&&s.revision===1));
  assert.deepEqual(Object.keys(d.slots[0]).sort(),['available','id','pointsMilli','position','revision','slotId']);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM q3_receipts').get().n,8);
 }finally{f.db.close();}
});
test('history appends physical versions, redo survives undo, divergent edit preserves old receipts but clears redo',()=>{
 const f=draftFixture();
 try{
  const a=seed(f.repo,'original-a'),b=seed(f.repo,'original-b'),{id}=create(f.drafts);
  act(f.drafts,id,1,'add-a',add(a));
  act(f.drafts,id,2,'add-b',add(b));
  act(f.drafts,id,3,'undo-b',{type:'undo'});assert.deepEqual(ids(get(f.drafts,id)),[a.id]);assert.ok(get(f.drafts,id).canRedo);
  act(f.drafts,id,4,'undo-a',{type:'undo'});assert.deepEqual(ids(get(f.drafts,id)),[]);assert.equal(get(f.drafts,id).canUndo,false);
  assert.throws(()=>act(f.drafts,id,5,'over-undo',{type:'undo'}),err('draft_history_empty',409));
  act(f.drafts,id,5,'redo-a',{type:'redo'});assert.deepEqual(ids(get(f.drafts,id)),[a.id]);
  act(f.drafts,id,6,'redo-b',{type:'redo'});assert.deepEqual(ids(get(f.drafts,id)),[a.id,b.id]);
  act(f.drafts,id,7,'undo-again',{type:'undo'});
  act(f.drafts,id,8,'new-branch',{type:'title',title:'Nova versão de trabalho'});
  assert.throws(()=>act(f.drafts,id,9,'redo-invalid',{type:'redo'}),err('draft_history_empty',409));
  assert.equal(get(f.drafts,id).revision,9);
  assert.equal(receipt(f.drafts,'add-b').revision,3);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM q3_versions').get().n,9);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM q3_slots WHERE version=3').get().n,2);
 }finally{f.db.close();}
});
test('CAS and receipts are exact and cannot reveal or modify another teacher or scope',()=>{
 const f=draftFixture();
 try{
  const made=create(f.drafts);const {id}=made;
  const newState=act(f.drafts,id,1,'title-edit',{type:'title',title:'Revisão 2'});
  assert.deepEqual(create(f.drafts),{...made,replayed:true});
  assert.deepEqual(act(f.drafts,id,1,'title-edit',{title:'Revisão 2',type:'title'}),{...newState,replayed:true});
  assert.throws(()=>act(f.drafts,id,2,'title-edit',{type:'title',title:'Conflito'}),err('draft_request_conflict',409));
  assert.throws(()=>act(f.drafts,id,1,'old-tab',{type:'title',title:'Atrasado'}),err('draft_revision_conflict',409));
  assert.equal(get(f.drafts,id).title,'Revisão 2');
  assert.throws(()=>get(f.drafts,id,'c'),err('draft_absent',404));
  assert.throws(()=>act(f.drafts,id,2,'other-write',{type:'title',title:'Outro'},'c'),err('draft_absent',404));
  assert.throws(()=>get(f.drafts,id,'a',schoolB),err('scope_denied',403));
  f.claims.get('a').grants.push(grant(schoolB));
  assert.throws(()=>get(f.drafts,id,'a',schoolB),err('draft_absent',404));
  assert.throws(()=>get(f.drafts,id,'student'),err('draft_teacher_required',403));
  assert.throws(()=>get(f.drafts,id,'owner'),err('draft_teacher_required',403));
  assert.throws(()=>get(f.drafts,id,{...profile('prof-a','teacher')}),err('session_required',401));
  assert.equal(receipt(f.drafts,'title-edit','c'),null);
  assert.deepEqual(f.drafts.listDrafts('c',{scope:schoolA}),[]);
  assert.deepEqual(f.drafts.listDrafts('a',{scope:schoolA}),[{id,revision:2}]);
 }finally{f.db.close();}
});
test('Q2 pins current verified official revisions; withdrawn or replaced items cannot be added or substituted',()=>{
 const f=draftFixture();
 try{
  const a=seed(f.repo,'pinned'),{id}=create(f.drafts);
  act(f.drafts,id,1,'first-add',add(a));
  assert.throws(()=>act(f.drafts,id,2,'dup-item',add(a)),err('draft_question_duplicate',409));
  const newer=seed(f.repo,a.id,2);
  let d=get(f.drafts,id);assert.deepEqual(ids(d),[a.id]);assert.equal(d.slots[0].revision,1);assert.equal(d.slots[0].available,false);
  const draft2=create(f.drafts,'second-draft');
  assert.throws(()=>act(f.drafts,draft2.id,1,'stale-ref',add(a)),err('draft_catalog_changed',409));
  act(f.drafts,draft2.id,1,'explicit-new',add(newer));
  assert.equal(get(f.drafts,draft2.id).slots[0].revision,2);
  f.repo.suspend('owner',{requestId:'retira',id:a.id,revision:2,expectedEpoch:2,state:'withdrawn'});
  assert.equal(get(f.drafts,draft2.id).slots[0].available,false);
  const draft3=create(f.drafts,'third-draft');
  assert.throws(()=>act(f.drafts,draft3.id,1,'cannot-add-withdrawn',add(newer)),err('draft_catalog_changed',409));
  assert.equal(receipt(f.drafts,'cannot-add-withdrawn'),null);
  assert.deepEqual(get(f.drafts,draft3.id).slots,[]);
 }finally{f.db.close();}
});
test('owner/grant epoch drift and a receipt failure roll back state, slots and history together',()=>{
 const f=draftFixture();
 try{
  const {id}=create(f.drafts);let calls=0;
  const drifting=createDraftRepository({...f.opts,resolvePrincipal(token){
   const a=f.claims.get(token);
   if(token==='a'&&++calls===3)return {...a,grants:a.grants.map(g=>({...g,epoch:g.epoch+1}))};
   return a;
  }});
  assert.throws(()=>act(drifting,id,1,'expired-before-commit',{type:'title',title:'Não confirmado'}),err('actor_changed',403));
  f.db.exec("CREATE TEMP TRIGGER fixture_receipt_fault BEFORE INSERT ON q3_receipts BEGIN SELECT RAISE(ABORT,'receipt fixture failed'); END");
  assert.throws(()=>act(f.drafts,id,1,'receipt-failure',{type:'title',title:'Não confirmado'}),/receipt fixture failed/);
  f.db.exec('DROP TRIGGER fixture_receipt_fault');
  assert.equal(get(f.drafts,id).revision,1);assert.equal(receipt(f.drafts,'expired-before-commit'),null);
  assert.equal(receipt(f.drafts,'receipt-failure'),null);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM q3_versions').get().n,1);
  assert.equal(act(f.drafts,id,1,'really-saved',{type:'title',title:'Confirmado'}).revision,2);
 }finally{f.db.close();}
});
function withSaved(f){
 const q=seed(f.repo,'saved-ref'),made=create(f.drafts),u=act(f.drafts,made.id,1,'autosave-retryable',add(q));
 return {id:made.id,expected:get(f.drafts,made.id),u};
}
function checkRestored(f,s){
 assert.deepEqual(get(f.drafts,s.id),s.expected);
 assert.deepEqual(receipt(f.drafts,'autosave-retryable'),{...s.u,replayed:true});
 assert.throws(()=>get(f.drafts,s.id,'c'),err('draft_absent',404));
 assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[]);
}
test('SQLite binary snapshot and independent new handle retain draft and its receipts',()=>{
 const f=draftFixture();let saved,image;
 try{saved=withSaved(f);image=f.db.serialize();assert.equal(Buffer.from(image).subarray(0,16).toString(),'SQLite format 3\0');}
 finally{f.db.close();}
 const restored=draftFixture({image});
 try{checkRestored(restored,saved);}finally{restored.db.close();}
});
test('SQLite file can close and reopen with draft and receipts on a writable host',(t)=>{
 let folder;
 try{folder=mkdtempSync(join(tmpdir(),'salta-q3-fixture-'));}
 catch(e){
  if(e.code==='EROFS'||e.code==='EACCES')return t.skip('host does not allow a native temporary SQLite file');
  throw e;
 }
 try{
  const path=join(folder,'draft.sqlite'),f=draftFixture({db:new DatabaseSync(path)});
  let saved;
  try{saved=withSaved(f);}finally{f.db.close();}
  const reopened=draftFixture({db:new DatabaseSync(path),reopen:true});
  try{checkRestored(reopened,saved);}finally{reopened.db.close();}
 }finally{rmSync(folder,{recursive:true,force:true});}
});
test('sealed slot positions, append-only versions and receipt keys cannot change through conflict inserts',()=>{
 const f=draftFixture();
 try{
  const q=seed(f.repo,'immutable-ref'),{id}=create(f.drafts);
  act(f.drafts,id,1,'seal-slot',add(q));
  f.db.exec('PRAGMA recursive_triggers=OFF');
  assert.throws(()=>f.db.prepare('INSERT OR REPLACE INTO q3_slots SELECT * FROM q3_slots WHERE draft_id=? AND version=2').run(id),/sealed draft version/);
  assert.throws(()=>f.db.prepare('INSERT OR REPLACE INTO q3_versions SELECT * FROM q3_versions WHERE draft_id=? AND revision=2').run(id),/must append/);
  assert.throws(()=>f.db.prepare('INSERT OR REPLACE INTO q3_receipts SELECT * FROM q3_receipts WHERE draft_id=? AND revision=2').run(id),/immutable draft receipt/);
  assert.equal(get(f.drafts,id).slots[0].id,q.id);
 }finally{f.db.close();}
});

test('a committed head always has its own scoped receipt; a failed add never saves stale refs',()=>{
 const f=draftFixture();
 try{
  const q=seed(f.repo,'late-hold'),{id}=create(f.drafts);
  let calls=0;
  const racing=createDraftRepository({...f.opts,resolvePrincipal(token){
    // A controlled fixture mutation on the same transaction models a final
    // eligibility change after Q2 has returned its exact revision.
    if(token==='a'&&++calls===7) f.db.prepare("UPDATE q1_publications SET state='held',epoch=epoch+1 WHERE question_id=?").run(q.id);
    return f.claims.get(token);
  }});
  assert.throws(()=>act(racing,id,1,'cannot-bind-old',add(q)),err('draft_catalog_changed',409));
  assert.equal(get(f.drafts,id).revision,1);
  assert.equal(receipt(f.drafts,'cannot-bind-old'),null);
  assert.equal(act(f.drafts,id,1,'can-bind-now',add(q)).revision,2);
  f.db.exec('BEGIN IMMEDIATE');
  try{
    f.db.prepare("INSERT INTO q3_versions VALUES(?,3,2,3,2,'[]','missing receipt','shared',1000)").run(id);
    f.db.prepare('UPDATE q3_drafts SET head=3 WHERE id=?').run(id);
    assert.throws(()=>f.db.exec('COMMIT'),/FOREIGN KEY constraint failed/);
  }finally{f.db.exec('ROLLBACK');}
  assert.equal(get(f.drafts,id).revision,2);
 }finally{f.db.close();}
});
