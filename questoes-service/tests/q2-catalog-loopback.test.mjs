import test from 'node:test';
import assert from 'node:assert/strict';
import {fixturePath,startFixture} from './fixtures/q2-catalog-loopback.mjs';

async function session(f){
 const r=await fetch(f.origin+fixturePath);
 assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(r.headers.get('set-cookie'),/SameSite=Strict; HttpOnly/);
 assert.match(await r.text(),/<div id="q2-root" hidden>/);
 const cookie=r.headers.get('set-cookie').split(';')[0];
 const post=(endpoint,body,headers={})=>fetch(f.origin+'/__q2/'+endpoint,{method:'POST',
   headers:{'Content-Type':'application/json',Origin:f.origin,Cookie:cookie,...headers},
   body:JSON.stringify(body)});
 return {post,cookie};
}
const ids=p=>p.items.map(x=>x.id);
test('real loopback request path uses SQLite filters, paging, exact ID and redacted detail',async()=>{
 const f=await startFixture();
 try{
   const {post}=await session(f), ready=await post('session',{});
   assert.equal(ready.status,200);assert.match((await ready.json()).tag,/^[a-f0-9]{24}$/);
   const base=await post('search',{text:'EQUACAO',filters:{topic:'equacoes',difficulty:'media'},sort:'id-desc'});
   assert.equal(base.status,200);const p=await base.json();assert.deepEqual(ids(p),['mat-09','mat-06','mat-01']);assert.equal(p.nextCursor,null);
   const first=await (await post('search',{sort:'id-asc'})).json();
   assert.deepEqual(ids(first),['mat-01','mat-02','mat-03']);assert.ok(first.nextCursor);
   const second=await (await post('search',{sort:'id-asc',cursor:first.nextCursor})).json();assert.deepEqual(ids(second),['mat-04','mat-05','mat-06']);
   assert.deepEqual(ids(await (await post('search',{id:'mat-01'})).json()),['mat-01']);
   for(const missing of ['MAT-01','mat-10','mat-11'])assert.deepEqual(ids(await (await post('search',{id:missing})).json()),[]);
   const details=await post('detail',{id:'mat-01'});assert.equal(details.status,200);
   const data=await details.json();assert.deepEqual(Object.keys(data).sort(),['id','revision','stem','title']);
   assert.match(data.stem[0],/2x/);
   assert.equal(JSON.stringify(data).includes('reservada'),false);
   assert.equal((await post('detail',{id:'mat-01',showAnswers:true})).status,400);
 }finally{await f.close();}
});
test('fixture serves only exact guarded loopback paths and clears authority in the controlled expiry case',async()=>{
 const f=await startFixture();
 try{
   const {post}=await session(f);
   assert.equal((await post('search',{}, {Cookie:''})).status,401);
   assert.equal((await post('search',{}, {Origin:'https://example.invalid'})).status,403);
   assert.equal((await post('search',{scope:{},role:'owner'})).status,400);
   assert.equal((await fetch(f.origin+'/__q2/search')).status,404);
   assert.equal((await fetch(f.origin+'/plataforma/professor.html')).status,404);
   assert.equal((await fetch(f.origin+'/__q2/catalogo?remote=1')).status,404);
   for(const file of ['catalog-ui.mjs','catalog-ui.css','salta-theme.css','foundation.css','icons.svg','SALTA-logo-oficial.svg','InterVariable.woff2']){
     const r=await fetch(f.origin+'/__q2/'+file);
     assert.equal(r.status,200,file);assert.ok((await r.arrayBuffer()).byteLength>0);
   }
   f.failNextSearch();assert.equal((await post('search',{})).status,503);
   assert.equal((await post('search',{})).status,200);
   f.expire();assert.equal((await post('detail',{id:'mat-01'})).status,401);
 }finally{await f.close();}
});
test('withdrawal invalidates an actual cursor and removes the corresponding detail',async()=>{
 const f=await startFixture();
 try{
   const {post}=await session(f),first=await (await post('search',{sort:'id-asc'})).json();
   f.hold('mat-01');
   const stale=await post('search',{sort:'id-asc',cursor:first.nextCursor});
   assert.equal(stale.status,409);assert.equal((await stale.json()).error,'catalog_changed');
   assert.equal((await post('detail',{id:'mat-01'})).status,404);
 }finally{await f.close();}
});

