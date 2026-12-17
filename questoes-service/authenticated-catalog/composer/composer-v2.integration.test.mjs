import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startApp} from '../app/tests/shell-loopback.mjs';
import {scopeA,scopeB} from '../tests/synthetic.mjs';
import {cases,extras} from '../formats/staging/synthetic.mjs';
import {hasLanes} from './eligibility-v2.mjs';
import {latest} from './journal.mjs';
import {direct} from '../formats/media/staging/fixture.mjs';

test('same populated native D1 adopts dual composer lanes without replacing old rows, authority or journal',async t=>{
 const s=await startApp({enabled:true,composerV2:true,populatedUpgrade:true});t.after(()=>s.close());
 const cookie=async name=>'__Host-salta_session='+await s.token(name);
 const teacher=await cookie('teacher-b');
 async function req(v,verb,params=scopeB,body,opts){
   const r=await s.nativeComposer(v,verb,opts?.cookie??teacher,params,body,opts);
   return [r.status,await r.json()];
 }
 const draft={id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Avaliação de equações',slots:[]};
 const older={...draft,id:randomUUID(),requestId:randomUUID()};
 const legacy={slotId:randomUUID(),questionId:'q-009',revision:1,pointsMills:1500};
 const saved={...draft,requestId:randomUUID(),expectedVersion:1,slots:[legacy]};
 const get=(v,id=draft.id,opts)=>req(v,'draft',{...scopeB,id},undefined,opts);
 const eligible=(id,revision=1,opts)=>req(2,'eligible',{...scopeB,id,revision},undefined,opts);
 const query=await s.db.prepare('SELECT owner_id,institution_id,class_id,period_id,id,version,request_id,fingerprint,title,slots FROM qcp_commits ORDER BY id,version');
 const historic=(await query.all()).results;
 assert.deepEqual(historic,[]);
 assert.equal((await req(1,'create',scopeB,draft,{archived:true}))[0],200);
 assert.equal((await req(1,'create',scopeB,older,{archived:true}))[0],200);
 const replay=await req(1,'save',scopeB,saved,{archived:true});assert.equal(replay[0],200);
 const before=(await query.all()).results;
 assert.equal(before.length,3);
 assert.deepEqual(await eligible(cases[5].id),[503,{error:'composer_v2_disabled'}]);
 assert.equal((await get(1))[0],200);
 await s.applyLane();
 assert.deepEqual((await query.all()).results,before);
 assert.deepEqual((await s.db.prepare('SELECT DISTINCT lane FROM qcp_commits').all()).results,[{lane:1}]);
 assert.deepEqual(await req(1,'save',scopeB,saved),replay);
 const teacherId='fixture-teacher-b';
 const [mapped,entitlement]=await Promise.all([
  s.db.prepare('SELECT id,epoch FROM qac_principals WHERE id=?').bind(teacherId).first(),
  s.db.prepare('SELECT epoch FROM qac_grants WHERE principal_id=? AND institution_id=? AND class_id=? AND period_id=?').bind(teacherId,...Object.values(scopeB)).first()
 ]);
 assert.equal(await hasLanes(s.db),true);
 const exactSql=await latest(s.db,mapped,scopeB,entitlement,draft.id,{migrated:true,extended:true});
 assert.equal(exactSql?.lane,1);
 const migrated=await get(2);assert.equal(migrated[0],200,JSON.stringify(migrated));assert.equal(migrated[1].draft.lane,1);

 for(const x of cases.slice(2))assert.deepEqual(await eligible(x.id),[200,{attachment:'text-v2'}],x.kind);
 for(const x of [...extras,direct])assert.deepEqual(await eligible(x.id),[200,{attachment:null}],x.id);
 assert.deepEqual(await eligible(cases[5].id,2),[200,{attachment:null}]);
 assert.deepEqual(await eligible('q-009'),[200,{attachment:'legacy'}]);
 const unrelated=await cookie('teacher-a'),owner=await cookie('mapped-owner');
 assert.equal((await req(2,'eligible',{...scopeA,id:cases[5].id,revision:1}))[0],403);
 assert.equal((await eligible(cases[5].id,1,{cookie:owner}))[0],403);
 assert.equal((await get(2,draft.id,{cookie:unrelated}))[0],403);
 await s.db.prepare("INSERT INTO qac_grants SELECT 'fixture-teacher-a',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-b' AND institution_id=? AND class_id=? AND period_id=?").bind(...Object.values(scopeB)).run();
 assert.equal((await get(2,draft.id,{cookie:unrelated}))[0],404);
 const numeric={slotId:randomUUID(),questionId:cases[5].id,revision:1,pointsMills:2750};
 const change={...saved,requestId:randomUUID(),expectedVersion:2,slots:[legacy,numeric]};
 assert.deepEqual(await req(1,'save',scopeB,change),[409,{error:'inactive_reference'}]);
 assert.deepEqual(await req(2,'save',scopeB,{...change,upgrade:false}),[409,{error:'version_conflict'}]);
 assert.deepEqual(await req(2,'save',scopeB,{...change,slots:[legacy],upgrade:true}),[409,{error:'inactive_reference'}]);
 assert.deepEqual(await req(2,'save',scopeB,{...change,slots:[legacy,{...numeric,questionId:extras[2].id}],upgrade:true}),[409,{error:'inactive_reference'}]);
 const committed=await req(2,'save',scopeB,{...change,upgrade:true});
 assert.deepEqual(committed,[200,{receipt:{id:draft.id,requestId:change.requestId,version:3}}]);
 assert.deepEqual(await get(1),[409,{error:'draft_requires_v2'}]);
 // Verify the D1 backstop independent of the application lane gate.
 await assert.rejects(s.db.prepare(`INSERT INTO qcp_commits(owner_id,institution_id,class_id,period_id,id,version,request_id,fingerprint,title,slots)
  SELECT owner_id,institution_id,class_id,period_id,id,4,?,fingerprint,title,'[]' FROM qcp_commits WHERE id=? AND version=3`)
  .bind(randomUUID(),draft.id).run(),/invalid draft lane transition/u);
 assert.deepEqual(await req(1,'save',scopeB,{...change,requestId:randomUUID(),expectedVersion:3,slots:[legacy]}),[409,{error:'draft_requires_v2'}]);
 assert.deepEqual(await req(1,'save',scopeB,saved),replay);
 assert.deepEqual(await req(2,'save',scopeB,{...change,requestId:randomUUID(),upgrade:true}),[409,{error:'version_conflict'}]);
 assert.deepEqual(await get(2),[200,{draft:{id:draft.id,version:3,title:draft.title,lane:2,slots:[{...legacy,availability:'active'},{...numeric,availability:'active'}]}}]);
 assert.equal((await get(1,older.id))[0],200);
 assert.equal((await req(1,'save',scopeB,{...older,requestId:randomUUID(),expectedVersion:1}))[0],200);

 const scoped=Object.values(scopeB);
 // Exact retired revision after a positive eligibility response must not be writable.
 assert.deepEqual(await eligible(numeric.questionId),[200,{attachment:'text-v2'}]);
 const withdrew=await s.editor('withdraw',{id:numeric.questionId,expectedVersion:3,requestId:randomUUID()},scopeB);
 assert.equal(withdrew.status,200,await withdrew.text());
 assert.deepEqual(await req(2,'save',scopeB,{...change,upgrade:true}),committed);
 const retained={...change,requestId:randomUUID(),expectedVersion:3,upgrade:false};
 assert.deepEqual(await req(2,'save',scopeB,retained),[409,{error:'inactive_reference'}]);
 assert.deepEqual((await get(2))[1].draft.slots,[{...legacy,availability:'active'},{...numeric,availability:'unavailable'}]);
 assert.deepEqual(await get(2,draft.id,{enabled:false}),[503,{error:'composer_v2_disabled'}]);
 assert.deepEqual(await get(1,draft.id,{enabled:false}),[409,{error:'draft_requires_v2'}]);
 assert.equal((await get(1,older.id,{enabled:false}))[0],200);
 assert.equal((await req(2,'save',scopeB,{...retained,slots:[legacy]}))[1].receipt.version,4);
 const original=(await query.all()).results.filter(row=>before.some(old=>old.id===row.id&&old.version===row.version));
 assert.deepEqual(original,before);
 const count=async()=>Number((await s.db.prepare('SELECT COUNT(*) AS n FROM qcp_commits WHERE id=?').bind(draft.id).first()).n);
 assert.equal(await count(),4);

 // Active V2-shaped internal row without matching exact editorial witness must not be accepted.
 const witnessless='synthetic-unattested-numeric';
 await s.db.prepare(`INSERT INTO qac_versions SELECT institution_id,class_id,period_id,?,revision,title,stage,topic,difficulty,bncc,public_doc
  FROM qac_versions WHERE institution_id=? AND class_id=? AND period_id=? AND id=? AND revision=1`)
  .bind(witnessless,...scoped,numeric.questionId).run();
 await s.db.prepare('INSERT INTO qac_live VALUES(?,?,?,?,?,?)').bind(...scoped,witnessless,1,'active').run();
 assert.deepEqual(await eligible(witnessless),[200,{attachment:null}]);
 const refused={...retained,expectedVersion:4,requestId:randomUUID(),slots:[{...numeric,questionId:witnessless}]};
 assert.deepEqual(await req(2,'save',scopeB,refused),[409,{error:'inactive_reference'}]);
 assert.equal(await count(),4);

 const revoked={...refused,requestId:randomUUID(),slots:[legacy]};
 await s.db.prepare("UPDATE qac_grants SET enabled=0,epoch=epoch+1 WHERE principal_id='fixture-teacher-b' AND institution_id=? AND class_id=? AND period_id=?").bind(...scoped).run();
 assert.equal((await req(2,'save',scopeB,revoked))[0],403);
 assert.equal(await count(),4);
 assert.equal((await s.legacyAuth('logout',teacher)).status,200);
 assert.equal((await get(2))[0],401);
});
