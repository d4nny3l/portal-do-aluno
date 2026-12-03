import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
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
function fixture({db=new DatabaseSync(':memory:'),image, assetReady}={}){
 if(image)db.deserialize(image);else db.exec(sql);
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

test('native SQLite stores immutable revision, atomic publication and traceable authorized owner audit',()=>{
 const {db,repo}=fixture();
 try{
   const q=show(),draft=save(repo,q);
   assert.deepEqual(draft,{id:q.id,revision:1,state:'draft',auditSeq:1,replayed:false});
   assert.equal(read(repo,q.id),null);
   assert.equal(review(repo,q).state,'review');
   const result=live(repo,q);assert.equal(result.epoch,1);
   q.content.response.correct=['a']; // Does not mutate immutable stored bytes.
   assert.deepEqual(read(repo,q.id,{showAnswers:true}).content.response.correct,['b']);
   const hidden=read(repo,q.id);
   assert.equal('resolution' in hidden,false);assert.equal('correct' in hidden.content.response,false);
   const body=db.prepare('SELECT body FROM q1_revisions').get().body;
   assert.equal(JSON.parse(body).state,'draft');
   assert.throws(()=>db.exec("UPDATE q1_revisions SET body='{}'"),/immutable revision/);
   assert.throws(()=>db.exec("DELETE FROM q1_audit"),/immutable audit/);
   assert.throws(()=>db.exec("DELETE FROM q1_publications"),/publication witness/);
   const events=repo.listAudit('owner');
   assert.deepEqual(events.map(x=>x.action),['official.save','official.review','official.publish']);
   assert.ok(events.every(x=>x.issuer===issuer&&x.subject===ownerIdentity.subject));
   assert.equal('body' in events[2],false);
 }finally{db.close();}
});
test('teacher catalogue access uses exact current grants, never caller owner claims or student sessions',()=>{
 const {db,repo,claims}=fixture();
 try{
   const q=show();published(repo,q);
   assert.equal(repo.getOfficial('b',{scope:schoolB,id:q.id}).id,q.id);
   assert.throws(()=>repo.getOfficial('a',{scope:schoolB,id:q.id}),err('scope_denied',403));
   assert.throws(()=>repo.getOfficial('a',{scope:{...schoolA,periodId:'forjado'},id:q.id}),err('scope_denied',403));
   assert.throws(()=>repo.getOfficial('student',{scope:schoolA,id:q.id}),err('role_denied',403));
   assert.throws(()=>repo.getOfficial({id:'prof-a',role:'teacher',grants:[grant(schoolA)]},{scope:schoolA,id:q.id}),err('session_required',401));
   assert.throws(()=>repo.saveQuestion('a',{requestId:'x',expectedHead:0,question:show('forjada')}),err('owner_required',403));
   assert.throws(()=>repo.saveQuestion('forged-owner',{requestId:'x',expectedHead:0,question:show('forjada')}),err('owner_required',403));
   assert.throws(()=>repo.listAudit('wrong-issuer'),err('role_denied',403));
   assert.throws(()=>repo.getEditorialRevision('a',{id:q.id,revision:1}),err('owner_required',403));
   claims.get('a').expiresAt=CLOCK;assert.throws(()=>read(repo),err('session_required',401));
   claims.get('a').expiresAt=CLOCK+10;claims.get('a').grants[0].epoch=0;
   assert.throws(()=>read(repo),err('scope_denied',403));
 }finally{db.close();}
});
test('CAS and idempotent receipts require the same actor, operation and body and never run twice',()=>{
 const {db,repo,claims}=fixture();
 try{
   const q=show(),saved=save(repo,q);assert.deepEqual(save(repo,q),{...saved,replayed:true});
   const reorder=Object.fromEntries(Object.entries(q).reverse());assert.equal(save(repo,reorder).replayed,true);
   assert.throws(()=>save(repo,{...q,title:'Mesmo request diferente'}),err('request_conflict',409));
   assert.throws(()=>review(repo,q,'save-1'),err('request_conflict',409));
   assert.throws(()=>save(repo,q,'nao-refrente'),err('revision_conflict',409));
   review(repo,q);const active=live(repo,q);assert.equal(live(repo,q).replayed,true);
   assert.deepEqual(repo.listAudit('owner').map(x=>x.seq),[1,2,3]);
   const withdrawn=repo.suspend('owner',{requestId:'withdraw-1',id:q.id,revision:1,expectedEpoch:1,state:'withdrawn'});
   assert.equal(withdrawn.epoch,2);assert.equal(read(repo),null);
   // An old receipt is historical, not authorization to restore the pointer.
   assert.deepEqual(live(repo,q),{...active,replayed:true});assert.equal(read(repo),null);
   claims.get('owner').enabled=false;assert.throws(()=>live(repo,q),err('session_required',401));
 }finally{db.close();}
});
test('new draft never replaces published pointer; hold/withdraw and stale epoch fail closed',()=>{
 const {db,repo}=fixture();
 try{
   const q=show();published(repo,q);
   const second={...q,revision:2,title:'Nova edição de teste'};
   save(repo,second,'save-2');review(repo,second,'review-2');
   assert.equal(read(repo).revision,1);
   assert.throws(()=>repo.suspend('owner',{requestId:'wrong-hold',id:q.id,revision:1,expectedEpoch:2,state:'held'}),err('publication_conflict',409));
   repo.suspend('owner',{requestId:'hold',id:q.id,revision:1,expectedEpoch:1,state:'held'});
   assert.equal(read(repo),null);
   assert.throws(()=>live(repo,second,1,'wrong-pub'),err('publication_conflict',409));
   assert.equal(live(repo,second,2,'publish-2').epoch,3);
   assert.equal(read(repo).revision,2);
   assert.equal(repo.getEditorialRevision('owner',{id:q.id,revision:1}).state,'archived');
   repo.suspend('owner',{requestId:'withdraw-new',id:q.id,revision:2,expectedEpoch:3,state:'withdrawn'});
   assert.equal(read(repo),null);
   assert.equal(repo.getEditorialRevision('owner',{id:q.id,revision:2}).title,second.title);
 }finally{db.close();}
});
test('publishing verifies rights/stimulus/media, and no solution-only assets leak in default view',()=>{
 const picture=sha(Buffer.from('fixture-media')),hiddenAsset=sha(Buffer.from('fixture-solution'));
 const ready=new Set([picture]);
 const {db,repo}=fixture({assetReady:obj=>ready.has(obj.sha256)});
 try{
   const q=show(),a=(id,sha256)=>({id,sha256,rights:license,print:'grayscale',adapted:false});
   q.assets=[a('visivel',picture),a('solucao',hiddenAsset)];
   q.content.stem.push({kind:'image',assetId:'visivel',sha256:picture,alt:'Figura sintética'});
   q.resolution.push({kind:'image',assetId:'solucao',sha256:hiddenAsset,alt:'Ilustração da solução sintética'});
   q.content.stimulus={id:'est-teste',revision:1};
   save(repo,q);review(repo,q);
   assert.throws(()=>live(repo,q),err('publication_blocked',409));
   repo.saveStimulus('owner',{requestId:'stim',expectedHead:0,stimulus:{
     schema:'salta.estimulo.v1',id:'est-teste',revision:1,body:line('Estímulo de teste.'),sources:[source],assets:[]
   }});
   assert.throws(()=>live(repo,q),err('assets_not_verified',409));
   ready.add(hiddenAsset);assert.equal(live(repo,q).state,'active');
   assert.deepEqual(read(repo).assets.map(a=>a.id),['visivel']);
   assert.deepEqual(read(repo,q.id,{showAnswers:true}).assets.map(a=>a.id),['visivel','solucao']);
   const other=show('sem-licenca');other.sources=[];
   save(repo,other,'save-other');review(repo,other,'review-other');
   assert.throws(()=>live(repo,other,0,'publish-other'),err('publication_blocked',409));
 }finally{db.close();}
});
test('fault in receipt and authoritative epoch change roll back all rows, state and audit',()=>{
 const {db,repo,opts,claims}=fixture();
 try{
   db.exec("CREATE TEMP TRIGGER artificial_receipt_fault BEFORE INSERT ON q1_receipts BEGIN SELECT RAISE(ABORT,'fixture write failure'); END");
   assert.throws(()=>save(repo,show()),/fixture write failure/);
   for(const name of ['q1_questions','q1_revisions','q1_review_state','q1_audit','q1_receipts']){
     assert.equal(db.prepare('SELECT count(*) AS n FROM '+name).get().n,0);
   }
   db.exec('DROP TRIGGER artificial_receipt_fault');
   let count=0;
   const changing=createLocalRepository({...opts,resolvePrincipal(key){
     const a=claims.get(key);return key==='owner'?{...a,epoch:++count<3?a.epoch:a.epoch+1}:a;
   }});
   assert.throws(()=>save(changing,show()),err('actor_changed',403));
   assert.equal(repo.listAudit('owner').length,0);
   assert.equal(db.prepare('SELECT count(*) AS n FROM q1_questions').get().n,0);
   assert.equal(save(repo,show()).auditSeq,1);
 }finally{db.close();}
});
test('second access check rejects grant epoch revocation before returning protected projection',()=>{
 const {db,repo,opts,claims}=fixture();
 try{
   published(repo);
   let checks=0;
   const changing=createLocalRepository({...opts,resolvePrincipal(key){
     const a=claims.get(key);
     return key==='a'?{...a,grants:a.grants.map(g=>({...g,epoch:++checks<2?g.epoch:g.epoch+1}))}:a;
   }});
   assert.throws(()=>read(changing,'questao-teste',{showAnswers:true}),err('actor_changed',403));
 }finally{db.close();}
});
test('real SQLite binary artifact survives closing and a new DB handle, preserving tombstone and receipts',()=>{
 const a=fixture();const q=show();let image;
 try{
   published(a.repo,q);
   a.repo.suspend('owner',{requestId:'retirada',id:q.id,revision:1,expectedEpoch:1,state:'withdrawn'});
   image=a.db.serialize();assert.equal(Buffer.from(image).subarray(0,16).toString(),'SQLite format 3\0');
 }finally{a.db.close();}
 const restored=fixture({image});
 try{
   assert.equal(read(restored.repo),null);
   assert.equal(restored.repo.getEditorialRevision('owner',{id:q.id,revision:1}).state,'archived');
   assert.deepEqual(restored.repo.listAudit('owner').map(x=>x.action),['official.save','official.review','official.publish','official.withdrawn']);
   assert.equal(live(restored.repo,q).replayed,true);assert.equal(read(restored.repo),null);
   assert.deepEqual(restored.db.prepare('PRAGMA foreign_key_check').all(),[]);
   assert.equal(Object.values(restored.db.prepare('PRAGMA integrity_check').get())[0],'ok');
 }finally{restored.db.close();}
});

test('last live check denies stale projections after hold, withdrawal and replacement',()=>{
 for(const change of ['held','withdrawn','republished']){
   const picture=sha(Buffer.from('fixture-late-media'));
   let onMedia;
   const {db,repo,opts,claims}=fixture({assetReady:()=>{onMedia?.();return true;}});
   try{
     const q=show();q.assets=[{id:'foto',sha256:picture,rights:license,print:'grayscale',adapted:false}];
     q.resolution.push({kind:'image',assetId:'foto',sha256:picture,alt:'Solução sintética'});
     published(repo,q);
     assert.equal(read(repo,q.id,{showAnswers:true}).assets.length,1);
     if(change==='republished'){
       const second={...q,revision:2,title:'Edição nova'};
       save(repo,second,'save-2');review(repo,second,'review-2');
       let checks=0;
       const reading=createLocalRepository({...opts,resolvePrincipal(key){
         // Move the pointer inside the final principal recheck to prove ordering.
         if(key==='a'&&++checks===2)live(repo,second,1,'publish-2');
         return claims.get(key);
       }});
       assert.equal(read(reading,q.id,{showAnswers:true}),null);
       assert.equal(read(repo,q.id).revision,2);
     }else{
       onMedia=()=>{onMedia=undefined;repo.suspend('owner',{requestId:'late-'+change,id:q.id,revision:1,expectedEpoch:1,state:change});};
       assert.equal(read(repo,q.id,{showAnswers:true}),null);
       assert.equal(read(repo,q.id),null);
     }
   }finally{db.close();}
 }
});

test('native schema blocks conflicting inserts with recursive triggers disabled, preserving original identities and epochs',()=>{
 const {db,repo}=fixture();
 try{
   db.exec('PRAGMA recursive_triggers = OFF');
   assert.equal(db.prepare('PRAGMA recursive_triggers').get().recursive_triggers,0);
   const q=show();published(repo,q);
   repo.saveStimulus('owner',{requestId:'stim-locked',expectedHead:0,stimulus:{
     schema:'salta.estimulo.v1',id:'est-locked',revision:1,body:line('Figura intocada'),sources:[source],assets:[]
   }});
   repo.suspend('owner',{requestId:'withdraw-lock',id:q.id,revision:1,expectedEpoch:1,state:'withdrawn'});
   const writes=[
     ['q1_questions',"SELECT id,2 FROM q1_questions",/head already exists/],
     ['q1_revisions',"SELECT question_id,revision,'{}',body_sha256,created_at FROM q1_revisions",/immutable revision/],
     ['q1_review_state',"SELECT question_id,revision,'published' FROM q1_review_state",/editorial row already exists/],
     ['q1_publications',"SELECT question_id,revision,1,'active' FROM q1_publications",/publication witness/],
     ['q1_stimulus_revisions',"SELECT stimulus_id,revision,'{}',body_sha256,created_at FROM q1_stimulus_revisions",/immutable stimulus/],
     ['q1_audit',"SELECT seq,actor_id,issuer,subject,request_id,'forged',object_id,revision,at FROM q1_audit WHERE seq=1",/immutable audit/],
     ['q1_receipts',"SELECT issuer,subject,request_id,actor_id,action,body_sha256,'{}',audit_seq FROM q1_receipts WHERE audit_seq=1",/immutable receipt/],
     ['q1_receipts',"SELECT issuer,subject,'other-request',actor_id,action,body_sha256,'{}',audit_seq FROM q1_receipts WHERE audit_seq=1",/immutable receipt/],
     ['q1_receipts',"SELECT issuer,subject,request_id,actor_id,action,body_sha256,'{}',2 FROM q1_receipts WHERE audit_seq=1",/immutable receipt/],
   ];
   db.exec('BEGIN IMMEDIATE');
   try{
     for(const [table,rows,message] of writes){
       const before=db.prepare('SELECT * FROM '+table).all();
       assert.throws(()=>db.exec('INSERT OR REPLACE INTO '+table+' '+rows),message);
       assert.deepEqual(db.prepare('SELECT * FROM '+table).all(),before);
     }
     assert.throws(()=>db.exec("INSERT OR REPLACE INTO q1_revisions(rowid,question_id,revision,body,body_sha256,created_at) SELECT 1,question_id,revision+1,body,body_sha256,created_at FROM q1_revisions"),/no column named rowid/);
     db.exec('COMMIT');
   }catch(error){db.exec('ROLLBACK');throw error;}
   assert.equal(read(repo),null);
   assert.deepEqual({...db.prepare('SELECT revision,epoch,state FROM q1_publications').get()},{revision:1,epoch:2,state:'withdrawn'});
   assert.equal(live(repo,q).replayed,true);
   const second=show(q.id,2);
   save(repo,second,'save-2');review(repo,second,'review-2');assert.equal(live(repo,second,2,'publish-2').epoch,3);
   assert.equal(read(repo).revision,2);
   assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
});
