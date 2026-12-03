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
 const legacy=process.env.SALTA_QUESTOES_PREDECESSOR_206_TREE;if(!legacy)throw Error('Exact predecessor tree is required.');
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('../editor/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const composer=(await build({entryPoints:[path('../composer/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const catalog=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const compile=async file=>(await build({entryPoints:[file],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const old=Object.fromEntries(await Promise.all(Object.entries({editor:'editor/worker.mjs',catalog:'worker.mjs',composer:'composer/worker.mjs',editor2:'formats/editor-worker.mjs',catalog2:'formats/catalog-worker.mjs'}).map(async ([s,x])=>[s,await compile(join(legacy,'questoes-service/authenticated-catalog',x))])));
 const [editorV2,catalogV2]=await Promise.all([compile(path('./editor-worker.mjs')),compile(path('./catalog-worker.mjs'))]);
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker={name:'editor',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:Object.values(scopeB).join('/'),QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true',QUESTOES_COMPOSER_ENABLED:'true',QUESTOES_READ_ONLY_ENABLED:'true',...(enable?{QUESTOES_FORMATS_EDITOR_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
  script:"export default {fetch(request, env) { const u=new URL(request.url), p=u.pathname; if(p.startsWith('/legacy2/')) { u.pathname=p.slice(8); return (p.includes('/editor/') ? env.OLD_EDITOR_2 : env.OLD_CATALOG_2).fetch(new Request(u,request)); } if(p.startsWith('/legacy/')) { u.pathname=p.slice(7); const legacy=p.startsWith('/legacy/questoes/v1/catalog/') ? env.OLD_CATALOG : p.startsWith('/legacy/questoes/v1/editor/') ? env.OLD_EDITOR : env.OLD_COMPOSER; return legacy.fetch(new Request(u,request)); } return (p.startsWith('/questoes/v2/catalog/') || p.startsWith('/questoes/v2/session') ? env.CATALOG_V2 : p.startsWith('/questoes/v2/editor/') ? env.EDITOR_V2 : p.startsWith('/questoes/v1/catalog/') ? env.CATALOG : p.startsWith('/questoes/v1/editor/') ? env.EDITOR : env.COMPOSER).fetch(request); }}",
  serviceBindings:{CATALOG:'catalog',EDITOR:'editor',COMPOSER:'composer',CATALOG_V2:'catalog-v2',EDITOR_V2:'editor-v2',OLD_CATALOG:'old-catalog',OLD_EDITOR:'old-editor',OLD_COMPOSER:'old-composer',OLD_EDITOR_2:'old-editor2',OLD_CATALOG_2:'old-catalog2'}},worker,{...worker,name:'catalog',script:catalog,bindings:{...worker.bindings,QUESTOES_READ_ONLY_ENABLED:'true'}},{...worker,name:'composer',script:composer,bindings:{...worker.bindings,QUESTOES_COMPOSER_ENABLED:'true'}},
   ...Object.entries(old).map(([s,script])=>({...worker,name:'old-'+s,script})),
 {...worker,name:'catalog-v2',script:catalogV2},{...worker,name:'editor-v2',script:editorV2},{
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
 },upgrade:async()=>{
  const statements=readFileSync(path('./0005_add_response_primitives.sql'),'utf8').split('-- qfmt:statement').slice(1);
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

import {RESPONSE_PRIMITIVES} from './response-primitives.mjs';
const compose=(ctx,teacher,op,body)=>ctx.run('/questoes/v1/composer/'+op,teacher,scopeB,{body});
const getDraft=(ctx,teacher,id)=>ctx.run('/questoes/v1/composer/draft',teacher,{...scopeB,id});
const editor=(ctx,owner,lane,op,body)=>{
 const pref=lane==='old'?'/legacy/questoes/v1':lane==='old2'?'/legacy2/questoes/v2':lane===1?'/questoes/v1':'/questoes/v2';
 return ctx.run(pref+'/editor/'+op,owner,scopeB,{body});
};
const catalog=(ctx,teacher,lane,op,params={})=>ctx.run((lane==='old2'?'/legacy2/questoes/v2':'/questoes/v'+lane)+'/catalog/'+op,teacher,{...scopeB,...params});
const dbRows=async(ctx,table,item)=>(await ctx.db.prepare('SELECT * FROM '+table+' WHERE '+(table==='qed_events'?'item_id':'id')+'=? ORDER BY '+(table==='qed_events'?'seq':'revision')).bind(item).all()).results;
const options=names=>names.map((x,i)=>({id:'candidate:'+i,body:text(x),fixed:i===1}));
function block(kind){
 const q=fixture('Equações sintéticas de '+kind.replaceAll('_',' '));
 const content={
   multiple_answers:{options:options(['Alfa','Beta','Gama','Delta']),correct:['candidate:2','candidate:0']},
   ordering:{options:options(['Unidade','Centena','Dezena']),correct:['candidate:0','candidate:2','candidate:1']},
   blanks:{fields:[{id:'lacuna:1',label:'Primeira lacuna',accepted:['PRIVADO ALFA']},{id:'lacuna:2',label:'Segunda lacuna',accepted:['PRIVADO BETA']}]},
   matching:{left:options(['A','B','C']),right:options(['Terceiro','Segundo','Primeiro']),pairs:[['candidate:0','candidate:2'],['candidate:1','candidate:1'],['candidate:2','candidate:0']]}
 };
 q.content.response={kind,...content[kind]};return q;
}
async function commit(ctx,owner,lane,item,q,expected=0,revision=1){
 const created=expected===0?await editor(ctx,owner,lane,'create',cmd(item,0,{question:q})):null;
 if(created)assert.equal(created.status,200,JSON.stringify(created));
 const proof=await witness(ctx,q,item,revision);
 const review=await editor(ctx,owner,lane,'review',cmd(item,expected+1,{witnessId:proof}));
 assert.equal(review.body.receipt?.action,'review',JSON.stringify(review));
 const pub=cmd(item,expected+2),published=await editor(ctx,owner,lane,'publish',pub);
 assert.equal(published.body.receipt?.action,'publish',JSON.stringify(published));
 return {pub,published};
}
test('same populated D1: exact seven-format predecessor, inherited rows plus four Q0 round trips',async t=>{
 const ctx=await context(t);
 await ctx.installPredecessor();
 const owner=await ctx.token('mapped-owner'),teacher=await ctx.token('teacher-b');
 const classic=id(1),previous=id(2),pending=id(30),q=fixture();
 const previousQ=fixture('Equações sintéticas com valor');
 previousQ.content.response={kind:'numeric',value:'9102.5',tolerance:'0.09',unit:'cm'};
 await commit(ctx,owner,'old',classic,q);
 const previousReceipt=await commit(ctx,owner,'old2',previous,previousQ);
 const pendingQ=fixture('Equações sintéticas discursivas em revisão','discursive');
 await editor(ctx,owner,'old','create',cmd(pending,0,{question:pendingQ}));
 const review=await editor(ctx,owner,'old','review',cmd(pending,1,{witnessId:await witness(ctx,pendingQ,pending,1)}));
 assert.equal(review.body.receipt?.action,'review');
 const open={id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Avaliação anterior',slots:[]};
 const created=await ctx.run('/legacy/questoes/v1/composer/create',teacher,scopeB,{body:open});
 assert.equal(created.status,200);
 const pin={slotId:randomUUID(),questionId:classic,revision:1,pointsMills:1000};
 const save={...open,requestId:randomUUID(),expectedVersion:1,slots:[pin]};
 const saved=await ctx.run('/legacy/questoes/v1/composer/save',teacher,scopeB,{body:save});
 assert.equal(saved.status,200);
 const before=await Promise.all([dbRows(ctx,'qed_events',classic),dbRows(ctx,'qed_events',previous),dbRows(ctx,'qed_events',pending),
   dbRows(ctx,'qac_versions',classic),dbRows(ctx,'qac_versions',previous)]);
 const legacyExtensions=[];
 const earlier=[
   ['right_wrong',{answer:false},{labels:['Certo','Errado']}],
   ['true_false',{answer:true},{labels:['Verdadeiro','Falso']}],
   ['short_text',{accepted:['RESPOSTA PRIVADA']},{}],
   ['text_production',{expected:null,criteria:['CRITÉRIO PRIVADO'],space:{kind:'box',amount:4}},{space:{kind:'box',amount:4}}]
 ];
 for(const [i,[kind,r,presentation]] of earlier.entries()){
   const item=id(10+i),question=fixture('Equações sintéticas de formato anterior');
   question.content.response={kind,...r};
   await commit(ctx,owner,'old2',item,question);
   const snapshot=await catalog(ctx,teacher,'old2','item',{id:item,revision:1});
   assert.equal(snapshot.status,200);assert.deepEqual(snapshot.body.item.presentation,presentation);
   legacyExtensions.push({item,snapshot,events:await dbRows(ctx,'qed_events',item),versions:await dbRows(ctx,'qac_versions',item)});
 }
 const numericBefore=await catalog(ctx,teacher,'old2','item',{id:previous,revision:1});
 assert.equal(numericBefore.status,200);
 assert.equal((await catalog(ctx,teacher,'old2','search')).status,200);
 // New implementation cannot publish unsupported kinds under the previous D1 guard.
 const blocked=await editor(ctx,owner,2,'create',cmd(id(3),0,{question:block('ordering')}));
 assert.equal(blocked.status,503);
 assert.deepEqual(await dbRows(ctx,'qed_events',id(3)),[]);
 await ctx.upgrade();
 assert.deepEqual(await Promise.all([dbRows(ctx,'qed_events',classic),dbRows(ctx,'qed_events',previous),dbRows(ctx,'qed_events',pending),
   dbRows(ctx,'qac_versions',classic),dbRows(ctx,'qac_versions',previous)]),before);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:previous,revision:1}),numericBefore);
 for(const {item,snapshot,events,versions} of legacyExtensions){
   assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:item,revision:1}),snapshot);
   assert.deepEqual(await dbRows(ctx,'qed_events',item),events);
   assert.deepEqual(await dbRows(ctx,'qac_versions',item),versions);
 }
 assert.deepEqual(await editor(ctx,owner,2,'publish',previousReceipt.pub),previousReceipt.published);
 assert.deepEqual(await compose(ctx,teacher,'save',save),saved);
 assert.equal((await editor(ctx,owner,1,'publish',cmd(pending,2))).body.receipt?.action,'publish');
 assert.equal((await catalog(ctx,teacher,2,'item',{id:pending,revision:1})).body.item.kind,'discursive');
 const known=await catalog(ctx,teacher,2,'search',{limit:2});
 const expected=['q-009',classic];assert.deepEqual(known.body.items.map(x=>x.id),expected);
 const installed=[];
 for(const [i,kind] of RESPONSE_PRIMITIVES.entries()){
   const item=id(i+6),q=block(kind);
   const invalid=structuredClone(q),response=invalid.content.response;
   if(kind==='multiple_answers')response.correct=['candidate:0','candidate:0'];
   if(kind==='ordering')response.correct=['candidate:0','candidate:2'];
   if(kind==='matching')response.pairs[0][1]='missing';
   if(kind==='blanks')response.fields[0].accepted=[];
   await fail(editor(ctx,owner,2,'create',cmd(item,0,{question:invalid})),400,'invalid_editorial_question');
   const draft=cmd(item,0,{question:q});
   assert.equal((await editor(ctx,owner,2,'create',draft)).status,200);
   await fail(catalog(ctx,teacher,2,'item',{id:item,revision:1}),404,'item_not_found');
   if(kind==='ordering'){
     const different=structuredClone(q);different.content.response.correct=['candidate:0','candidate:1','candidate:2'];
     const unrelated=await witness(ctx,different,item,1);
     await fail(editor(ctx,owner,2,'review',cmd(item,1,{witnessId:unrelated})),409,'editor_rights_or_pointer_unverified');
   }
   const proof=await witness(ctx,q,item,1);
   assert.equal((await editor(ctx,owner,2,'review',cmd(item,1,{witnessId:proof}))).status,200);
   const apply=await editor(ctx,owner,2,'publish',cmd(item,2));assert.equal(apply.status,200);
   const publicView=await catalog(ctx,teacher,2,'item',{id:item,revision:1});
   assert.equal(publicView.status,200);assert.equal(publicView.body.item.kind,kind);
   const publicOptions=xs=>xs.map(({id,body})=>({id,body}));
   const r=q.content.response;
   const shape=kind==='blanks'?{fields:r.fields.map(({id,label})=>({id,label}))}:kind==='matching'?{left:publicOptions(r.left),right:publicOptions(r.right)}:{options:publicOptions(r.options)};
   assert.deepEqual(publicView.body.item.presentation,shape);
   assert.doesNotMatch(JSON.stringify(publicView.body),/correct|accepted|selections|pairs|fixed|PRIVADO|resolution|witness|sources|Termo sintético/i);
   await fail(catalog(ctx,teacher,1,'item',{id:item,revision:1}),404,'item_not_found');
   const suggested={...pin,questionId:item,slotId:randomUUID()};
   await fail(compose(ctx,teacher,'save',{...save,requestId:randomUUID(),expectedVersion:2,slots:[pin,suggested]}),409,'inactive_reference');
   installed.push(item);
 }
 await fail(catalog(ctx,teacher,2,'search',{limit:2,cursor:known.body.cursor}),409,'catalog_cursor_context_changed');
 const sliced=await catalog(ctx,teacher,1,'search',{limit:2});
 assert.deepEqual(sliced.body.items.map(x=>x.id),expected);
 const remaining=await catalog(ctx,teacher,1,'search',{limit:2,cursor:sliced.body.cursor});
 assert.deepEqual(remaining.body.items.map(x=>x.id),[pending]);assert.equal(remaining.body.cursor,null);
 const full=await catalog(ctx,teacher,2,'search',{limit:20,stage:'ef'});
 assert.deepEqual(full.body.items.map(x=>x.id),[...expected,previous,...installed,...legacyExtensions.map(x=>x.item),pending]);
 const kept=await getDraft(ctx,teacher,open.id);
 assert.equal(kept.body.draft.version,2);assert.deepEqual(kept.body.draft.slots,[{...pin,availability:'active'}]);
 const verdict=await editor(ctx,owner,2,'withdraw',cmd(installed.at(-1),3));assert.equal(verdict.body.receipt?.action,'withdraw');
 await fail(catalog(ctx,teacher,2,'item',{id:installed.at(-1),revision:1}),404,'item_not_found');
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:previous,revision:1}),numericBefore);
});
