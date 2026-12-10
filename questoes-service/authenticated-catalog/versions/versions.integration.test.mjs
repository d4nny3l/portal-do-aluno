import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startApp} from '../app/tests/shell-loopback.mjs';
import {scopeA,scopeB} from '../tests/synthetic.mjs';
import {cases} from '../formats/staging/synthetic.mjs';

const draft=()=>({id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Avaliação de autoria privada',slots:[]});
const authored=(id,version,item,questionId=randomUUID(),revision=0)=>({draftId:id,expectedDraftVersion:version,id:questionId,expectedRevision:revision,requestId:randomUUID(),item});
const mc={title:'Equação do professor',stem:'Observe a relação e indique uma alternativa.',math:'20% e x<y>0',
 response:{kind:'multiple_choice',options:['Alternativa um','Alternativa dois','Alternativa três'],correct:1}};
const essay={title:'Resolução explicada',stem:'Explique a propriedade aplicada.',math:'',
 response:{kind:'discursive',expected:'RESPOSTA RESERVADA DE TESTE',criteria:['RUBRICA RESERVADA DE TESTE'],space:{kind:'lines',amount:5}}};
async function session(s,cookie){
 const cap=await s.dispatch('capability',{headers:{Cookie:cookie}}),v=await cap.json();
 return {status:cap.status,flags:v,go:async (path,body,params=scopeB)=>{
   const r=await s.dispatch(path+'?'+new URLSearchParams(params),{method:body?'POST':'GET',
    headers:{Origin:s.origin,Cookie:cookie,'X-Salta-Continuity':v.continuity,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   assert.match(r.headers.get('Cache-Control'),/no-store/u);
   return [r.status,await r.json()];
 }};
}

const modes={A:'original',B:'questions',C:'both'};
const setup=(fixedSlots=[],optionLocks=[])=>({seed:'mesma prova',modes,fixedSlots,optionLocks});
test('actual draft exact versions with private authored pins and no correctness or mutation',async t=>{
 const s=await startApp({enabled:true,composerV2:true,draftRecovery:true,privateAuthoring:true,versionPreview:true,populatedVersions:true});t.after(()=>s.close());
 const token=async name=>'__Host-salta_session='+await s.token(name),teacher=await token('teacher-b');
 const {go,flags}=await session(s,teacher);assert.equal(flags.versionPreview,true);
 const empty=draft(),v1=draft(),d=draft();
 for(const x of [empty,v1,d]){
  const r=await s.nativeComposer(1,'create',teacher,scopeB,x,{archived:true});assert.equal(r.status,200,await r.clone().text());
 }
 const params=(id,version)=>({...scopeB,id,version}),preview=(id,version,input=setup())=>go('versions/preview',input,params(id,version));
 const get=(id,version)=>go('versions/context',null,params(id,version));
 assert.deepEqual(await preview(empty.id,1),[409,{error:'version_empty_draft'}]);
 const slot=(id,pointsMills)=>({slotId:randomUUID(),questionId:id,revision:1,pointsMills});
 const unattested={...v1,requestId:randomUUID(),expectedVersion:1,slots:[slot('q-009',1000)]};
 assert.equal((await s.nativeComposer(1,'save',teacher,scopeB,unattested,{archived:true})).status,200);
 assert.deepEqual(await preview(v1.id,2),[409,{error:'version_unattested'}]);
 const ordered=[0,2,3,4,5,7,8,9,10,1,6].map((i,j)=>slot(cases[i].id,1000+j*125));
 const legacy={...d,requestId:randomUUID(),expectedVersion:1,slots:ordered,upgrade:true};
 const r=await s.nativeComposer(2,'save',teacher,scopeB,legacy,{archived:true});assert.equal(r.status,200,await r.clone().text());
 const oldReceipt=await r.json();
 const plain=await get(d.id,2);assert.equal(plain[0],200,JSON.stringify(plain));assert.equal(plain[1].items.length,11);
 const author=authored(d.id,2,{...mc,response:{...mc.response,correct:1}});
 const ans=authored(d.id,2,essay);
 for(const x of [author,ans]){const made=await go('authoring/create',x);assert.equal(made[0],200,JSON.stringify(made));}
 const [left,disc]=[ordered.slice(0,9),ordered.slice(9)].map(a=>a.map(x=>({...x,sourceKind:'official'})));
 const inside=(x,pointsMills)=>({...slot(x.id,pointsMills),sourceKind:'authored'});
 const mcPin=inside(author,2375),essayPin=inside(ans,3125);
 const items=[...left,mcPin,...disc,essayPin];
 const saved=await go('authoring/save',{...d,requestId:randomUUID(),expectedVersion:2,slots:items,promote:true,upgrade:false});
 assert.equal(saved[0],200,JSON.stringify(saved));
 const revision=await go('authoring/revise',authored(d.id,3,{...mc,title:'Título não anexado'},author.id,1));assert.equal(revision[0],200,JSON.stringify(revision));
 const dbBefore={drafts:(await s.db.prepare('SELECT * FROM qcp_commits ORDER BY id,version').all()).results,
 authors:(await s.db.prepare('SELECT * FROM qpa_revisions ORDER BY item_id,revision').all()).results};
 const context=await get(d.id,3);assert.equal(context[0],200,JSON.stringify(context));
 assert.equal(context[1].items.find(x=>x.id===author.id).title,mc.title);
 const o=context[1].items[0],input=setup([{slotId:o.slotId,position:1}],
 [{slotId:o.slotId,childId:null,optionId:o.options[0].id,position:1}]);
 const view=await preview(d.id,3,input);assert.equal(view[0],200,JSON.stringify(view));
 assert.deepEqual(await preview(d.id,3,input),view);
 assert.deepEqual(view[1].versions.map(v=>v.letter),['A','B','C']);
 assert.deepEqual(view[1].versions[0].items.map(x=>x.slotId),items.map(x=>x.slotId));
 const pins=rows=>rows.map(r=>[r.slotId,r.id??r.questionId,r.revision,r.pointsMilli??r.pointsMills]).sort();
 for(const v of view[1].versions){
  assert.deepEqual(pins(v.items),pins(items));
  assert.equal(v.items[0].slotId,o.slotId);assert.equal(v.items[0].options[0].id,o.options[0].id);
  assert(v.items.slice(-3).every(i=>['discursive','text_production'].includes(i.kind)));
 }
 assert.doesNotMatch(JSON.stringify([context,view]),/T[ií]tulo não anexado|RESPOSTA RESERVADA|RUBRICA RESERVADA|RESOLUÇÃO PRIVADA|CRITÉRIO PRIVADO|98125|0\.19|TEXTO PRIVADO|LACUNA PRIVADA|"answer"|"accepted"|"correct"|"pairs"|"witness"|"digest"/u);
 assert.notDeepEqual((await preview(d.id,3,{...input,seed:'outra variante'}))[1].versions[2].items,view[1].versions[2].items);
 assert.deepEqual(await preview(d.id,3,{...input,includeKeys:true}),[400,{error:'version_input_invalid'}]);
 assert.deepEqual(await preview(d.id,2,input),[409,{error:'version_draft_changed'}]);
 assert.deepEqual((await s.db.prepare('SELECT * FROM qcp_commits ORDER BY id,version').all()).results,dbBefore.drafts);
 assert.deepEqual((await s.db.prepare('SELECT * FROM qpa_revisions ORDER BY item_id,revision').all()).results,dbBefore.authors);
 assert.deepEqual(await go('draft-v2/save',legacy),[200,oldReceipt]);
 s.authoringEnable(false);assert.deepEqual(await preview(d.id,3,input),[409,{error:'version_lane_unavailable'}]);s.authoringEnable(true);
 const other=await token('teacher-a');
 assert.equal((await (await session(s,other)).go('versions/context',null,{...scopeA,id:d.id,version:3}))[0],404);
 assert.equal((await session(s,await token('mapped-owner'))).status,403);
 await s.db.prepare("UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id=?")
 .bind(...Object.values(scopeB),ordered[0].questionId).run();
 assert.deepEqual(await preview(d.id,3,input),[409,{error:'version_reference_unavailable'}]);
 assert.equal((await s.legacyAuth('logout',teacher)).status,200);
 assert.equal((await get(d.id,3))[0],401);
});
