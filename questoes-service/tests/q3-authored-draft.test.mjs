import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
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

test('authorized author creates a typed canonical local private record without changing draft head, bank or slots',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f),item=objective();
   item.content.stem.push({kind:'math',syntax:'latex',value:'\\frac{8}{2}'});
   item.content.stem.push({kind:'table',headers:[line('Valor')],rows:[[line('4')]]});
   item.content.stem.push({kind:'graph',plot:'line',caption:'Um exemplo',points:[['0','0'],['1','4']]});
   const r=f.authored.create('a',data(d,item));
   assert.deepEqual(r,{requestId:'author-start',action:'author.create',draftId:d.id,id:r.id,revision:1,draftRevision:1,at:CLOCK,replayed:false});
   const v=f.authored.getAuthoredRevision('a',rev(r,d));
   assert.equal(v.question.scope,'assessment');assert.equal(v.question.assessmentId,d.id);
   assert.equal(v.question.state,'draft');assert.equal(v.question.revision,1);
   assert.deepEqual(v.author,{id:'prof-a',issuer,subject:'prof-a'});
   assert.deepEqual(v.question.content.stem.slice(1).map(x=>x.kind),['math','table','graph']);
   assert.deepEqual(v.question.content.response.correct,['opt-b']);
   assert.deepEqual(f.authored.listAuthored('a',{scope:schoolA,draftId:d.id}),[{id:r.id,revision:1}]);
   assert.deepEqual(receipt(f,d,'author-start'),{...r,replayed:true});
   assert.ok(Object.isFrozen(v.question.content));
   assert.deepEqual(f.drafts.getDraft('a',{scope:schoolA,id:d.id}).slots,[]);
   assert.equal(f.drafts.getDraft('a',{scope:schoolA,id:d.id}).revision,1);
   assert.equal(count(f,'q1_questions'),0);assert.equal(count(f,'q1_revisions'),0);
   assert.equal(count(f,'q3_slots'),0);assert.equal(count(f,'q3_receipts'),1);
 }finally{f.db.close();}
});
test('objective requires typed key and discursive accepts expected OR rubric with approved space',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f),missing=objective();delete missing.content.response.correct;
   assert.throws(()=>f.authored.create('a',data(d,missing,'no-key')),err('author_input_invalid',400));
   const datasets=[
     manual({kind:'lines',amount:4},line('Resposta esperada.'),[]),
     manual({kind:'box',amount:1},null,['Estratégia adequada e justificativa.']),
     manual({kind:'open',amount:null},line('Texto autoral.'),['Clareza.'],'text_production')
   ];
   for(const [i,item] of datasets.entries()){
     const ok=f.authored.create('a',data(d,item,'disc-'+i));
     const q=f.authored.getAuthoredRevision('a',rev(ok,d)).question;
     assert.deepEqual(q.content.response,item.content.response);
     assert.equal(Object.hasOwn(q,'finalGrade'),false);
   }
   assert.throws(()=>f.authored.create('a',data(d,manual({kind:'lines',amount:2},null,[]),'empty-rubric')),err('author_input_invalid',400));
   assert.throws(()=>f.authored.create('a',data(d,manual({kind:'open',amount:1},null,['Rubrica']),'wrong-open')),err('author_input_invalid',400));
   assert.equal(count(f,'q3c_authored_questions'),3);
 }finally{f.db.close();}
});
test('strict typed input refuses HTML, external formula commands, images, stimulus and forged author/score',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f),bad=objective();
   bad.content.stem.push({kind:'text',value:'<img src="fixture">'}); 
   assert.throws(()=>f.authored.create('a',data(d,bad,'markup')),err('author_markup_forbidden',400));
   const formula=objective();formula.content.stem.push({kind:'math',syntax:'latex',value:'\\includegraphics{fixture}'});
   assert.throws(()=>f.authored.create('a',data(d,formula,'unverified-formula')),err('author_formula_unavailable',400));
   const image=objective();image.content.stem.push({kind:'image',assetId:'logo',sha256:'a'.repeat(64),alt:'Figura'});
   assert.throws(()=>f.authored.create('a',data(d,image,'image')),err('author_media_unavailable',400));
   const stim=objective();stim.content.stimulus={id:'official',revision:1};
   assert.throws(()=>f.authored.create('a',data(d,stim,'official-stimulus')),err('author_stimulus_unavailable',400));
   assert.throws(()=>f.authored.create('a',data(d,{...objective(),author:'Servidor?',pointsMilli:1000},'forged-fields')),err('author_input_invalid',400));
   assert.throws(()=>f.authored.create('a',data(d,objective(),'forged-owner',{authorId:'prof-b'})),err('author_input_invalid',400));
   const mixed=objective();mixed.content.children=[
     {id:'one',stem:line('Parte 1'),response:mixed.content.response},
     {id:'two',stem:line('Parte 2'),response:{kind:'discursive',space:{kind:'open',amount:null},expected:line('Resposta'),criteria:[]}}
   ];delete mixed.content.response;
   assert.throws(()=>f.authored.create('a',data(d,mixed,'mixed')),err('author_group_mixed',409));
   const large=objective();large.content.stem=Array.from({length:40},()=>({kind:'text',value:'x'.repeat(4096)}));
   assert.throws(()=>f.authored.create('a',data(d,large,'large-body')),err('author_capacity',400));
   assert.equal(count(f,'q3c_authored_revisions'),0);
 }finally{f.db.close();}
});
test('author scope and subject cannot be impersonated, even by different teacher in the same scope or editorial owner',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f),sameScopeOther=makeDraft(f,'other-draft','c');
   const first=f.authored.create('a',data(d));
   assert.throws(()=>f.authored.create('c',data(d,objective(),'not-author')),err('draft_absent',404));
   assert.throws(()=>f.authored.getAuthoredRevision('c',rev(first,d)),err('draft_absent',404));
   assert.throws(()=>f.authored.getReceipt('c',{draftId:d.id,scope:schoolA,requestId:'author-start'}),err('draft_absent',404));
   assert.throws(()=>f.authored.getAuthoredRevision('c',rev(first,sameScopeOther)),err('author_item_absent',404));
   assert.throws(()=>f.authored.getAuthoredRevision('owner',rev(first,d)),err('draft_teacher_required',403));
   assert.throws(()=>f.authored.getAuthoredRevision('student',rev(first,d)),err('draft_teacher_required',403));
   assert.throws(()=>f.authored.getAuthoredRevision('a',rev(first,d,1,schoolB)),err('scope_denied',403));
   f.claims.get('a').grants.push(grant(schoolB));
   assert.throws(()=>f.authored.getAuthoredRevision('a',rev(first,d,1,schoolB)),err('draft_absent',404));
   assert.throws(()=>f.authored.getAuthoredRevision({...profile('prof-a','teacher')},rev(first,d)),err('session_required',401));
 }finally{f.db.close();}
});
test('committed receipt replay, author CAS and parent revision checks preserve original refs after later edits',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f), first=f.authored.create('a',data(d));
   const b=data(d,objective('Revisão docente'), 'change-author',{id:first.id,expectedRevision:1});
   const second=f.authored.revise('a',b);assert.equal(second.revision,2);
   assert.deepEqual(f.authored.revise('a',b),{...second,replayed:true});
   assert.throws(()=>f.authored.revise('a',{...b,item:objective('Divergência')}),err('author_request_conflict',409));
   assert.throws(()=>f.authored.revise('a',{...b,requestId:'late-edit'}),err('author_revision_conflict',409));
   const parent2=f.drafts.apply('a',{scope:schoolA,id:d.id,expectedRevision:1,requestId:'parent-changes',
     command:{type:'title',title:'Outro título de avaliação'}});
   assert.throws(()=>f.authored.revise('a',{...b,expectedRevision:2,requestId:'parent-stale'}),err('author_draft_changed',409));
   assert.deepEqual(f.authored.revise('a',b),{...second,replayed:true}); // original request remains historical
   const title3=objective('Revisão confirmada mais tarde');
   const third=f.authored.revise('a',data(parent2,title3,'latest-edit',{id:first.id,expectedRevision:2}));
   assert.equal(third.revision,3);assert.equal(third.draftRevision,2);
   assert.equal(f.authored.getAuthoredRevision('a',rev(first,d)).question.title,'Autoral em Matemática');
   assert.equal(f.authored.getAuthoredRevision('a',rev(second,d)).question.title,'Revisão docente');
   assert.equal(f.authored.getAuthoredRevision('a',rev(third,d)).question.title,title3.title);
   assert.equal(f.drafts.getDraft('a',{scope:schoolA,id:d.id}).revision,2);
   assert.equal(count(f,'q3_receipts'),2);
   assert.equal(count(f,'q3c_author_receipts'),3);
 }finally{f.db.close();}
});
test('final grant drift and failed receipt both roll back author rows with no effect to draft',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f);let calls=0;
   const drifting=createLocalAuthoredDraft({...f.opts,resolvePrincipal(token){
     const principal=f.claims.get(token);
     if(token==='a'&&++calls===5)return {...principal,grants:principal.grants.map(g=>({...g,epoch:g.epoch+1}))};
     return principal;
   }});
   assert.throws(()=>drifting.create('a',data(d)),err('actor_changed',403));
   f.db.exec("CREATE TEMP TRIGGER fail_author_confirmation BEFORE INSERT ON q3c_author_receipts BEGIN SELECT RAISE(ABORT,'fixture receipt error'); END");
   assert.throws(()=>f.authored.create('a',data(d)),/fixture receipt error/);
   f.db.exec('DROP TRIGGER fail_author_confirmation');
   for(const table of ['q3c_authored_questions','q3c_authored_revisions','q3c_author_receipts'])assert.equal(count(f,table),0);
   assert.equal(f.drafts.getDraft('a',{scope:schoolA,id:d.id}).revision,1);
   assert.equal(f.authored.create('a',data(d)).revision,1);
 }finally{f.db.close();}
});
function committed(f){
 const d=makeDraft(f),r=f.authored.create('a',data(d));
 return {d,r,expected:f.authored.getAuthoredRevision('a',rev(r,d))};
}
function verifyReopened(f,known){
 const {d,r,expected}=known;
 assert.deepEqual(f.authored.getAuthoredRevision('a',rev(r,d)),expected);
 assert.deepEqual(receipt(f,d,r.requestId),{...r,replayed:true});
 assert.equal(count(f,'q1_questions'),0);assert.equal(count(f,'q3_receipts'),1);
 assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[]);
}
test('native SQLite binary image reopens exact private authored revision and confirmed receipt on an independent handle',()=>{
 const f=authFixture();let state,image;
 try{state=committed(f);image=f.db.serialize();}finally{f.db.close();}
 const reopened=authFixture({image});
 try{verifyReopened(reopened,state);}finally{reopened.db.close();}
});
test('a writable host physically closes and reopens private authored draft revisions',t=>{
 let folder;
 try{folder=mkdtempSync(join(tmpdir(),'salta-author-fixture-'));}
 catch(e){if(e.code==='EROFS'||e.code==='EACCES')return t.skip('host does not allow a native temporary SQLite file');throw e;}
 try{
   const path=join(folder,'authors.sqlite'),a=authFixture({db:new DatabaseSync(path)});let state;
   try{state=committed(a);}finally{a.db.close();}
   const b=authFixture({db:new DatabaseSync(path),reopen:true});
   try{verifyReopened(b,state);}finally{b.db.close();}
 }finally{rmSync(folder,{recursive:true,force:true});}
});
test('native immutable author content and receipts reject conflict replacement and cannot lose head confirmation',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f),r=f.authored.create('a',data(d));
   f.db.exec('PRAGMA recursive_triggers=OFF');
   assert.throws(()=>f.db.exec('INSERT OR REPLACE INTO q3c_authored_questions SELECT * FROM q3c_authored_questions'),/immutable authored identity/);
   assert.throws(()=>f.db.exec('INSERT OR REPLACE INTO q3c_authored_revisions SELECT * FROM q3c_authored_revisions'),/must append/);
   assert.throws(()=>f.db.exec('INSERT OR REPLACE INTO q3c_author_receipts SELECT * FROM q3c_author_receipts'),/immutable author receipt/);
   f.db.exec('BEGIN IMMEDIATE');
   try{
     f.db.prepare('INSERT INTO q3c_authored_revisions SELECT draft_id,item_id,2,draft_revision,body,body_sha,at FROM q3c_authored_revisions WHERE item_id=?').run(r.id);
     f.db.prepare('UPDATE q3c_authored_questions SET head=2 WHERE id=?').run(r.id);
     assert.throws(()=>f.db.exec('COMMIT'),/FOREIGN KEY constraint failed/);
   }finally{f.db.exec('ROLLBACK');}
   assert.equal(f.authored.getAuthoredRevision('a',rev(r,d)).revision,1);
 }finally{f.db.close();}
});

