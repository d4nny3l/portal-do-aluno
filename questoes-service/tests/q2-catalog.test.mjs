import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createLocalRepository,RepositoryError} from '../repository.mjs';
import {createLocalCatalog} from '../catalog.mjs';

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

const key=new Uint8Array(32).fill(18);
function testCatalog(options={}){
 const a=fixture(options);let time=CLOCK;
 const catalog=createLocalCatalog({...a.opts,clock:()=>time,cursorKey:key});
 const search=(args={},credential='a')=>catalog.search(credential,{scope:schoolA,...args});
 return {...a,catalog,search,advance(ms){time+=ms}};
}
function seed(repo,id,{title='Equação sintética',stem='Problema local de Álgebra',configure=()=>{},action='active'}={}){
 const q=show(id);q.title=title;q.content.stem=line(stem);configure(q);
 save(repo,q,'save-'+id);if(action==='draft')return q;
 review(repo,q,'review-'+id);live(repo,q,0,'publish-'+id);
 if(action!=='active')repo.suspend('owner',{requestId:action+'-'+id,id,revision:1,expectedEpoch:1,state:action});
 return q;
}
const absent={items:[],nextCursor:null}, getIds=p=>p.items.map(i=>i.id);
test('search works with Portuguese accents, exact IDs and filters combined on one classification',()=>{
 const {db,repo,search}=testCatalog();
 try{
   const curriculum={system:'bncc',code:'EF08MA07',matrix:'BNCC',revision:'fixture-v1',evidence:'https://example.invalid/fixture',status:'verified'};
   seed(repo,'MAT-a',{title:'Árvore e equação',configure(q){
     q.classifications=[{...topic,schoolYear:'ano-09'},{...topic,topic:'geometria',curriculum:[curriculum]}];
   }});
   seed(repo,'MAT-b',{title:null,configure(q){
     q.classifications=[{...topic,curriculum:[curriculum]},{...topic,subtopic:'linear',curriculum:[curriculum]}];
   }});
   assert.deepEqual(getIds(search({text:'Arvore EQUACAO'})),['MAT-a']);
   assert.deepEqual(getIds(search({text:'algebra',sort:'id-desc'})),['MAT-b','MAT-a']);
   assert.deepEqual(getIds(search({filters:{topic:'equacoes',schoolYear:'ano-08',difficulty:'media',type:'multiple_choice',curriculum:{system:'bncc',code:'EF08MA07',matrix:'BNCC',revision:'fixture-v1'}}})),['MAT-b']);
   assert.deepEqual(search({id:'mat-a'}),absent);
   assert.deepEqual(getIds(search({id:'MAT-a'})),['MAT-a']);
   assert.deepEqual(search({id:'MAT-a',text:'nunca-houve'}),absent);
   assert.deepEqual(search({text:"%' OR 1=1 --"}),absent);
   assert.throws(()=>search({filters:{unknown:['foo']}}),err('catalog_query_invalid',400));
 }finally{db.close();}
});
test('authorized scored pages match active material only, without duplicate IDs or withheld row influence',()=>{
 const img=sha(Buffer.from('fixture reversible asset'));
 const {db,repo,search}=testCatalog({assetReady:()=>true});
 try{
   seed(repo,'b-text',{title:'Nada no título',stem:'Álgebra'});
   seed(repo,'c-title',{title:'Álgebra principal'});
   seed(repo,'d-title',{title:'Álgebra secundária'});
   seed(repo,'a-draft',{title:'Álgebra',action:'draft'});
   seed(repo,'a-held',{title:'Álgebra',action:'held'});
   seed(repo,'a-withdrawn',{title:'Álgebra',action:'withdrawn'});
   seed(repo,'a-blocked',{title:'Álgebra',configure(q){
      q.assets=[{id:'fixture',sha256:img,print:'grayscale',adapted:false,rights:license}];
      q.content.stem.push({kind:'image',assetId:'fixture',sha256:img,alt:'Ativo ausente'});
   }});
   const args={text:'algebra',limit:1};
   const a=search(args),b=search({...args,cursor:a.nextCursor}),c=search({...args,cursor:b.nextCursor});
   assert.deepEqual([a,b,c].flatMap(getIds),['c-title','d-title','b-text']);
   assert.equal(c.nextCursor,null);
   assert.deepEqual(search({id:'a-held'}),absent);
   assert.deepEqual(search({id:'a-blocked'}),absent);
   assert.deepEqual(search({id:'a-withdrawn'}),absent);
 }finally{db.close();}
});
test('empty catalog denies pupils, missing sessions and cross-grant requests; cursors are scoped, encrypted and expire',()=>{
 const {db,repo,search,claims,advance}=testCatalog();
 try{
   assert.throws(()=>search({},'student'),err('role_denied',403));
   assert.throws(()=>search({},'missing'),err('session_required',401));
   assert.throws(()=>search({scope:schoolB}),err('scope_denied',403));
   assert.throws(()=>search({},'forged-owner'),err('owner_required',403));
   assert.deepEqual(search(),absent);
   seed(repo,'a-title');seed(repo,'b-title');
   const args={limit:1,sort:'id-asc',text:'ALgÉBRA'};
   const first=search(args); const cursor=first.nextCursor;assert.ok(cursor);
   assert.equal(Buffer.from(cursor,'base64url').includes(Buffer.from('a-title')),false);
   assert.deepEqual(getIds(search({...args,text:'algebra',cursor})),['b-title']);
   for(const change of [{limit:2},{sort:'id-desc'},{text:'matematica'},{filters:{topic:'equacoes'}}])
     assert.throws(()=>search({...args,...change,cursor}),err('catalog_cursor_invalid',400));
   const tampered=(cursor[0]==='A'?'B':'A')+cursor.slice(1);
   assert.throws(()=>search({...args,cursor:tampered}),err('catalog_cursor_invalid',400));
   const b=claims.get('b');b.grants.push(grant(schoolA));
   assert.throws(()=>search({...args,cursor},'b'),err('catalog_cursor_invalid',400));
   const a=claims.get('a');a.grants.push(grant(schoolB));
   assert.throws(()=>search({...args,cursor,scope:schoolB}),err('catalog_cursor_invalid',400));
   a.grants[0].epoch++;
   assert.throws(()=>search({...args,cursor}),err('catalog_cursor_invalid',400));
   a.grants[0].epoch--;
   for(const g of a.grants)g.expiresAt=CLOCK+600000;a.expiresAt=CLOCK+600000;advance(300001);
   assert.throws(()=>search({...args,cursor}),err('catalog_cursor_invalid',400));
 }finally{db.close();}
});
test('search ignores solutions and Q2 blocks unprovable media even on explicit scoped detail',()=>{
 const hidden=sha(Buffer.from('unique-hidden-media'));
 const {db,repo,catalog,search}=testCatalog({assetReady:()=>true});
 try{
   seed(repo,'a-hidden',{configure(q){
     q.resolution=line('palavra-secreta');
     q.assets=[{id:'canario',sha256:hidden,print:'grayscale',adapted:false,rights:license}];
     q.resolution.push({kind:'image',assetId:'canario',sha256:hidden,alt:'imagem-secreta'});
   }});
   assert.deepEqual(search({text:'palavra-secreta'}),absent);assert.deepEqual(search({text:'imagem-secreta'}),absent);
   seed(repo,'b-text-only');
   const items=search().items;assert.deepEqual(getIds({items}),['b-text-only']);
   assert.deepEqual(Object.keys(items[0]).sort(),['classifications','difficulty','discipline','id','revision','title','types']);
   const args={id:'a-hidden',scope:schoolA};
   assert.equal(catalog.getQuestion('a',args),null);
   assert.equal(catalog.getQuestion('a',{...args,showAnswers:true}),null);
   const textArgs={...args,id:'b-text-only'};
   const item=catalog.getQuestion('a',textArgs);
   assert.deepEqual(item.assets,[]);assert.equal('resolution' in item,false);assert.equal('correct' in item.content.response,false);
   assert.deepEqual(catalog.getQuestion('a',{...textArgs,showAnswers:true}).content.response.correct,['b']);
   assert.throws(()=>catalog.getQuestion('b',{...args,showAnswers:true}),err('scope_denied',403));
   assert.throws(()=>catalog.getQuestion('student',{...args,showAnswers:true}),err('role_denied',403));
 }finally{db.close();}
});
test('final authority callback can hold a page row/detail or revoke the grant without disclosure',()=>{
 const {db,repo,search,opts,claims}=testCatalog();
 const onCheck=(n,change)=>{
   let checks=0;
   return createLocalCatalog({...opts,cursorKey:key,resolvePrincipal(id){
     if(id==='a'&&++checks===n)change();
     return claims.get(id);
   }});
 };
 try{
   seed(repo,'a-first');seed(repo,'b-last');
   const scope=schoolA;
   const racing=onCheck(6,()=>repo.suspend('owner',{requestId:'hold-during-search',id:'a-first',revision:1,expectedEpoch:1,state:'held'}));
   assert.throws(()=>racing.search('a',{scope,limit:1}),err('catalog_changed',409));
   assert.deepEqual(getIds(search()),['b-last']);
   const revoking=onCheck(4,()=>{claims.get('a').grants[0].enabled=false;});
   assert.throws(()=>revoking.search('a',{scope}),err('scope_denied',403));
   claims.get('a').grants[0].enabled=true;
   const detail=onCheck(4,()=>repo.suspend('owner',{requestId:'hold-during-detail',id:'b-last',revision:1,expectedEpoch:1,state:'held'}));
   assert.throws(()=>detail.getQuestion('a',{scope,id:'b-last',showAnswers:true}),err('catalog_changed',409));
   assert.deepEqual(search(),absent);
 }finally{db.close();}
});
test('dynamic readiness flips are never trusted for media in either detail or page projection',()=>{
 const img=sha(Buffer.from('proofless-media'));
 let ready=true;
 const {db,repo,opts,claims}=testCatalog({assetReady:()=>ready});
 try{
   seed(repo,'a-hidden',{configure(q){
     q.assets=[{id:'asset',sha256:img,print:'grayscale',adapted:false,rights:license}];
     q.resolution.push({kind:'image',assetId:'asset',sha256:img,alt:'Imagem reservada'});
   }});
   seed(repo,'b-first');seed(repo,'c-last');
   let checks=0, legacyCalls=0;
   const guarded=createLocalCatalog({...opts,cursorKey:key,assetReady(){legacyCalls++;return ready;},resolvePrincipal(id){
     if(id==='a'&&++checks===6)ready=false;
     return claims.get(id);
   }});
   const scope=schoolA;
   const first=guarded.search('a',{scope,limit:1});
   assert.deepEqual(getIds(first),['b-first']);
   assert.deepEqual(getIds(guarded.search('a',{scope,limit:1,cursor:first.nextCursor})),['c-last']);
   assert.equal(guarded.getQuestion('a',{scope,id:'a-hidden',showAnswers:true}),null);
   assert.equal(guarded.getQuestion('a',{scope,id:'a-hidden'}),null);
   assert.equal(legacyCalls,0);assert.equal(ready,false);
 }finally{db.close();}
});
test('prototype ceiling fails whole result without disclosing a cursor; direct ID has one independent lookup',()=>{
 const {db,repo,search}=testCatalog();
 try{
   seed(repo,'a-valid');
   // Deliberately use the exact local schema and a synthetic capacity fixture, not a production dump.
   db.exec('BEGIN IMMEDIATE');
   const heads=db.prepare('INSERT INTO q1_questions VALUES(?,1)');
   const revisions=db.prepare("INSERT INTO q1_revisions VALUES(?,1,'{}',?,1)");
   const publications=db.prepare("INSERT INTO q1_publications VALUES(?,1,1,'held')");
   for(let i=0;i<128;i++){const id='fixture-'+i;heads.run(id);revisions.run(id,'a'.repeat(64));publications.run(id);}
   db.exec('COMMIT');
   assert.throws(()=>search({limit:1}),err('catalog_capacity',503));
   assert.throws(()=>search({},'student'),err('role_denied',403));
   assert.deepEqual(getIds(search({id:'a-valid'})),['a-valid']);
 }finally{db.close();}
});

