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

test('exact scoped history and atomic V1/V2 distinct copies preserve a populated predecessor', async t=>{
 const s=await startApp({enabled:true,composerV2:true,draftRecovery:true,privateAuthoring:true,populatedHistory:true,draftHistory:true});
 t.after(()=>s.close());
 const who=async name=>'__Host-salta_session='+await s.token(name),teacher=await who('teacher-b');
 const a=await session(s,teacher),go=a.go;
 assert.equal(a.flags.draftHistory,true);
 const older=draft(),legacy=draft();
 const q={slotId:randomUUID(),questionId:cases[5].id,revision:1,pointsMills:2750};
 for(const x of [older,legacy]){
  const r=await s.nativeComposer(1,'create',teacher,scopeB,x,{archived:true});assert.equal(r.status,200,await r.clone().text());
 }
 const v2={...older,requestId:randomUUID(),expectedVersion:1,slots:[q],upgrade:true};
 const r2=await s.nativeComposer(2,'save',teacher,scopeB,v2,{archived:true});
 assert.equal(r2.status,200,await r2.clone().text());const prevReceipt=await r2.json();
 const legacyBody={...legacy,requestId:randomUUID(),expectedVersion:1,slots:[{slotId:randomUUID(),questionId:'q-009',revision:1,pointsMills:1500}]};
 const r1=await s.nativeComposer(1,'save',teacher,scopeB,legacyBody,{archived:true});
 assert.equal(r1.status,200,await r1.clone().text());
 const sql='SELECT * FROM qcp_commits WHERE id=? ORDER BY version', rows=async id=>(await s.db.prepare(sql).bind(id).all()).results;
 const prior1=await rows(legacy.id),prior2=await rows(older.id);
 const get=(id,version)=>go('history/version',null,{...scopeB,id,version});
 const versions=id=>go('history/list',null,{...scopeB,id});
 assert.deepEqual((await versions(older.id))[1].versions.map(v=>[v.version,v.lane]),[[2,2],[1,1]]);
 assert.equal((await get(older.id,1))[1].slots.length,0);
 assert.equal((await get(older.id,2))[1].version.canClone,true);
 assert.deepEqual((await get(older.id,2))[1].slots,[{ordinal:1,sourceKind:'official',pointsMills:2750,availability:'active',id:q.questionId,revision:1}]);
 const cloneOf=(x,sourceVersion,consentV2)=>({sourceId:x.id,sourceVersion,id:randomUUID(),requestId:randomUUID(),title:'Cópia histórica',consentV2});
 const unwitnessed=await get(legacy.id,2);
 assert.equal(unwitnessed[0],200,JSON.stringify(unwitnessed));
 assert.equal(unwitnessed[1].slots[0].availability,'active');
 assert.equal(unwitnessed[1].version.canClone,false);assert.equal(unwitnessed[1].version.reason,'unattested');
 const noWitness=cloneOf(legacy,2,false);
 assert.deepEqual(await go('history/clone',noWitness),[409,{error:'history_clone_unavailable'}]);
 assert.deepEqual(await rows(noWitness.id),[]);
 const clone1=cloneOf(legacy,1,false),clone2=cloneOf(older,2,true);
 const ok1=await go('history/clone',clone1);assert.equal(ok1[0],200,JSON.stringify(ok1));assert.equal(ok1[1].receipt.version,1);
 assert.deepEqual(await go('history/clone',clone1),ok1);
 const ok2=await go('history/clone',clone2);assert.equal(ok2[0],200,JSON.stringify(ok2));assert.equal(ok2[1].receipt.version,2);
 assert.deepEqual(await go('history/clone',clone2),ok2);
 assert.deepEqual(await go('history/clone',{...clone2,title:'Outro título'}),[409,{error:'history_clone_conflict'}]);
 const copy=await rows(clone2.id);assert.deepEqual(copy.map(x=>[x.version,x.lane,JSON.parse(x.slots)]),[[1,1,[]],[2,2,[q]]]);
 assert.equal((await versions(clone2.id))[1].versions[1].kind,'technical');
 assert.deepEqual(await go('history/clone',cloneOf({id:clone2.id},1,false)),[409,{error:'history_technical_version'}]);
 assert.deepEqual(await rows(legacy.id),prior1);assert.deepEqual(await rows(older.id),prior2);
 assert.deepEqual(await go('draft-v2/save',v2),[200,prevReceipt]);
 assert.deepEqual(await go('draft',null,{...scopeB,id:clone2.id}),[409,{error:'draft_requires_v2'}]);

 // Native structural failure on row two must never leave row one, without altering any product trigger.
 const blocked=cloneOf(older,2,true);
 await s.db.prepare(`CREATE TRIGGER qa_reject_second BEFORE INSERT ON qcp_commits
 WHEN NEW.id='${blocked.id}' AND NEW.version=2 BEGIN SELECT RAISE(ABORT,'fixture second row failure'); END;`).run();
 assert.equal((await go('history/clone',blocked))[0],503);
 assert.deepEqual(await rows(blocked.id),[]);
 await s.db.prepare('DROP TRIGGER qa_reject_second').run();

 const q1=authored(legacy.id,2,essay);
 const ar=await go('authoring/create',q1);assert.equal(ar[0],200,JSON.stringify(ar));
 const authoredSlot={slotId:randomUUID(),sourceKind:'authored',questionId:q1.id,revision:1,pointsMills:2000};
 const mixed=await go('authoring/save',{...legacyBody,requestId:randomUUID(),expectedVersion:2,slots:[authoredSlot],promote:true,upgrade:false});
 assert.equal(mixed[0],200,JSON.stringify(mixed));
 assert.equal((await get(legacy.id,3))[1].slots[0].sourceKind,'authored');
 assert.doesNotMatch(JSON.stringify(await get(legacy.id,3)),/RESPOSTA RESERVADA|RUBRICA RESERVADA/u);
 const refused=cloneOf(legacy,3,false);
 assert.deepEqual(await go('history/clone',refused),[409,{error:'history_mixed_clone_unavailable'}]);assert.deepEqual(await rows(refused.id),[]);
 s.authoringEnable(false);assert.equal((await get(legacy.id,3))[1].slots,undefined);s.authoringEnable(true);

 const visitor=await who('teacher-a');
 await s.db.prepare("INSERT INTO qac_grants SELECT 'fixture-teacher-a',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-b' AND institution_id=? AND class_id=? AND period_id=?").bind(...Object.values(scopeB)).run();
 assert.equal((await (await session(s,visitor)).go('history/version',null,{...scopeB,id:older.id,version:2}))[0],404);
 assert.equal((await session(s,await who('mapped-owner'))).status,403);

 await s.db.prepare("UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id=?")
 .bind(...Object.values(scopeB),q.questionId).run();
 const stale=await get(older.id,2);assert.equal(stale[0],200,JSON.stringify(stale));
 assert.deepEqual(stale[1].slots,[{ordinal:1,sourceKind:'official',pointsMills:2750,availability:'unavailable'}]);
 const no=cloneOf(older,2,true);assert.deepEqual(await go('history/clone',no),[409,{error:'history_clone_unavailable'}]);assert.deepEqual(await rows(no.id),[]);
 assert.deepEqual(await rows(older.id),prior2);
 assert.equal((await s.legacyAuth('logout',teacher)).status,200);assert.equal((await versions(older.id))[0],401);
});