test('existing official Q1 publication and Q3 draft slots still work independently on the additive schema',()=>{
 const f=authFixture();
 try{
   const d=makeDraft(f),r=f.authored.create('a',data(d));
   const official=show('original-oficial'),p=save(f.repo,official);
   review(f.repo,official);live(f.repo,official);
   const existing=f.drafts.apply('a',{scope:schoolA,id:d.id,expectedRevision:1,requestId:'existing-add',command:{
     type:'add',refs:[{id:official.id,revision:1}]
   }});
   const draft=f.drafts.getDraft('a',{scope:schoolA,id:d.id});
   assert.deepEqual(draft.slots.map(s=>[s.id,s.revision]),[[official.id,1]]);
   assert.equal(existing.revision,2);
   assert.equal(f.authored.getAuthoredRevision('a',rev(r,d)).question.id,r.id);
   assert.equal(f.repo.getEditorialRevision('owner',{id:official.id,revision:1}).id,official.id);
   assert.equal(f.repo.listAudit('owner')[0].seq,p.auditSeq);
   assert.equal(count(f,'q1_questions'),1);assert.equal(count(f,'q3_slots'),1);
   assert.equal(count(f,'q3_receipts'),2);assert.equal(count(f,'q3c_author_receipts'),1);
 }finally{f.db.close();}
});