test('working-draft loopback ties exact retry receipts and draft visibility to a private fixture teacher',async()=>{
 const f=await startFixture();
 try{
   const a=await session(f),b=await session(f);
   const base=await a.post('draft-create',{requestId:'start-one'});assert.equal(base.status,200);
   const {receipt:r,draft:d}=await base.json();assert.equal(r.action,'create');assert.equal(r.revision,1);assert.equal(d.id,r.id);
   assert.equal((await b.post('draft-read',{id:r.id})).status,404);
   assert.equal((await b.post('draft-apply',{id:r.id,expectedRevision:1,requestId:'write-other',command:{type:'title',title:'Outro professor'}})).status,404);
   assert.equal((await a.post('draft-create',{requestId:'spoof',owner:'other'})).status,400);
   const add={id:r.id,expectedRevision:1,requestId:'add-once',command:{type:'add',refs:[{id:'mat-01',revision:1}]}};
   f.loseNextDraftReceipt();
   assert.equal((await a.post('draft-apply',add)).status,503);
   const readAfter=await (await a.post('draft-read',{id:r.id})).json();assert.equal(readAfter.revision,2);
   const recovered=await (await a.post('draft-apply',add)).json();
   assert.equal(recovered.receipt.requestId,add.requestId);assert.equal(recovered.receipt.replayed,true);
   assert.equal(recovered.draft.revision,2);assert.deepEqual(recovered.draft.slots.map(s=>s.id),['mat-01']);
   assert.equal((await a.post('draft-apply',{...add,requestId:'stale-new-id'})).status,409);
   f.hold('mat-02');
   assert.equal((await a.post('draft-apply',{...add,expectedRevision:2,requestId:'held-cannot-add',
     command:{type:'add',refs:[{id:'mat-02',revision:1}]}})).status,409);
   f.expire();assert.equal((await a.post('draft-read',{id:r.id})).status,401);
 }finally{await f.close();}
});

const choiceForm={title:'Autoral de teste',stem:'Compare os termos.',math:'x<y>0',kind:'multiple_choice',
 options:[{id:'opt-1',label:'Primeira'},{id:'opt-2',label:'Segunda'}],correct:'opt-2'};
const questionRequest=(draft,form=choiceForm,requestId='author-start')=>({
 draftId:draft.id,expectedDraftRevision:draft.revision,requestId,form
});
test('author fixture uses exact committed receipts, isolates scoped draft and pins author revisions on attachment',async()=>{
 const f=await startFixture();
 try{
   const a=await session(f),outsider=await session(f);
   const {draft}=await (await a.post('draft-create',{requestId:'draft-with-author'})).json();
   const payload=questionRequest(draft);
   f.loseNextAuthorReceipt();assert.equal((await a.post('author-create',payload)).status,503);
   const retry=await a.post('author-create',payload);assert.equal(retry.status,200);
   const {receipt:one}=await retry.json();assert.equal(one.replayed,true);assert.equal(one.revision,1);assert.equal(one.action,'author.create');
   const read=await (await a.post('author-read',{draftId:draft.id,id:one.id,revision:1})).json();
   assert.equal(read.form.math,'x < y > 0');assert.equal(read.form.correct,'opt-2');
   const summary=await (await a.post('author-read',{draftId:draft.id,id:one.id,revision:1,summary:true})).json();
   assert.equal(Object.hasOwn(summary,'form'),false);
   assert.equal((await outsider.post('author-list',{draftId:draft.id})).status,404);
   assert.equal((await outsider.post('author-read',{draftId:draft.id,id:one.id,revision:1})).status,404);
   const attach={id:draft.id,expectedRevision:1,requestId:'pin-r1',command:{type:'add',position:1,refs:[{sourceKind:'authored',id:one.id,revision:1}]}};
   const response=await a.post('draft-apply',attach);assert.equal(response.status,200);
   const mixed=await response.json();assert.equal(mixed.receipt.action,'add');
   assert.deepEqual(mixed.draft.slots.map(x=>[x.sourceKind,x.id,x.revision]),[['authored',one.id,1]]);
   const listed=await (await a.post('draft-list',{})).json();
   assert.deepEqual(listed.items,[{id:draft.id,revision:2}]);
   const changed=await a.post('author-revise',{...questionRequest(mixed.draft,{...choiceForm,correct:'opt-1'},'change-author'),id:one.id,expectedRevision:1});
   assert.equal(changed.status,200);assert.equal((await changed.json()).receipt.revision,2);
   const stayed=await (await a.post('draft-read',{id:draft.id})).json();
   assert.equal(stayed.revision,2);assert.equal(stayed.slots[0].revision,1);
   const old=await (await a.post('author-read',{draftId:draft.id,id:one.id,revision:1})).json();
   assert.equal(old.form.correct,'opt-2');
   assert.equal((await a.post('author-revise',{...questionRequest(mixed.draft,choiceForm,'stale-edit'),id:one.id,expectedRevision:1})).status,409);
   assert.equal((await a.post('search',{id:one.id})).status,200);
   assert.deepEqual((await (await a.post('search',{id:one.id})).json()).items,[]);
   const otherDraft=(await (await a.post('draft-create',{requestId:'different-draft'})).json()).draft;
   assert.equal((await a.post('draft-apply',{...attach,id:otherDraft.id,requestId:'wrong-draft'})).status,404);
 }finally{await f.close();}
});
test('typed visible author form accepts percent and rubric/space, refuses missing keys or raw HTML and commands',async()=>{
 const f=await startFixture();
 try{
   const {post}=await session(f),d=(await (await post('draft-create',{requestId:'validation-draft'})).json()).draft;
   async function invalid(form,error){
     const r=await post('author-create',questionRequest(d,form,error));
     assert.equal(r.status,400);assert.equal((await r.json()).error,error);
   }
   await invalid({...choiceForm,correct:''},'author_correct_required');
   await invalid({...choiceForm,math:'\\includegraphics{x}'},'author_math_invalid');
   await invalid({...choiceForm,math:'<script>'},'author_math_invalid');
   await invalid({...choiceForm,stem:'<b>texto</b>'},'author_markup_forbidden');
   const disc={title:'Percentual',stem:'Justifique.',math:'20%',kind:'discursive',expected:'',criteria:[],space:'open',amount:null};
   await invalid(disc,'author_rubric_required');
   const r=await post('author-create',questionRequest(d,{...disc,criteria:['Justificativa coerente.']},'disc-ok'));
   assert.equal(r.status,200);
   const {receipt}=await r.json();
   const read=await (await post('author-read',{draftId:d.id,id:receipt.id,revision:1})).json();
   assert.deepEqual(read.form,{...disc,criteria:['Justificativa coerente.']});
 }finally{await f.close();}
});