test('eligible mutations invalidate a cursor instead of duplicating or skipping pages',()=>{
 const {db,repo,search}=testCatalog();
 try{
   seed(repo,'a-first');seed(repo,'b-last');
   const args={limit:1,sort:'title-asc'};
   const first=search(args);
   seed(repo,'a-invisible',{action:'held'});
   assert.deepEqual(getIds(search({...args,cursor:first.nextCursor})),['b-last']);
   repo.suspend('owner',{requestId:'withdraw-first',id:'a-first',revision:1,expectedEpoch:1,state:'withdrawn'});
   assert.throws(()=>search({...args,cursor:first.nextCursor}),err('catalog_changed',409));
   assert.deepEqual(getIds(search(args)),['b-last']);
 }finally{db.close();}
});

test('byte budget is enforced before Q1 projection and revision drift cannot load an unchecked revision',()=>{
 const {db,repo,opts,claims,search}=testCatalog();
 try{
   const first=seed(repo,'a-budgeted'), huge=show(first.id,2);
   huge.content.stem=Array.from({length:60},()=>({kind:'text',value:'x'.repeat(4096)}));
   huge.resolution=Array.from({length:60},()=>({kind:'text',value:'y'.repeat(4096)}));
   huge.content.response.options[0].body=Array.from({length:10},()=>({kind:'text',value:'z'.repeat(4096)}));
   save(repo,huge,'save-huge');review(repo,huge,'review-huge');
   let checks=0;
   const racing=createLocalCatalog({...opts,cursorKey:key,resolvePrincipal(id){
     if(id==='a'&&++checks===2)live(repo,huge,1,'publish-huge');
     return claims.get(id);
   }});
   assert.deepEqual(getIds(search()),[first.id]);
   assert.throws(()=>racing.search('a',{scope:schoolA}),err('catalog_changed',409));
   assert.throws(()=>search({id:first.id}),err('catalog_capacity',503));
 }finally{db.close();}
});

test('stimulus media has the same fail-closed boundary; verified text stimulus remains eligible',()=>{
 const img=sha(Buffer.from('stimulus-media'));
 const {db,repo,search}=testCatalog({assetReady:()=>true});
 try{
   for(const withMedia of [false,true]){
     const id=withMedia?'stim-media':'stim-text', s={schema:'salta.estimulo.v1',id,revision:1,
       body:line('Estímulo sintético'),sources:[source],assets:[]};
     if(withMedia){
       s.assets=[{id:'asset',sha256:img,print:'grayscale',adapted:false,rights:license}];
       s.body.push({kind:'image',assetId:'asset',sha256:img,alt:'Imagem de estímulo'});
     }
     repo.saveStimulus('owner',{requestId:id,expectedHead:0,stimulus:s});
     seed(repo,'question-'+id,{configure(q){q.content.stimulus={id,revision:1};}});
   }
   assert.deepEqual(getIds(search()),['question-stim-text']);
 }finally{db.close();}
});
