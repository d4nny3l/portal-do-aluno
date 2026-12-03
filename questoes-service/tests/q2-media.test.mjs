import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {createLocalCatalog} from '../catalog.mjs';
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

const migration=readFileSync(new URL('../migrations/0002_questions_media_local.sql',import.meta.url),'utf8');
const key=new Uint8Array(32).fill(10);
function crc(bytes){
 let v=0xffffffff;
 for(const b of bytes){v^=b;for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);}
 return (v^0xffffffff)>>>0;
}
function chunk(name,bytes){
 const n=Buffer.alloc(4),c=Buffer.alloc(4),data=Buffer.concat([Buffer.from(name),bytes]);
 n.writeUInt32BE(bytes.length);c.writeUInt32BE(crc(data));return Buffer.concat([n,data,c]);
}
function makePNG(pixel=0,type=0){
 const ih=Buffer.alloc(13);ih.writeUInt32BE(2,0);ih.writeUInt32BE(1,4);ih[8]=8;ih[9]=type;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ih),chunk('IDAT',deflateSync(Buffer.from([0,pixel,255]))),chunk('IEND',Buffer.alloc(0))]);
}
const mediaAsset=(id,bytes,extra={})=>({id,sha256:sha(bytes),rights:license,print:'grayscale',adapted:false,...extra});
const add=(q,a,{reserved=false}={})=>{q.assets.push(a);(reserved?q.resolution:q.content.stem).push({kind:'image',assetId:a.id,sha256:a.sha256,alt:'PNG sintético'});return q;};
function mediaFixture(){
 const f=fixture({assetReady:()=>true});f.db.exec(migration);
 const opts={...f.opts,mediaMode:true};
 return {...f,opts,legacy:f.repo,repo:createLocalRepository(opts),catalog:createLocalCatalog({...opts,cursorKey:key})};
}
function attest(repo,a,bytes,requestId='attest-1',extra={}){
 return repo.attestMedia('owner',{requestId,asset:a,sourceBytes:bytes,printBytes:bytes,evidenceDigest:sha('evidência sintética'),...extra});
}
const op=(repo,q)=>{save(repo,q,'save-'+q.id);review(repo,q,'review-'+q.id);return live(repo,q,0,'live-'+q.id);};
const get=(cat,id,showAnswers=false)=>cat.getQuestion('a',{id,scope:schoolA,showAnswers});
test('real grayscale PNG proof rejects wrong bytes, rights, and unauthenticated authors',()=>{
 const f=mediaFixture();
 try{
   const b=makePNG(), a=mediaAsset('original',b), corrupt=Buffer.from(b);corrupt[corrupt.length-1]^=1;
   assert.throws(()=>attest(f.repo,a,corrupt),err('media_png',400));
   assert.throws(()=>attest(f.repo,a,makePNG(2,2)),err('media_png',400));
   assert.throws(()=>attest(f.repo,a,makePNG(2)),err('media_hash',400));
   assert.throws(()=>attest(f.repo,{...a,rights:{...license,adaptation:false},adapted:true},b),err('media_rights',400));
   assert.throws(()=>f.repo.attestMedia('a',{}),err('owner_required',403));
   const done=attest(f.repo,a,b);assert.equal(done.state,'attested');assert.equal(attest(f.repo,a,b).replayed,true);
   assert.deepEqual(Buffer.from(f.db.prepare('SELECT png FROM q2m_blobs WHERE sha=?').get(a.sha256).png),b);
   const other=makePNG(9), derivative=mediaAsset('derivative',other,{adapted:true,rights:{...license,adaptation:true}});
   assert.equal(attest(f.repo,derivative,other,'attest-derived',{sourceBytes:b}).state,'attested');
   assert.deepEqual({...f.db.prepare('SELECT source_sha,print_sha FROM q2m_attestations WHERE adapted=1').get()},
     {source_sha:a.sha256,print_sha:derivative.sha256});
 }finally{f.db.close();}
});
test('catalogue requires complete epoch witness and preserves source versus solution access',()=>{
 const f=mediaFixture();
 try{
   const b=makePNG(),s=makePNG(31),a=mediaAsset('shown',b), x=mediaAsset('restricted',s);
   const q=add(add(show('with-proof'),a),x,{reserved:true});
   save(f.repo,q);review(f.repo,q);attest(f.repo,a,b);
   assert.throws(()=>live(f.repo,q),err('assets_not_verified',409));
   assert.equal(f.db.prepare('SELECT count(*) AS n FROM q2m_publications').get().n,0);
   attest(f.repo,x,s,'attest-reserved');
   assert.equal(live(f.repo,q).epoch,1);
   assert.deepEqual(f.catalog.search('a',{scope:schoolA}).items.map(i=>i.id),[q.id]);
   const first=get(f.catalog,q.id),full=get(f.catalog,q.id,true);
   assert.deepEqual(first.media,[{sourceKind:'question',sourceId:q.id,sourceRevision:1,assetId:a.id,sha256:a.sha256,role:'visible',print:{format:'png',color:'grayscale',width:2,height:1}}]);
   assert.deepEqual(full.media.map(x=>x.role),['visible','reserved']);
   assert.equal(JSON.stringify(first).includes(x.sha256),false);
   for(const forbidden of ['https://','bytes','evidenceDigest','rights_digest'])assert.equal(JSON.stringify(full).includes(forbidden),false);
   assert.throws(()=>f.catalog.getQuestion('student',{scope:schoolA,id:q.id,showAnswers:true}),err('role_denied',403));
   assert.throws(()=>f.catalog.getQuestion('b',{scope:schoolA,id:q.id,showAnswers:true}),err('scope_denied',403));
   const legacy=add(show('legacy-no-witness'),a);op(f.legacy,legacy);
   assert.equal(get(f.catalog,legacy.id),null);
 }finally{f.db.close();}
});
test('one revocation atomically holds every affected active epoch and survives reopening',()=>{
 const f=mediaFixture();let image;
 try{
   const b=makePNG(),a=mediaAsset('shared',b),att=attest(f.repo,a,b);
   const stimulus={schema:'salta.estimulo.v1',id:'same-stimulus',revision:1,body:[{kind:'image',assetId:a.id,sha256:a.sha256,alt:'Estímulo de teste'}],sources:[source],assets:[a]};
   f.repo.saveStimulus('owner',{requestId:'shared-stimulus',expectedHead:0,stimulus});
   const first=add(show('affected-one'),a),second=show('affected-two');
   second.content.stimulus={id:stimulus.id,revision:1};
   for(const q of [first,second])op(f.repo,q);
   assert.equal(get(f.catalog,second.id).media[0].sourceKind,'stimulus');
   assert.throws(()=>f.repo.revokeMedia('a',{id:att.id,requestId:'invalid'}),err('owner_required',403));
   const request={id:att.id,requestId:'revoke-both'};
   f.db.exec("CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON q1_receipts WHEN NEW.action='media.revoke' BEGIN SELECT RAISE(ABORT,'fixture rollback'); END");
   assert.throws(()=>f.repo.revokeMedia('owner',request),/fixture rollback/);
   assert.ok(get(f.catalog,first.id));assert.ok(get(f.catalog,second.id));
   assert.equal(f.db.prepare('SELECT count(*) AS n FROM q2m_revocations').get().n,0);
   f.db.exec('DROP TRIGGER fail_receipt');
   assert.equal(f.repo.revokeMedia('owner',request).held,2);
   assert.equal(f.repo.revokeMedia('owner',request).replayed,true);
   assert.equal(get(f.catalog,first.id),null);assert.equal(get(f.catalog,second.id),null);
   assert.deepEqual(f.db.prepare('SELECT DISTINCT epoch,state FROM q1_publications').all().map(x=>({...x})),[{epoch:2,state:'held'}]);
   image=f.db.serialize();
 }finally{f.db.close();}
 const r=fixture({image});
 try{
   const repo=createLocalRepository({...r.opts,mediaMode:true});
   assert.equal(read(repo,'affected-one'),null);assert.equal(read(repo,'affected-two'),null);
   assert.equal(r.db.prepare('SELECT count(*) AS n FROM q2m_revocations').get().n,1);
   assert.deepEqual(r.db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{r.db.close();}
});
test('revocation in final identity callback returns no stale reserved view',()=>{
 const f=mediaFixture();
 try{
   const b=makePNG(40),a=mediaAsset('late',b),att=attest(f.repo,a,b),q=add(show('gets-held'),a,{reserved:true});
   op(f.repo,q);
   let checks=0;
   const racing=createLocalCatalog({...f.opts,cursorKey:key,resolvePrincipal(id){
     if(id==='a'&&++checks===4)f.repo.revokeMedia('owner',{id:att.id,requestId:'hold-final'});
     return f.claims.get(id);
   }});
   assert.throws(()=>get(racing,q.id,true),err('catalog_changed',409));
   assert.equal(get(f.catalog,q.id,true),null);
 }finally{f.db.close();}
});

test('local migration does not permit retroactive proof or stale historical witness mutation',()=>{
 const f=mediaFixture();
 try{
  const b=makePNG(),a=mediaAsset('once',b),att=attest(f.repo,a,b);
  const q=add(show('native-link'),a);op(f.repo,q);
  assert.throws(()=>f.db.prepare("INSERT INTO q2m_refs VALUES(?,1,'question',?,1,'late',?,'visible')")
    .run(q.id,q.id,att.id),/must precede/);
  f.db.exec('PRAGMA recursive_triggers=OFF');
  assert.throws(()=>f.db.prepare('INSERT OR REPLACE INTO q2m_publications VALUES(?,1,1,2)').run(q.id),/must precede|immutable/);
  const previous=f.db.prepare('SELECT ref_count FROM q2m_publications WHERE question_id=?').get(q.id);
  assert.equal(previous.ref_count,1);
  f.db.prepare('INSERT INTO q2m_revocations VALUES(?)').run(att.id);
  assert.deepEqual({...f.db.prepare('SELECT epoch,state FROM q1_publications WHERE question_id=?').get(q.id)},{epoch:2,state:'held'});
  assert.equal(get(f.catalog,q.id),null);
 }finally{f.db.close();}
});

test('a shared derivative never guesses its original or switches provenance on revocation',()=>{
 const f=mediaFixture();
 try{
  const origA=makePNG(12),origB=makePNG(13),print=makePNG(14);
  const asset=mediaAsset('ambiguous',print,{adapted:true,rights:{...license,adaptation:true}});
  const a=attest(f.repo,asset,print,'attest-original-a',{sourceBytes:origA});
  const qA=add(show('already-linked'),asset);op(f.repo,qA);
  const b=attest(f.repo,asset,print,'attest-original-b',{sourceBytes:origB});
  assert.notEqual(a.id,b.id);
  assert.equal(f.db.prepare('SELECT attestation_id FROM q2m_refs WHERE question_id=?').get(qA.id).attestation_id,a.id);
  const qB=add(show('needs-provenance'),asset);
  save(f.repo,qB,'save-amb');review(f.repo,qB,'review-amb');
  assert.throws(()=>live(f.repo,qB,0,'publish-amb'),err('media_provenance_ambiguous',409));
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM q2m_publications WHERE question_id=?').get(qB.id).n,0);
  assert.ok(get(f.catalog,qA.id));
  assert.equal(f.repo.revokeMedia('owner',{requestId:'retire-original-a',id:a.id}).held,1);
  assert.equal(get(f.catalog,qA.id),null);
  assert.throws(()=>live(f.repo,qB,0,'publish-amb'),err('media_provenance_ambiguous',409));
  assert.equal(get(f.catalog,qB.id),null);
 }finally{f.db.close();}
});
