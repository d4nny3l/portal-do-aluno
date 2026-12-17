import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {seedSyntheticCatalog,scopeA,scopeB} from '../tests/synthetic.mjs';

const require=createRequire(new URL('../../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
import {prepareQuestion,digest} from '../editor/contract.mjs';
import {projectV2,LEGACY,EXTENDED} from './projection.mjs';
const apparent='https://qac-fixture.invalid', origin='https://catalog-gateway-fixture.invalid';
const secret=()=>randomBytes(32).toString('base64url');
async function context(t,{enable=true}={}){
 const legacy=process.env.SALTA_QUESTOES_PREDECESSOR_208_TREE;if(!legacy)throw Error('Exact predecessor tree is required.');
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('../editor/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const composer=(await build({entryPoints:[path('../composer/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const catalog=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const compile=async file=>(await build({entryPoints:[file],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const old=Object.fromEntries(await Promise.all(Object.entries({editor:'editor/worker.mjs',catalog:'worker.mjs',composer:'composer/worker.mjs',editor2:'formats/editor-worker.mjs',catalog2:'formats/catalog-worker.mjs'}).map(async ([s,x])=>[s,await compile(join(legacy,'questoes-service/authenticated-catalog',x))])));
 const [editorV2,catalogV2,stimulus]=await Promise.all([compile(path('./editor-worker.mjs')),compile(path('./catalog-worker.mjs')),compile(path('./stimulus-worker.mjs'))]);
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker={name:'editor',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:Object.values(scopeB).join('/'),QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true',QUESTOES_SYNTHETIC_STIMULUS_ENABLED:'true',QUESTOES_COMPOSER_ENABLED:'true',QUESTOES_READ_ONLY_ENABLED:'true',...(enable?{QUESTOES_FORMATS_EDITOR_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
  script:"export default {fetch(request, env) { const u=new URL(request.url), p=u.pathname; if(p.startsWith('/legacy2/')) { u.pathname=p.slice(8); return (p.includes('/editor/') ? env.OLD_EDITOR_2 : env.OLD_CATALOG_2).fetch(new Request(u,request)); } if(p.startsWith('/legacy/')) { u.pathname=p.slice(7); const legacy=p.startsWith('/legacy/questoes/v1/catalog/') ? env.OLD_CATALOG : p.startsWith('/legacy/questoes/v1/editor/') ? env.OLD_EDITOR : env.OLD_COMPOSER; return legacy.fetch(new Request(u,request)); } return (p.startsWith('/questoes/v2/stimulus/') ? env.STIMULUS : p.startsWith('/questoes/v2/catalog/') || p.startsWith('/questoes/v2/session') ? env.CATALOG_V2 : p.startsWith('/questoes/v2/editor/') ? env.EDITOR_V2 : p.startsWith('/questoes/v1/catalog/') ? env.CATALOG : p.startsWith('/questoes/v1/editor/') ? env.EDITOR : env.COMPOSER).fetch(request); }}",
  serviceBindings:{CATALOG:'catalog',EDITOR:'editor',COMPOSER:'composer',CATALOG_V2:'catalog-v2',EDITOR_V2:'editor-v2',STIMULUS:'stimulus',OLD_CATALOG:'old-catalog',OLD_EDITOR:'old-editor',OLD_COMPOSER:'old-composer',OLD_EDITOR_2:'old-editor2',OLD_CATALOG_2:'old-catalog2'}},worker,{...worker,name:'catalog',script:catalog,bindings:{...worker.bindings,QUESTOES_READ_ONLY_ENABLED:'true'}},{...worker,name:'composer',script:composer,bindings:{...worker.bindings,QUESTOES_COMPOSER_ENABLED:'true'}},
   ...Object.entries(old).map(([s,script])=>({...worker,name:'old-'+s,script})),
 {...worker,name:'catalog-v2',script:catalogV2},{...worker,name:'editor-v2',script:editorV2},{...worker,name:'stimulus',script:stimulus},{
name:'auth',script:readFileSync(path('../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
 }]});
 options.isolatedResourcePersistencePath=dir;options.resourcePersistencePath=dir;mf=new Miniflare(options);
 const db=await mf.getD1Database('QUESTOES_CATALOG_DB','editor');
 const sql=readFileSync(path('../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1);
 for(const stmt of sql)await db.exec(stmt.trim().replace(/\s+/gu,' '));
 await seedSyntheticCatalog(db);
 for(const stmt of readFileSync(path('../composer/0002_composer_drafts.sql'),'utf8').split('-- qcp:statement').slice(1))await db.exec(stmt.trim().replace(/\s+/gu,' '));
 for(const stmt of readFileSync(path('../editor/0003_editorial_pilot.sql'),'utf8').split('-- qed:statement').slice(1))await db.prepare(stmt.trim()).run();
 const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'), storage=ns.get(ns.idFromName('salta-professor-sessions'));
 const token=async(subject)=>{
   const id=secret(),r=await storage.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({
     id,user:'synthetic-'+subject,expiresAt:Math.floor(Date.now()/1000)+1800
   })});
   assert.equal(r.status,204);return '__Host-salta_session='+id;
 };
 const run=async(route,cookie,args={},over={})=>{
   const url=new URL(apparent+route);
   for(const [k,v] of Object.entries(args))url.searchParams.set(k,String(v));
   if(over.duplicate)url.searchParams.append(over.duplicate,'ignored');
   const headers=new Headers({Origin:origin,'Content-Type':'application/json',...over.headers});if(cookie)headers.set('Cookie',cookie);
   const init={headers:Object.fromEntries(headers),method:over.method??(over.body?'POST':'GET'),...(over.body?{body:JSON.stringify(over.body)}:{})};
   const r=await mf.dispatchFetch(url,init);
   const raw=await r.text();
   assert.match(r.headers.get('Cache-Control')??'',/no-store/,'Unexpected workerd response: '+r.status+' '+raw.slice(0,250));assert.equal(r.headers.has('Access-Control-Allow-Origin'),false);
   assert.equal(r.headers.has('Set-Cookie'),false);return {status:r.status,body:JSON.parse(raw)};
 };
 return {db,token,run,installPredecessor:async()=>{
  for(const stmt of readFileSync(path('./0004_projection_families.sql'),'utf8').split('-- qfmt:statement').slice(1))await db.prepare(stmt.trim()).run();
 },installPrimitives:async()=>{
  const statements=readFileSync(path('./0005_add_response_primitives.sql'),'utf8').split('-- qfmt:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },installWrappers:async()=>{
  const statements=readFileSync(path('./0006_structured_wrappers.sql'),'utf8').split('-- qfmt:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },upgrade:async()=>{
  const statements=readFileSync(path('./0007_shared_stimulus.sql'),'utf8').split('-- qstim:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },logout:async cookie=>(await mf.getWorker('auth')).fetch('https://salta-auth/logout',{
   method:'POST',headers:{Cookie:cookie}
 })};
}


const fixtureRights='https://questoes-editorial-fixture.invalid/fixture/';
const text=value=>[{kind:'text',value}];
const fixture=(title='Equações sintéticas de revisão',kind='multiple_choice')=>({
 title,difficulty:'facil',content:{
  stem:[...text('Questão sintética construída para a homologação.'),{kind:'math',syntax:'plain',value:'x + 2 = 4'}],
  response:kind==='discursive'?{kind,expected:null,criteria:['Critério privado de correção sintético'],space:{kind:'lines',amount:5}}:
    {kind,options:['Dois','Quatro','Seis','Oito'].map((x,i)=>({id:'opt-'+i,body:text(x)})),correct:['opt-0']}
 },resolution:text('Resolução privada sintética'),
 sources:[{id:'synthetic-origin',institution:'SALTA fixture',exam:null,year:null,booklet:null,originalItem:null,page:null,url:fixtureRights+'origin',
   author:'Autoria sintética',adapted:false,rights:{status:'verified',license:'Termo sintético A',evidence:fixtureRights+'rights',attribution:'Autoria sintética',reproduction:true,adaptation:false}}],
 classifications:[{stage:'ef',schoolYear:null,mode:null,unit:null,topic:'equacoes',subtopic:null,
  curriculum:[{system:'bncc',code:'EF08MA07',matrix:'BNCC',revision:'fixture',evidence:fixtureRights+'classification',status:'verified'}],tags:[]}],issues:[]
});
const id=(n)=> 'qe-'+n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const cmd=(id,expectedVersion,rest={})=>({id,expectedVersion,requestId:randomUUID(),...rest});
const edit=(ctx,who,op,body,scope=scopeB)=>ctx.run('/questoes/v1/editor/'+op,who,scope,{body});
const view=(ctx,who,id,revision,scope=scopeB)=>ctx.run('/questoes/v1/catalog/item',who,{...scope,id,revision});
const fail=async(p,status,error)=>assert.deepEqual(await p,{status,body:{error}});
const count=async ctx=>(await ctx.db.prepare('SELECT count(*) AS n FROM qed_events').first()).n;
const witness=async(ctx,question,id,revision,scope=scopeB)=>{
 const token=randomUUID(), q=prepareQuestion(question,id,revision,{types:[...LEGACY,...EXTENDED],project:projectV2}).q;
 await ctx.db.prepare('INSERT INTO qed_witnesses VALUES(?,?,?,?,?,?,?,?)')
   .bind(token,...Object.values(scope),id,revision,await digest(q),'salta-synthetic-rights-fixture-v1').run();
 return token;
};
const publish=async(ctx,owner,item,question,version,revision)=>{
 const proof=await witness(ctx,question,item,revision);
 assert.equal((await edit(ctx,owner,'review',cmd(item,version,{witnessId:proof}))).body.receipt.action,'review');
 assert.equal((await edit(ctx,owner,'publish',cmd(item,version+1))).body.receipt.action,'publish');
};


const compose=(ctx,teacher,op,body)=>ctx.run('/questoes/v1/composer/'+op,teacher,scopeB,{body});
const getDraft=(ctx,teacher,id)=>ctx.run('/questoes/v1/composer/draft',teacher,{...scopeB,id});
const editor=(ctx,owner,lane,op,body)=>{
 const pref=lane==='old'?'/legacy/questoes/v1':lane==='old2'?'/legacy2/questoes/v2':lane===1?'/questoes/v1':'/questoes/v2';
 return ctx.run(pref+'/editor/'+op,owner,scopeB,{body});
};
const catalog=(ctx,teacher,lane,op,params={})=>ctx.run((lane==='old2'?'/legacy2/questoes/v2':'/questoes/v'+lane)+'/catalog/'+op,teacher,{...scopeB,...params});
const dbRows=async(ctx,table,item)=>(await ctx.db.prepare('SELECT * FROM '+table+' WHERE '+(table==='qed_events'?'item_id':'id')+'=? ORDER BY '+(table==='qed_events'?'seq':'revision')).bind(item).all()).results;

import {prepareStimulus} from './stimulus-contract.mjs';
const sid=n=>'qs-'+n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const stimulus=(ctx,owner,op,body,scope=scopeB)=>ctx.run('/questoes/v2/stimulus/'+op,owner,scope,{body});
const pointed=(id,revision=1)=>({id,revision});
const stimulusData=(label)=>({body:[...text(label),{kind:'math',syntax:'plain',value:'x ≤ 7'}],sources:fixture().sources});
async function approval(ctx,id,revision,s,scope=scopeB){
 const token=randomUUID();
 await ctx.db.prepare('INSERT INTO qst_approvals VALUES(?,?,?,?,?,?,?,?)')
   .bind(token,...Object.values(scope),id,revision,await digest(prepareStimulus(s,id,revision).canonical),'salta-synthetic-stimulus-v1').run();
 return token;
}
async function composite(ctx,q,item,revision,refs){
 const token=await witness(ctx,q,item,revision);
 for(const [id,rev,s] of refs)await ctx.db.prepare('INSERT INTO qst_question_members VALUES(?,?,?,?)')
   .bind(token,id,rev,typeof s==='string'?s:await digest(prepareStimulus(s,id,rev).canonical)).run();
 return token;
}
async function oldState(ctx,owner,old,q){
 assert.equal((await editor(ctx,owner,'old2','create',cmd(old,0,{question:q}))).status,200);
 const proof=await witness(ctx,q,old,1);
 assert.equal((await editor(ctx,owner,'old2','review',cmd(old,1,{witnessId:proof}))).status,200);
 const pub=cmd(old,2),receipt=await editor(ctx,owner,'old2','publish',pub);assert.equal(receipt.status,200);
 return {pub,receipt};
}
test('same #208-populated Auth/workerd/D1: independent shared text, composite rights, exact active refs and truthful withdrawal',async t=>{
 const ctx=await context(t);await ctx.installPredecessor();await ctx.installPrimitives();await ctx.installWrappers();
 const owner=await ctx.token('mapped-owner'),teacher=await ctx.token('teacher-b');
 const legacy=id(1), q0=fixture('Equações sintéticas anteriores','discursive');
 q0.content.interpretation=text('Interpretação anterior sem estímulo.');
 const old=await oldState(ctx,owner,legacy,q0);
 const plus=fixture('Equações sintéticas pendentes','discursive');
 plus.content.interpretation=text('Revisão anterior preservada.');
 assert.equal((await editor(ctx,owner,'old2','create',cmd(id(30),0,{question:plus}))).status,200);
 assert.equal((await editor(ctx,owner,'old2','review',cmd(id(30),1,{witnessId:await witness(ctx,plus,id(30),1)}))).status,200);
 const rows=await Promise.all([dbRows(ctx,'qed_events',legacy),dbRows(ctx,'qac_versions',legacy),dbRows(ctx,'qed_events',id(30))]);
 const original=await catalog(ctx,teacher,'old2','item',{id:legacy,revision:1});assert.equal(original.status,200);
 const sid1=sid(1),sid2=sid(2),item=id(7),q=fixture('Equações sintéticas com estímulos compartilhados');
 q.content={stem:text('Questão de síntese.'),stimulus:pointed(sid1),children:[
   {id:'c1',stem:text('Primeiro subitem.'),stimulus:pointed(sid2),response:{kind:'numeric',unit:'cm',value:'42515.6',tolerance:'0.19'}},
   {id:'c2',stem:text('Segundo subitem.'),stimulus:pointed(sid1),response:{kind:'discursive',expected:null,criteria:['CRITÉRIO PRIVADO'],space:{kind:'lines',amount:3}}}
 ]};
 const a=stimulusData('TEXTO A EXATAMENTE NA REVISÃO UM'),b=stimulusData('TEXTO B EXATAMENTE NA REVISÃO UM');
 await fail(stimulus(ctx,owner,'create',cmd(sid1,0,{stimulus:a})),503,'stimulus_schema_required');
 assert.equal((await editor(ctx,owner,2,'create',cmd(item,0,{question:q}))).status,503);
 await ctx.upgrade();
 assert.deepEqual(await Promise.all([dbRows(ctx,'qed_events',legacy),dbRows(ctx,'qac_versions',legacy),dbRows(ctx,'qed_events',id(30))]),rows);
 assert.deepEqual(await editor(ctx,owner,2,'publish',old.pub),old.receipt);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:legacy,revision:1}),original);
 assert.equal((await editor(ctx,owner,2,'publish',cmd(id(30),2))).body.receipt?.action,'publish');
 await fail(stimulus(ctx,teacher,'create',cmd(sid1,0,{stimulus:a})),403,'editor_owner_required');
 await fail(stimulus(ctx,owner,'create',cmd(sid1,0,{stimulus:a}),scopeA),403,'editor_scope_denied');
 assert.equal((await editor(ctx,owner,2,'create',cmd(item,0,{question:q}))).status,200);
 const right=await composite(ctx,q,item,1,[[sid1,1,a],[sid2,1,b]]);
 await fail(editor(ctx,owner,2,'review',cmd(item,1,{witnessId:right})),503,'editor_unavailable');
 for(const [id,body] of [[sid1,a],[sid2,b]]){
   assert.equal((await stimulus(ctx,owner,'create',cmd(id,0,{stimulus:body}))).body.receipt?.action,'draft');
   const invalid=await approval(ctx,id,1,stimulusData('Texto diferente na mesma revisão'));
   await fail(stimulus(ctx,owner,'publish',cmd(id,1,{approvalId:invalid})),409,'stimulus_conflict_or_approval_required');
   await fail(stimulus(ctx,owner,'publish',cmd(id,1,{approvalId:await approval(ctx,id,1,body,scopeA)})),409,'stimulus_conflict_or_approval_required');
   const pub=cmd(id,1,{approvalId:await approval(ctx,id,1,body)});
   const receipt=await stimulus(ctx,owner,'publish',pub);assert.equal(receipt.body.receipt?.action,'publish',JSON.stringify(receipt));
   assert.deepEqual(await stimulus(ctx,owner,'publish',pub),receipt);
 }
 for(const bad of [[[sid1,1,a]],[[sid1,1,a],[sid2,1,'f'.repeat(64)]],[[sid1,1,a],[sid2,1,b],[sid(3),1,b]]]){
   const token=await composite(ctx,q,item,1,bad);
   await fail(editor(ctx,owner,2,'review',cmd(item,1,{witnessId:token})),503,'editor_unavailable');
 }
 assert.equal((await editor(ctx,owner,2,'review',cmd(item,1,{witnessId:right}))).body.receipt?.action,'review');
 assert.equal((await editor(ctx,owner,2,'publish',cmd(item,2))).body.receipt?.action,'publish');
 const shown=await catalog(ctx,teacher,2,'item',{id:item,revision:1});assert.equal(shown.status,200,JSON.stringify(shown));
 const p=shown.body.item.presentation;
 assert.deepEqual(p.wrappers,['items','shared_stimulus']);
 assert.deepEqual(p.stimulus,{...pointed(sid1),body:a.body});
 assert.deepEqual(p.items.map(x=>x.stimulus),[{...pointed(sid2),body:b.body},{...pointed(sid1),body:a.body}]);
 assert.doesNotMatch(JSON.stringify(shown.body),/sources|rights|CRITÉRIO PRIVADO|42515|tolerance|witness|fixtures\.invalid/i);
 assert.deepEqual((await catalog(ctx,teacher,2,'search',{id:item})).body.items.map(x=>x.id),[item]);
 await fail(catalog(ctx,teacher,1,'item',{id:item,revision:1}),404,'item_not_found');
 assert.deepEqual((await catalog(ctx,teacher,1,'search',{id:item})).body.items,[]);
 const c=stimulusData('TEXTO NOVO QUE NÃO PODE SUBSTITUIR O PIN');
 const later=id(8);
 assert.equal((await editor(ctx,owner,2,'create',cmd(later,0,{question:q}))).status,200);
 assert.equal((await editor(ctx,owner,2,'review',cmd(later,1,{witnessId:await composite(ctx,q,later,1,[[sid1,1,a],[sid2,1,b]])}))).status,200);
 assert.equal((await stimulus(ctx,owner,'revise',cmd(sid2,2,{stimulus:c}))).body.receipt?.revision,2);
 assert.equal((await catalog(ctx,teacher,2,'item',{id:item,revision:1})).status,200);
 assert.equal((await stimulus(ctx,owner,'publish',cmd(sid2,3,{approvalId:await approval(ctx,sid2,2,c)}))).body.receipt?.action,'publish');
 await fail(editor(ctx,owner,2,'publish',cmd(later,2)),503,'editor_unavailable');
 assert.equal((await dbRows(ctx,'qed_events',later)).length,2);
 await fail(catalog(ctx,teacher,2,'item',{id:item,revision:1}),404,'item_not_found');
 assert.deepEqual((await catalog(ctx,teacher,2,'search',{id:item})).body.items,[]);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:legacy,revision:1}),original);
 const rootQ=fixture('Equações sintéticas com estímulo na raiz');
 rootQ.content.stimulus=pointed(sid2,2);
 const exact=id(10);
 assert.equal((await editor(ctx,owner,2,'create',cmd(exact,0,{question:rootQ}))).status,200);
 assert.equal((await editor(ctx,owner,2,'review',cmd(exact,1,{witnessId:await composite(ctx,rootQ,exact,1,[[sid2,2,c]])}))).body.receipt?.action,'review');
 assert.equal((await editor(ctx,owner,2,'publish',cmd(exact,2))).body.receipt?.action,'publish');
 const rootView=await catalog(ctx,teacher,2,'item',{id:exact,revision:1});
 assert.deepEqual(rootView.body.item.presentation.stimulus,{...pointed(sid2,2),body:c.body});
 assert.deepEqual(rootView.body.item.presentation.wrappers,['shared_stimulus']);
 const oldPage=await catalog(ctx,teacher,2,'search',{limit:1});assert(oldPage.body.cursor);
 assert.equal((await stimulus(ctx,owner,'withdraw',cmd(sid2,4))).body.receipt?.action,'withdraw');
 await fail(catalog(ctx,teacher,2,'search',{limit:1,cursor:oldPage.body.cursor}),409,'catalog_cursor_context_changed');
 await fail(catalog(ctx,teacher,2,'item',{id:exact,revision:1}),404,'item_not_found');
 assert.deepEqual((await catalog(ctx,teacher,2,'search',{id:exact})).body.items,[]);
});
