import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {startApp} from '../app/tests/shell-loopback.mjs';
import {scopeA,scopeB} from '../tests/synthetic.mjs';
import {prepareQuestion,digest} from '../editor/contract.mjs';
import {projectV2,LEGACY,EXTENDED} from '../formats/projection.mjs';
import {candidatePool} from './pool.mjs';
import {sign,unsign} from './proposal.mjs';

const skill={system:'bncc',code:'EF08MA07',matrix:'BNCC',revision:'fixture'};
const seedId=n=>'qe-'+n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const q=(count,topic=null,difficulty=null,requestedSkill=null)=>({count,topic,difficulty,skill:requestedSkill});
const tx=value=>[{kind:'text',value}];
const site='https://questoes-editorial-fixture.invalid/staging/';
const create=()=>({id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Avaliação de montagem',slots:[]});
const preview=(d,version,quotas)=>({draftId:d.id,version,discipline:'matematica',pointsMills:1750,quotas});
async function fixtureQuestion(s,id,code,difficulty,topic){
 const question={title:'Preparação matemática '+id,difficulty,content:{stem:tx('Equação sintética. Qual é a opção esperada?'),
  response:{kind:'multiple_choice',options:['Um','Dois','Três','Quatro'].map((v,i)=>({id:'op-'+i,body:tx(v)})),correct:['op-0']}},
  resolution:tx('RESOLUÇÃO TESTE RESERVADA'),sources:[{id:'fonte-fixture',institution:'Fonte sintética',exam:null,year:null,booklet:null,
   originalItem:null,page:null,url:site+'origem',author:'Autoria de teste',adapted:false,
   rights:{status:'verified',license:'Fixture privada',evidence:site+'evidencia',attribution:'Teste',reproduction:true,adaptation:false}}],
  classifications:[{stage:'ef',schoolYear:null,mode:null,unit:null,topic,subtopic:null,curriculum:[{system:'bncc',code,matrix:'BNCC',revision:'fixture',
   status:'verified',evidence:site+'habilidade'}],tags:[]}],issues:[]};
 const prepared=prepareQuestion(question,id,1,{types:[...LEGACY,...EXTENDED],project:projectV2});
 const witness=randomUUID(),hash=await digest(prepared.q);
 async function editorial(op,expectedVersion,more){
   const r=await s.editor(op,{id,expectedVersion,requestId:randomUUID(),...more},scopeB);
   assert.equal(r.status,200,await r.text());
 }
 await editorial('create',0,{question});
 await s.db.prepare('INSERT INTO qed_witnesses VALUES(?,?,?,?,?,?,?,?)').bind(witness,...Object.values(scopeB),id,1,hash,'salta-synthetic-rights-fixture-v1').run();
 await editorial('review',1,{witnessId:witness});
 await editorial('publish',2,{});
}
async function api(s,cookie){
 const response=await s.dispatch('capability',{headers:{Cookie:cookie}});
 assert.equal(response.status,200);
 const flags=await response.json();
 return {flags,call:async (path,body,scope=scopeB)=>{
   const r=await s.dispatch(path+'?'+new URLSearchParams(scope),{headers:{Cookie:cookie,Origin:s.origin,
    'X-Salta-Continuity':flags.continuity,...(body?{'Content-Type':'application/json'}:{})},method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
   return [r.status,await r.json()];
 }};
}
test('real official max matching, authenticated preview, same populated receipt and generation-checked atomic application',async t=>{
 const s=await startApp({enabled:true,composerV2:true,draftRecovery:true,automaticAssembly:true,populatedAssembly:true});t.after(()=>s.close());
 const cookie='__Host-salta_session='+await s.token('teacher-b'),other='__Host-salta_session='+await s.token('teacher-b');
 const {flags,call}=await api(s,cookie),different=await api(s,other);
 assert.equal(flags.autoAssembly,true);
 const archived=create(),arch=await s.nativeComposer(1,'create',cookie,scopeB,archived,{archived:true});
 assert.equal(arch.status,200);const old=await arch.json();
 assert.deepEqual(await call('draft/create',archived),[200,old]);
 const base=create();assert.equal((await call('draft/create',base))[0],200);
 const slot={slotId:randomUUID(),questionId:'q-009',revision:1,pointsMills:2250};
 assert.equal((await call('draft/save',{...base,expectedVersion:1,requestId:randomUUID(),slots:[slot]}))[0],200);
 const current=()=>call('draft-v2',null,{...scopeB,id:base.id});
 assert.equal((await current())[1].draft.version,2);
 for(const [id,code,difficulty] of [[seedId(98),'EF08MA07','facil'],[seedId(99),'EF08MA08','media'],[seedId(100),'EF08MA08','media']])
   await fixtureQuestion(s,id,code,difficulty,'sequencias');
 const opts=await call('assembly/options');assert.equal(opts[0],200,JSON.stringify(opts));
 assert(opts[1].topics.includes('sequencias'));assert(opts[1].skills.some(x=>x.code==='EF08MA08'&&x.matrix==='BNCC'&&x.revision==='fixture'));
 const spec=preview(base,2,[q(1,'sequencias'),q(1,'sequencias',null,skill),q(1,'sequencias','media')]);
 const result=await call('assembly/preview',spec);
 assert.equal(result[0],200,JSON.stringify(result));
 const first=result[1];assert(first.complete);
 assert.deepEqual(first.counts.map(x=>x.found),[1,1,1]);
 assert.equal(first.items[1].id,seedId(98));
 assert.equal(new Set(first.items.map(i=>i.id)).size,3);
 assert.equal(first.requiresUpgrade,false);
 const again=await call('assembly/preview',spec);assert.deepEqual(again[1].items,first.items);
 assert.equal((await current())[1].draft.version,2);
 assert.doesNotMatch(JSON.stringify(first),/RESOLUÇÃO|Fixture privada|\bcorrect\b/u);
 const short=await call('assembly/preview',preview(base,2,[q(5,'sequencias')]));
 assert.equal(short[0],200,JSON.stringify(short));assert.equal(short[1].complete,false);
 assert.deepEqual(short[1].counts,[{id:'quota-1',requested:5,found:3,missing:2}]);assert.equal(short[1].proposal,null);
 const wrongMatrix=await call('assembly/preview',preview(base,2,[q(1,'sequencias',null,{...skill,matrix:'Outra'})]));
 assert.equal(wrongMatrix[1].counts[0].found,0);
 assert.equal((await call('assembly/preview',spec,scopeA))[0],403);
 const apply={proposal:first.proposal,requestId:randomUUID(),consentV2:false};
 assert.deepEqual(await different.call('assembly/apply',apply),[403,{error:'assembly_context_changed'}]);
 const expired=await sign(s.assemblyKey,{...await unsign(s.assemblyKey,first.proposal),expires:Date.now()-1});
 assert.deepEqual(await call('assembly/apply',{...apply,proposal:expired}),[409,{error:'assembly_preview_expired'}]);
 const shortLived=await sign(s.assemblyKey,{...await unsign(s.assemblyKey,first.proposal),expires:Date.now()+2000});
 const once={...apply,proposal:shortLived};
 const saved=await call('assembly/apply',once);
 assert.equal(saved[0],200,JSON.stringify(saved));assert.equal(saved[1].receipt.version,3);
 assert.deepEqual((await current())[1].draft.slots.map(({availability,...x})=>x),[slot,...(await unsign(s.assemblyKey,shortLived)).added]);
 await delay(2075);
 assert.deepEqual(await call('assembly/apply',once),saved);
 assert.deepEqual(await call('assembly/apply',apply),[409,{error:'assembly_request_conflict'}]);
 assert.deepEqual(await call('assembly/apply',{...apply,requestId:randomUUID()}),[409,{error:'version_conflict'}]);
 assert.deepEqual(await call('draft/create',archived),[200,old]);

 const v2draft=create();assert.equal((await call('draft/create',v2draft))[0],200);
 const v2spec=preview(v2draft,1,[q(3,'equacoes')]);
 const v2=(await call('assembly/preview',v2spec))[1];
 assert.equal(v2.complete,true);assert.equal(v2.requiresUpgrade,true);
 const v2apply={proposal:v2.proposal,requestId:randomUUID(),consentV2:true};
 assert.deepEqual(await call('assembly/apply',{...v2apply,consentV2:false}),[400,{error:'assembly_upgrade_confirmation'}]);
 const retired=v2.items.find(x=>x.id.startsWith('qe-'));
 const withdrew=await s.editor('withdraw',{id:retired.id,expectedVersion:3,requestId:randomUUID()},scopeB);assert.equal(withdrew.status,200,await withdrew.text());
 assert.deepEqual(await call('assembly/apply',v2apply),[409,{error:'assembly_catalog_changed'}]);
 const clean=(await call('assembly/preview',v2spec))[1];
 assert(!clean.items.some(x=>x.id===retired.id));
 const confirmed=await call('assembly/apply',{...v2apply,proposal:clean.proposal});assert.equal(confirmed[0],200,JSON.stringify(confirmed));
 assert.equal(confirmed[1].lane,2);
 assert.deepEqual(await call('draft',null,{...scopeB,id:v2draft.id}),[409,{error:'draft_requires_v2'}]);
 s.assemblyEnable(false);assert.deepEqual(await call('assembly/options'),[503,{error:'assembly_disabled'}]);
 assert.deepEqual(await call('draft/create',archived),[200,old]);
 s.assemblyEnable(true);
 await s.db.prepare("UPDATE qac_grants SET enabled=0,epoch=epoch+1 WHERE principal_id='fixture-teacher-b' AND institution_id=? AND class_id=? AND period_id=?").bind(...Object.values(scopeB)).run();
 assert.equal((await call('assembly/apply',once))[0],403);
});
test('untruncated scoped pool refuses an excessive candidate set instead of misreporting shortage',async t=>{
 const s=await startApp({enabled:true,composerV2:true,automaticAssembly:true});t.after(()=>s.close());
 const cookie='__Host-salta_session='+await s.token('teacher-b'),{call}=await api(s,cookie);
 // The protected editorial service caps a scope at 50 roots. Exercise the exact same
 // SQL/helper with a smaller trusted test bound; no HTTP/client switch can lower the production pilot default.
 for(let i=0;i<33;i++)await fixtureQuestion(s,seedId(150+i),'EF08MA07','facil','recorte-amplo');
 const draft=create();assert.equal((await call('draft/create',draft))[0],200);
 const snapshot=await s.db.prepare('SELECT generation FROM qac_scopes WHERE institution_id=? AND class_id=? AND period_id=?').bind(...Object.values(scopeB)).first();
 const recorte=[{filter:{topic:'recorte-amplo'}}];
 await assert.rejects(candidatePool(s.db,scopeB,snapshot,[],recorte,true,32),e=>e.status===409&&e.code==='assembly_pool_bound');
 assert.equal((await candidatePool(s.db,scopeB,snapshot,[],recorte,true,33)).length,33);
 const full=await call('assembly/preview',preview(draft,1,[q(1,'recorte-amplo')]));
 assert.equal(full[0],200,JSON.stringify(full));assert.equal(full[1].complete,true);
 const narrowed=await call('assembly/preview',preview(draft,1,[q(1,'equacoes')]));
 assert.equal(narrowed[0],200,JSON.stringify(narrowed));assert.equal(narrowed[1].complete,true);
 assert.equal((await call('draft',null,{...scopeB,id:draft.id}))[1].draft.version,1);
});