test('author form normalizes at the editor bound and will not silently drop canonical emphasis',async()=>{
 const f=await startFixture();
 try{
   const {post,cookie}=await session(f),d=(await (await post('draft-create',{requestId:'roundtrip-draft'})).json()).draft;
   const math='1234'+'+x'.repeat(39), canonical='1234'+' + x'.repeat(39);
   assert.equal(canonical.length,160);
   const r=await post('author-create',questionRequest(d,{...choiceForm,math},'edge-expression'));
   assert.equal(r.status,200);
   const {receipt}=await r.json();
   const loaded=await (await post('author-read',{draftId:d.id,id:receipt.id,revision:1})).json();
   assert.equal(loaded.form.math,canonical);
   const tooLong=await post('author-create',questionRequest(d,{...choiceForm,math:'12345'+'+x'.repeat(39)},'not-recorded'));
   assert.equal(tooLong.status,400);assert.equal((await tooLong.json()).error,'author_math_too_long');
   const now=await (await post('author-list',{draftId:d.id})).json();
   assert.deepEqual(now.items.map(x=>x.id),[receipt.id]);
   for(const part of ['stem','option','expected']){
     const x=f.seedEmphasizedAuthor({cookie,draftId:d.id,draftRevision:d.revision,part});
     const result=await post('author-read',{draftId:d.id,id:x.id,revision:1});
     assert.equal(result.status,409);assert.equal((await result.json()).error,'author_form_unsupported');
     const summary=await (await post('author-read',{draftId:d.id,id:x.id,revision:1,summary:true})).json();
     assert.equal(summary.title,'Autoral formatada '+part);
   }
 }finally{await f.close();}
});

test('mixed logical preview uses the committed scope and refuses keys, writes, stale or withdrawn refs',async()=>{
 const f=await startFixture();
 try{
   const a=await session(f),b=await session(f);
   const initial=(await (await a.post('draft-create',{requestId:'version-draft'})).json()).draft;
   const {receipt:q}=await (await a.post('author-create',questionRequest(initial,choiceForm,'version-author'))).json();
   const attach=await a.post('draft-apply',{id:initial.id,expectedRevision:1,requestId:'version-pin',
     command:{type:'add',refs:[{sourceKind:'official',id:'mat-01',revision:1},{sourceKind:'authored',id:q.id,revision:1}]}});
   assert.equal(attach.status,200);const d=(await attach.json()).draft;
   const args={id:d.id,expectedRevision:d.revision,seed:'fixture-mixed-versions',modes:{A:'original',B:'questions',C:'alternatives'}};
   const reply=await a.post('version-preview',args);assert.equal(reply.status,200);
   const plan=await reply.json();
   assert.deepEqual(plan.versions.map(x=>x.letter),['A','B','C']);assert.equal(plan.draftRevision,2);
   assert.equal(plan.q4.status,'incompatible_logical_layout');assert.equal(plan.q4.sharedPhysicalManifestProved,false);
   assert.equal(Object.hasOwn(plan,'correction'),false);assert.equal(Object.hasOwn(plan,'selectedVersion'),false);
   assert.equal(JSON.stringify(plan).includes('fixture-resposta-reservada'),false);
   assert.deepEqual(plan.versions[0].items.map(x=>x.id),['mat-01',q.id]);
   assert.deepEqual(plan.versions[1].items.map(x=>x.id),[q.id,'mat-01']);
   assert.deepEqual((await (await a.post('draft-read',{id:d.id})).json()),d);
   assert.equal((await a.post('version-preview',{...args,includeKeys:true})).status,400);
   assert.equal((await a.post('version-preview',{...args,scope:{}})).status,400);
   assert.equal((await b.post('version-preview',args)).status,404);
   assert.equal((await a.post('version-preview',{...args,expectedRevision:1})).status,409);
   f.hold('mat-01');assert.equal((await a.post('version-preview',args)).status,409);
 }finally{await f.close();}
});
