import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createLocalVersionPreview} from '../version-preview.mjs';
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
function build(f,{manual=false}={}){
 const a=seed(f.repo,'first-version');let b=show('second-version');
 if(manual)b.content.response={kind:'numeric',value:'2.5',tolerance:'0.02',unit:'m'};
 publishedQuestion(f.repo,b);
 const made=create(f.drafts,'new-draft'),ack=act(f.drafts,made.id,1,'the-selection',add(a,b));
 return {id:made.id,revision:ack.revision,questions:[a,b]};
}
function publishedQuestion(repo,q){
 save(repo,q,'save-'+q.id);review(repo,q,'review-'+q.id);return live(repo,q,0,'publish-'+q.id);
}
const input=(d,more={})=>({id:d.id,scope:schoolA,expectedRevision:d.revision,seed:'ensaio-2027',
 modes:{A:'original',B:'questions',C:'alternatives'},...more});
const COUNT='SELECT total_changes() AS n';
test('native local preview derives stable variants, scores and keys from actual committed scoped draft refs only',()=>{
 const f=draftFixture();
 try{
  const d=build(f,{manual:true}), draft=get(f.drafts,d.id);
  act(f.drafts,d.id,2,'shared-value',{type:'scoring',mode:'shared',pointsMilli:1750});d.revision=3;
  const before=f.db.prepare(COUNT).get().n,preview=createLocalVersionPreview(f.opts);
  const base=preview.preview('a',input(d));
  assert.deepEqual(base,preview.preview('a',input(d)));
  assert.equal(base.assessedDraft,d.id);assert.equal(base.draftRevision,3);
  assert.equal(base.totalPointsMilli,3500);assert.equal(base.variantCount,3);
  assert.equal(Object.hasOwn(base,'correction'),false);assert.equal(JSON.stringify(base).includes('0.02'),false);
  for(const v of base.versions)assert.deepEqual(v.items.map(r=>[r.id,r.revision,r.pointsMilli]).sort(),
    draft.slots.map(r=>[r.id,r.revision,1750]).sort());
  const revealed=preview.preview('a',input(d,{includeKeys:true}));
  const A=revealed.correction[0];
  assert.deepEqual(A.items[1].responses[0],{childId:null,kind:'numeric',requiresManual:true,value:'2.5',tolerance:'0.02',unit:'m'});
  assert.equal(revealed.q4.status,'incompatible_logical_layout');
  assert.equal(revealed.q4.sharedPhysicalManifestProved,false);
  assert.equal(f.db.prepare(COUNT).get().n,before);
  assert.equal(get(f.drafts,d.id).revision,3);
  assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{f.db.close();}
});
test('only the same authorized teacher in exact scope may simulate, even when slots or keys are requested',()=>{
 const f=draftFixture();
 try{
  const d=build(f),preview=createLocalVersionPreview(f.opts),args=input(d,{includeKeys:true});
  assert.throws(()=>preview.preview('c',args),err('draft_absent',404));
  assert.throws(()=>preview.preview('student',args),err('draft_teacher_required',403));
  assert.throws(()=>preview.preview('owner',args),err('draft_teacher_required',403));
  assert.throws(()=>preview.preview('missing',args),err('session_required',401));
  assert.throws(()=>preview.preview('a',input(d,{scope:schoolB})),err('scope_denied',403));
  assert.throws(()=>preview.preview('a',input(d,{question:show()})),err('version_input_invalid',400));
  assert.throws(()=>preview.preview('a',input(d,{seed:'x'.repeat(129)})),err('version_input_invalid',400));
  assert.throws(()=>preview.preview('a',input(d,{optionLocks:Array(257).fill({})})),err('version_input_invalid',400));
  const empty=create(f.drafts,'empty');
  assert.throws(()=>preview.preview('a',input(empty)),err('version_empty_draft',409));
 }finally{f.db.close();}
});
test('stale head and publication hold both fail closed; no automatic equivalent selection or version is persisted',()=>{
 const f=draftFixture();
 try{
  const d=build(f),preview=createLocalVersionPreview(f.opts);
  const fresh=act(f.drafts,d.id,d.revision,'changed-title',{type:'title',title:'Revisão nova do professor'});
  assert.throws(()=>preview.preview('a',input(d)),err('version_draft_changed',409));
  d.revision=fresh.revision;
  f.repo.suspend('owner',{requestId:'held-before-preview',id:d.questions[0].id,revision:1,expectedEpoch:1,state:'held'});
  assert.throws(()=>preview.preview('a',input(d,{includeKeys:true})),err('version_draft_changed',409));
  assert.deepEqual(get(f.drafts,d.id).slots.map(r=>r.id),['first-version','second-version']);
  assert.equal(receipt(f.drafts,'any-version'),null);
 }finally{f.db.close();}
});
test('the final authority callback cannot leave a stale scope or publication witness eligible',()=>{
 const f=draftFixture();
 try{
  const q=seed(f.repo,'hold-final'),made=create(f.drafts),r=act(f.drafts,made.id,1,'pin-ref',add(q));
  let calls=0;
  const changing=createLocalVersionPreview({...f.opts,resolvePrincipal(token){
    const who=f.claims.get(token);
    if(token==='a'&&++calls===8)return {...who,grants:who.grants.map(g=>({...g,epoch:g.epoch+1}))};
    return who;
  }});
  assert.throws(()=>changing.preview('a',input(r,{includeKeys:true})),err('actor_changed',403));
  calls=0;
  const holding=createLocalVersionPreview({...f.opts,resolvePrincipal(token){
    if(token==='a'&&++calls===8)f.repo.suspend('owner',{requestId:'hold-at-final-callback',id:q.id,revision:1,expectedEpoch:1,state:'held'});
    return f.claims.get(token);
  }});
  assert.throws(()=>holding.preview('a',input(r,{includeKeys:true})),err('version_draft_changed',409));
  assert.equal(get(f.drafts,r.id).slots[0].available,false);
 }finally{f.db.close();}
});
test('trusted canonical stimulus records remain grouped and no text or provenance reaches the public logical plan',()=>{
 const f=draftFixture();
 try{
   const stim={schema:'salta.estimulo.v1',id:'contexto',revision:1,body:line('Estímulo reservado para o leitor autorizado.'),sources:[source],assets:[]};
   f.repo.saveStimulus('owner',{requestId:'save-context',expectedHead:0,stimulus:stim});
   const a=show('grupo-a'),b=show('grupo-b');
   for(const q of [a,b]){q.content.stimulus={id:stim.id,revision:1};publishedQuestion(f.repo,q);}
   const c=seed(f.repo,'fora-do-grupo'),d=create(f.drafts),r=act(f.drafts,d.id,1,'grupo-exato',add(a,b,c));
   const preview=createLocalVersionPreview(f.opts),p=preview.preview('a',input(r));
   assert.ok(p.versions.every(v=>v.items[0].id===a.id&&v.items[1].id===b.id));
   assert.ok(p.versions.every(v=>v.items.every(x=>!x.stimulusRefs.length||x.stimulusRefs[0]==='contexto@1')));
   assert.equal(JSON.stringify(p).includes('Estímulo reservado'),false);
   assert.equal(JSON.stringify(p).includes('https://'),false);
 }finally{f.db.close();}
});

test('a catalogued PNG witness may authorize a pinned ref, but media bytes are not returned and revocation blocks it',()=>{
 const f=draftFixture();
 try{
   const p=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAAAAADRSSBWAAAAC0lEQVR4nGNg+A8AAQIBAEK+vGgAAAAASUVORK5CYII=','base64');
   const asset={id:'figura',sha256:sha(p),rights:license,print:'grayscale',adapted:false},q=show('com-figura');
   q.assets=[asset];q.content.stem.push({kind:'image',assetId:asset.id,sha256:asset.sha256,alt:'Figura sintética'});
   const media=createLocalRepository({...f.opts,mediaMode:true});
   const proof=media.attestMedia('owner',{requestId:'proof',asset,sourceBytes:p,printBytes:p,evidenceDigest:sha('fixture')});
   publishedQuestion(media,q);
   const d=create(f.drafts),ack=act(f.drafts,d.id,1,'pin-print',add(q));
   const preview=createLocalVersionPreview(f.opts),result=preview.preview('a',input(ack,{includeKeys:true}));
   const wire=JSON.stringify(result);
   assert.equal(wire.includes(asset.sha256),false);assert.equal(wire.includes(p.toString('base64')),false);
   assert.equal(wire.includes('Figura sintética'),false);
   assert.equal(media.revokeMedia('owner',{requestId:'remove-proof',id:proof.id}).held,1);
   assert.throws(()=>preview.preview('a',input(ack,{includeKeys:true})),err('version_draft_changed',409));
 }finally{f.db.close();}
});
