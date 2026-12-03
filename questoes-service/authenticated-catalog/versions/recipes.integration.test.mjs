import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startApp} from '../app/tests/shell-loopback.mjs';
import {authenticate,authorizedScope} from '../authority.mjs';
import {hash,sign,unsign} from '../assembly/proposal.mjs';
import {readSnapshot} from './snapshot.mjs';
import {appendRecipe,minimal} from './recipe-journal.mjs';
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

test('actual immutable recipe D1 journal, exact scope, atomic save and historical reopen',async t=>{
 const s=await startApp({enabled:true,composerV2:true,privateAuthoring:true,versionPreview:true,versionRecipes:true,populatedRecipes:true});t.after(()=>s.close());
 const cookie=async name=>'__Host-salta_session='+await s.token(name),teacher=await cookie('teacher-b'),d=draft();
 const {go,flags}=await session(s,teacher);
 assert.equal(flags.versionPreview,true);assert.equal(flags.versionRecipes,false);
 assert.equal((await s.nativeComposer(1,'create',teacher,scopeB,d,{archived:true})).status,200);
 const q={questionId:cases[0].id,revision:1,slotId:randomUUID(),pointsMills:2375};
 const body={...d,requestId:randomUUID(),expectedVersion:1,slots:[q]};
 const legacy=await s.nativeComposer(1,'save',teacher,scopeB,body,{archived:true});
 assert.equal(legacy.status,200,await legacy.clone().text());const old=await legacy.json();
 const params=()=>({...scopeB,id:d.id,version:2}),open=id=>go('versions/recipe',null,{...scopeB,id});
 const plan=async(seed='matemática')=>go('versions/preview',{...setup(),seed},params());
 assert.equal((await plan())[1].proposal,undefined);
 const oldRows=(await s.db.prepare('SELECT * FROM qcp_commits ORDER BY version').all()).results;
 await s.applyRecipes();assert.equal((await session(s,teacher)).flags.versionRecipes,true);
 assert.deepEqual((await s.db.prepare('SELECT * FROM qcp_commits ORDER BY version').all()).results,oldRows);
 const save=x=>go('versions/save-recipe',x);
 const raw=async()=>(await s.db.prepare('SELECT * FROM qvp_recipes ORDER BY saved_at,id').all()).results;
 const p=await plan();assert.equal(p[0],200,JSON.stringify(p));assert.equal(typeof p[1].proposal,'string');assert.deepEqual(await raw(),[]);
 const x={id:randomUUID(),requestId:randomUUID(),proposal:p[1].proposal},issued=await unsign(s.recipeKey,x.proposal);
 assert(!Object.hasOwn(issued,'canonicalHash'));assert.doesNotMatch(JSON.stringify(issued),/RESOLUÇÃO PRIVADA|RUBRICA|witness|correct/u);
 const expired=await sign(s.recipeKey,{...issued,expires:1});
 assert.deepEqual(await save({...x,proposal:expired}),[409,{error:'recipe_preview_expired'}]);assert.deepEqual(await raw(),[]);
 const saved=await save(x);assert.equal(saved[0],200,JSON.stringify(saved));assert.equal(saved[1].receipt.draftVersion,2);
 assert.deepEqual(await save(x),saved);assert.equal((await raw()).length,1);
 assert.deepEqual(await save({...x,id:randomUUID()}),[409,{error:'recipe_request_conflict'}]);
 const view=await open(x.id);assert.equal(view[0],200,JSON.stringify(view));assert.equal(view[1].available,true);assert.deepEqual(view[1].configuration,{...setup(),seed:'matemática'});
 const {proposal,...publicPlan}=p[1];assert.deepEqual(view[1].plan,publicPlan);
 const [row]=await raw();assert.doesNotMatch(row.ordering,/RESOLUÇÃO|Dois|RUBRICA|correct|pairs|body/u);
 assert.doesNotMatch(JSON.stringify(row),/RESOLUÇÃO PRIVADA|RUBRICA|expected|correct|sources/u);
 await assert.rejects(s.db.prepare('UPDATE qvp_recipes SET saved_at=saved_at+1').run(),/immutable logical recipe/u);
 await assert.rejects(s.db.prepare('INSERT OR REPLACE INTO qvp_recipes SELECT * FROM qvp_recipes').run(),/immutable logical recipe/u);
 await assert.rejects(s.db.prepare('DELETE FROM qvp_recipes').run(),/immutable logical recipe/u);
 const listing=await go('versions/recipes',null,{...scopeB,id:d.id});assert.deepEqual(listing[1].recipes,[view[1].recipe]);

 // Use the same write primitive with a validated pre-change seal, then change head via the real composer.
 const authEnv={QUESTOES_CATALOG_DB:s.db,QUESTOES_AUTH:{fetch:()=>s.legacyAuth('session',teacher)}};
 const a=await authenticate(authEnv,teacher),g=await authorizedScope(s.db,a,scopeB);
 const read=await readSnapshot(s.db,a,scopeB,g,d.id,2,{extended:true,mixed:true}),order=minimal(publicPlan);
 const second=await plan('novo conjunto');
 const changed={...body,requestId:randomUUID(),expectedVersion:2,title:'Versão seguinte'};
 assert.equal((await go('draft/save',changed))[0],200);
 const candidate={id:randomUUID(),requestId:randomUUID(),draftId:d.id,version:2,fingerprint:'a'.repeat(64),
  seal:read.seal,canonicalHash:await hash(read.snapshot),orderHash:await hash(order),order,config:setup()};
 const rejected=await appendRecipe(s.db,a,scopeB,g,candidate);
 assert.equal(rejected.meta.changes,0);assert.deepEqual(await raw(),[row]);
 assert.deepEqual(await save({id:randomUUID(),requestId:randomUUID(),proposal:second[1].proposal}),[409,{error:'version_draft_changed'}]);
 assert.deepEqual(await open(x.id),view);assert.deepEqual(await save(x),saved);
 assert.deepEqual(await go('draft/save',body),[200,old]);

 const observer=await session(s,await cookie('teacher-a'));
 assert.equal((await observer.go('versions/recipe',null,{...scopeA,id:x.id}))[0],404);
 assert.equal((await (await session(s,await cookie('mapped-owner'))).status),403);
 await s.db.prepare("UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id=?")
 .bind(...Object.values(scopeB),q.questionId).run();
 assert.deepEqual(await open(x.id),[200,{recipe:view[1].recipe,available:false}]);
 assert.deepEqual(await raw(),[row]);assert.deepEqual(await save(x),saved);
 assert.equal((await s.legacyAuth('logout',teacher)).status,200);assert.equal((await open(x.id))[0],401);
});
