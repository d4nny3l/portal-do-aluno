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
