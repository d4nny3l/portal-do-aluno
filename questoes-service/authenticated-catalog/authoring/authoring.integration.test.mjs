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
test('private authorship and mixed append-only drafts adopt previous exact receipts in the same populated real D1',async t=>{
 const s=await startApp({enabled:true,composerV2:true,draftRecovery:true,automaticAssembly:true,privateAuthoring:true,populatedAuthoring:true});t.after(()=>s.close());
 const cookie=async who=>'__Host-salta_session='+await s.token(who);
 const teacher=await cookie('teacher-b'),other=await cookie('teacher-a'),owner=await cookie('mapped-owner');
 const a=await session(s,teacher),go=a.go;
 assert.equal(a.flags.privateAuthoring,false);
 const d=draft(),older=draft(),numeric={slotId:randomUUID(),questionId:cases[5].id,revision:1,pointsMills:2000};
 for(const x of [d,older])assert.equal((await s.nativeComposer(1,'create',teacher,scopeB,x,{archived:true})).status,200);
 const originalSlot={slotId:randomUUID(),questionId:'q-009',revision:1,pointsMills:1250};
 const oldV1={...d,requestId:randomUUID(),expectedVersion:1,slots:[originalSlot]};
 const oldV2={...older,requestId:randomUUID(),expectedVersion:1,slots:[numeric],upgrade:true};
 const prior1=await s.nativeComposer(1,'save',teacher,scopeB,oldV1,{archived:true}),prior2=await s.nativeComposer(2,'save',teacher,scopeB,oldV2,{archived:true});
 assert.equal(prior1.status,200,await prior1.clone().text());assert.equal(prior2.status,200,await prior2.clone().text());
 const recv1=await prior1.json(),recv2=await prior2.json();
 const raw='SELECT id,version,request_id,fingerprint,title,slots,lane,saved_at FROM qcp_commits WHERE version<=2 ORDER BY id,version',records=(await s.db.prepare(raw).all()).results;
 const list=id=>go('authoring/list',null,{...scopeB,draftId:id});
 const read=(id=d.id)=>go('authoring/draft',null,{...scopeB,draftId:id});
 const mixed=async (path,body)=>go('authoring/'+path,body);
 const readQ=(x,revision=1,id=d.id)=>go('authoring/item',null,{...scopeB,draftId:id,id:x.id,revision});
 assert.deepEqual(await list(d.id),[503,{error:'authoring_disabled'}]);await s.applyAuthoring();
 assert.equal((await session(s,teacher)).flags.privateAuthoring,true);
 assert.deepEqual((await s.db.prepare(raw).all()).results,records);
 assert.deepEqual(await go('draft/save',oldV1),[200,recv1]);assert.deepEqual(await go('draft-v2/save',oldV2),[200,recv2]);

 const q1=authored(d.id,2,mc),q2=authored(d.id,2,essay);
 assert.deepEqual(await mixed('create',authored(randomUUID(),2,mc)),[404,{error:'draft_not_found'}]);
 assert.deepEqual(await mixed('create',authored(d.id,1,mc)),[409,{error:'author_draft_changed'}]);
 assert.deepEqual(await mixed('create',authored(d.id,2,{...mc,response:{...mc.response,correct:null}})),[400,{error:'authored_key_required'}]);
 assert.deepEqual(await mixed('create',authored(d.id,2,{...essay,response:{...essay.response,expected:'',criteria:[]}})),[400,{error:'authored_rubric_required'}]);
 const r1=await mixed('create',q1),r2=await mixed('create',q2);
 assert.equal(r1[0],200,JSON.stringify(r1));assert.equal(r2[0],200,JSON.stringify(r2));
 assert.deepEqual(await mixed('create',q1),r1);
 assert.deepEqual(await mixed('create',{...q1,item:{...mc,title:'Outro texto'}}),[409,{error:'author_request_conflict'}]);
 assert.equal((await list(d.id))[1].items.length,2);
 const projection1=await readQ(q1),projection2=await readQ(q2);
 assert.deepEqual(projection1[1].item.response,{kind:'multiple_choice',options:mc.response.options});
 assert.match(projection1[1].item.math,/20% e x < y > 0/u);
 assert.deepEqual(projection2[1].item.response,{kind:'discursive',space:{kind:'lines',amount:5}});
 assert.doesNotMatch(JSON.stringify(projection2),/RESPOSTA RESERVADA|RUBRICA RESERVADA/u);
 assert.deepEqual(await readQ(q1,1,older.id),[404,{error:'authored_not_found'}]);
 assert.equal((await go('catalog/item',null,{...scopeB,id:q1.id,revision:1}))[0],404);
 assert.equal((await go('references',null,{...scopeB}))[0],503);
 const a1={slotId:randomUUID(),sourceKind:'authored',questionId:q1.id,revision:1,pointsMills:2000},
  a2={slotId:randomUUID(),sourceKind:'authored',questionId:q2.id,revision:1,pointsMills:3000};
 const insert={id:d.id,requestId:randomUUID(),expectedVersion:2,title:d.title,slots:[{...originalSlot,sourceKind:'official'},a1,a2],promote:true,upgrade:false};
 const cross={...insert,id:older.id,requestId:randomUUID(),slots:[a1],promote:true};
 assert.deepEqual(await mixed('save',cross),[409,{error:'inactive_reference'}]);
 assert.deepEqual(await mixed('autosave',insert),[400,{error:'mixed_explicit_confirmation'}]);
 const promote=await mixed('save',insert);
 assert.equal(promote[0],200,JSON.stringify(promote));assert.equal(promote[1].slotSchema,2);assert.equal(promote[1].lane,1);
 assert.equal((await read())[1].draft.slots[1].label,mc.title);
 assert.deepEqual(await go('draft',null,{...scopeB,id:d.id}),[409,{error:'draft_requires_authored'}]);
 assert.deepEqual(await go('draft-v2',null,{...scopeB,id:d.id}),[409,{error:'draft_requires_authored'}]);
 assert.deepEqual(await go('draft/save',{...oldV1,expectedVersion:3,requestId:randomUUID()}),[409,{error:'draft_requires_authored'}]);
 assert.deepEqual(await go('draft/save',oldV1),[200,recv1]);assert.deepEqual(await mixed('save',insert),promote);
 assert.deepEqual(await go('assembly/preview',{draftId:d.id,version:3,discipline:'matematica',pointsMills:1000,quotas:[{count:1,topic:null,difficulty:null,skill:null}]}),[409,{error:'assembly_mixed_draft_unsupported'}]);
 assert.deepEqual((await s.db.prepare(raw).all()).results,records);

 const next=authored(d.id,3,{...mc,title:'Equação revisada',response:{...mc.response,correct:2}},q1.id,1);
 assert.equal((await mixed('revise',next))[1].receipt.revision,2);
 assert.deepEqual(await readQ(q1),projection1);
 assert.equal((await read())[1].draft.slots[1].revision,1);
 const replacement={...insert,requestId:randomUUID(),expectedVersion:3,promote:false,slots:[insert.slots[0],{...a1,revision:2},a2]};
 assert.deepEqual(await mixed('autosave',replacement),[400,{error:'authored_attachment_requires_confirmation'}]);
 assert.equal((await mixed('save',replacement))[1].receipt.version,4);
 const score={...replacement,requestId:randomUUID(),expectedVersion:4,slots:replacement.slots.map(x=>({...x,pointsMills:2375}))};
 assert.equal((await mixed('autosave',score))[1].receipt.version,5);
 const combined={...score,requestId:randomUUID(),expectedVersion:5,upgrade:true,slots:[...score.slots,{...numeric,sourceKind:'official'}]};
 assert.equal((await mixed('save',combined))[1].lane,2);
 const strip={...score,requestId:randomUUID(),expectedVersion:6,slots:[score.slots[0]]};
 assert.equal((await mixed('save',strip))[1].slotSchema,2);
 assert.deepEqual(await go('draft-v2',null,{...scopeB,id:d.id}),[409,{error:'draft_requires_authored'}]);
 const another=await session(s,other);assert.equal((await another.go('authoring/list',null,{...scopeA,draftId:d.id}))[0],404);
 await s.db.prepare("INSERT INTO qac_grants SELECT 'fixture-teacher-a',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-b' AND institution_id=? AND class_id=? AND period_id=?").bind(...Object.values(scopeB)).run();
 const allowed=await session(s,other);assert.equal((await allowed.go('authoring/item',null,{...scopeB,draftId:d.id,id:q1.id,revision:1}))[0],404);
 assert.equal((await session(s,owner)).status,403);
 s.authoringEnable(false);assert.equal((await session(s,teacher)).flags.privateAuthoring,false);
 assert.equal((await read())[0],503);assert.deepEqual(await go('draft-v2',null,{...scopeB,id:d.id}),[409,{error:'draft_requires_authored'}]);
 assert.deepEqual(await go('draft-v2/save',oldV2),[200,recv2]);
 s.authoringEnable(true);assert.equal((await s.legacyAuth('logout',teacher)).status,200);assert.equal((await read())[0],401);
});
