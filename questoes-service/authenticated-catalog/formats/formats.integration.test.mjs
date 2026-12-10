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
 const legacy=process.env.SALTA_QUESTOES_LEGACY_TREE;if(!legacy)throw Error('Exact predecessor tree is required.');
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('../editor/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const composer=(await build({entryPoints:[path('../composer/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const catalog=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const compile=async file=>(await build({entryPoints:[file],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const old=Object.fromEntries(await Promise.all(Object.entries({editor:'editor/worker.mjs',catalog:'worker.mjs',composer:'composer/worker.mjs'}).map(async ([s,x])=>[s,await compile(join(legacy,'questoes-service/authenticated-catalog',x))])));
 const [editorV2,catalogV2]=await Promise.all([compile(path('./editor-worker.mjs')),compile(path('./catalog-worker.mjs'))]);
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker={name:'editor',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:Object.values(scopeB).join('/'),QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true',QUESTOES_COMPOSER_ENABLED:'true',QUESTOES_READ_ONLY_ENABLED:'true',...(enable?{QUESTOES_FORMATS_EDITOR_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
  script:"export default {fetch(request, env) { const u=new URL(request.url), p=u.pathname; if(p.startsWith('/legacy/')) { u.pathname=p.slice(7); const legacy=p.startsWith('/legacy/questoes/v1/catalog/') ? env.OLD_CATALOG : p.startsWith('/legacy/questoes/v1/editor/') ? env.OLD_EDITOR : env.OLD_COMPOSER; return legacy.fetch(new Request(u,request)); } return (p.startsWith('/questoes/v2/catalog/') || p.startsWith('/questoes/v2/session') ? env.CATALOG_V2 : p.startsWith('/questoes/v2/editor/') ? env.EDITOR_V2 : p.startsWith('/questoes/v1/catalog/') ? env.CATALOG : p.startsWith('/questoes/v1/editor/') ? env.EDITOR : env.COMPOSER).fetch(request); }}",
  serviceBindings:{CATALOG:'catalog',EDITOR:'editor',COMPOSER:'composer',CATALOG_V2:'catalog-v2',EDITOR_V2:'editor-v2',OLD_CATALOG:'old-catalog',OLD_EDITOR:'old-editor',OLD_COMPOSER:'old-composer'}},worker,{...worker,name:'catalog',script:catalog,bindings:{...worker.bindings,QUESTOES_READ_ONLY_ENABLED:'true'}},{...worker,name:'composer',script:composer,bindings:{...worker.bindings,QUESTOES_COMPOSER_ENABLED:'true'}},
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
 return {db,token,run,upgrade:async()=>{
  for(const stmt of readFileSync(path('./0004_projection_families.sql'),'utf8').split('-- qfmt:statement').slice(1))await db.prepare(stmt.trim()).run();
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

const route=(ctx,who,lane,op,command)=>ctx.run((lane==='old'?'/legacy':'')+'/questoes/v'+(lane==='v2'?2:1)+'/editor/'+op,who,scopeB,{body:command});
const list=(ctx,who,v,extra={})=>ctx.run('/questoes/v'+v+'/catalog/search',who,{...scopeB,...extra});
const detail=(ctx,who,v,item,revision)=>ctx.run('/questoes/v'+v+'/catalog/item',who,{...scopeB,id:item,revision});
const rows=(ctx,table,key)=>ctx.db.prepare('SELECT * FROM '+table+' WHERE '+(table==='qed_events'?'item_id':'id')+'=? ORDER BY '+(table==='qed_events'?'seq':'revision')).bind(key).all().then(r=>r.results);
const ext=kind=>{
 const q=fixture('Equações sintéticas formato '+kind.replaceAll('_',' '));
 const shapes={right_wrong:{answer:false},true_false:{answer:true},short_text:{accepted:['VALOR PRIVADO SINTÉTICO']},
 numeric:{value:'98213.2',tolerance:'0.125',unit:'cm'},text_production:{expected:null,criteria:['CRITÉRIO PRIVADO SINTÉTICO'],space:{kind:'lines',amount:7}}};
 q.content.response={kind,...shapes[kind]};return q;
};
async function publishLane(ctx,owner,lane,item,question,version,revision){
 const proof=await witness(ctx,question,item,revision);
 assert.equal((await route(ctx,owner,lane,'review',cmd(item,version,{witnessId:proof}))).body.receipt?.action,'review');
 const packet=cmd(item,version+1);
 const res=await route(ctx,owner,lane,'publish',packet);
 assert.equal(res.body.receipt?.action,'publish',JSON.stringify(res));return {packet,res};
}
test('upgrade exact old catalog/editor/composer on the same populated D1; v1 visibility, v2 private fields and exact pins',async t=>{
 const ctx=await context(t),owner=await ctx.token('mapped-owner'),teacher=await ctx.token('teacher-b');
 const legacy=id(4),pending=id(42),q=fixture(),other=fixture('Equações sintéticas legado pendente','discursive');
 await fail(list(ctx,teacher,2),503,'formats_schema_required');
 assert.equal((await route(ctx,owner,'old','create',cmd(legacy,0,{question:q}))).status,200);
 const {packet:oldRequest,res:oldReceipt}=await publishLane(ctx,owner,'old',legacy,q,1,1);
 assert.equal((await route(ctx,owner,'old','create',cmd(pending,0,{question:other}))).status,200);
 assert.equal((await route(ctx,owner,'old','review',cmd(pending,1,{witnessId:await witness(ctx,other,pending,1)}))).status,200);
 const draft=randomUUID(), draftBody={id:draft,requestId:randomUUID(),expectedVersion:0,title:'Rascunho anterior ao upgrade',slots:[]};
 assert.equal((await ctx.run('/legacy/questoes/v1/composer/create',teacher,scopeB,{body:draftBody})).status,200);
 const pin={slotId:randomUUID(),questionId:legacy,revision:1,pointsMills:1250};
 const oldSave={...draftBody,requestId:randomUUID(),expectedVersion:1,slots:[pin]};
 const oldDraftReceipt=await ctx.run('/legacy/questoes/v1/composer/save',teacher,scopeB,{body:oldSave});
 assert.equal(oldDraftReceipt.status,200);
 const oldVersions=await rows(ctx,'qac_versions',legacy),oldEvents=await rows(ctx,'qed_events',legacy);
 const pendingEvents=await rows(ctx,'qed_events',pending);
 const before=await ctx.run('/legacy/questoes/v1/catalog/item',teacher,{...scopeB,id:legacy,revision:1});
 assert.equal(before.status,200);
 await ctx.upgrade();
 assert.deepEqual(await rows(ctx,'qac_versions',legacy),oldVersions);
 assert.deepEqual(await rows(ctx,'qed_events',legacy),oldEvents);
 assert.deepEqual(await rows(ctx,'qed_events',pending),pendingEvents);
 assert.deepEqual(await route(ctx,owner,'v1','publish',oldRequest),oldReceipt);
 assert.deepEqual(await ctx.run('/questoes/v1/composer/save',teacher,scopeB,{body:oldSave}),oldDraftReceipt);
 assert.deepEqual(await detail(ctx,teacher,1,legacy,1),before);
 assert.deepEqual(await detail(ctx,teacher,2,legacy,1),before);
 assert.equal((await route(ctx,owner,'v1','publish',cmd(pending,2))).body.receipt?.action,'publish');
 const cursorBefore=(await list(ctx,teacher,1,{limit:1})).body.cursor;
 assert(cursorBefore);
 let extended=[];
 // This fixture applies migration 0004 only. The additional primitives require 0005
 // and are tested separately in response-primitives.integration.test.mjs.
 const phaseFour=['right_wrong','true_false','short_text','numeric','text_production'];
 assert(phaseFour.every(kind=>EXTENDED.includes(kind)));
 for(let n=0;n<phaseFour.length;n++){
   const kind=phaseFour[n],item=id(n+10),question=ext(kind);
   const create=cmd(item,0,{question});
   const drafted=await route(ctx,owner,'v2','create',create);assert.equal(drafted.status,200,JSON.stringify(drafted));
   await fail(detail(ctx,teacher,2,item,1),404,'item_not_found');
   await fail(route(ctx,teacher,'v2','review',cmd(item,1,{witnessId:randomUUID()})),403,'editor_owner_required');
   const {packet}=await publishLane(ctx,owner,'v2',item,question,1,1);
   const visible=await detail(ctx,teacher,2,item,1);
   assert.equal(visible.status,200);assert.equal(visible.body.item.kind,kind);
   const known={right_wrong:{labels:['Certo','Errado']},true_false:{labels:['Verdadeiro','Falso']},short_text:{},numeric:{unit:'cm'},text_production:{space:{kind:'lines',amount:7}}};
   assert.deepEqual(visible.body.item.presentation,known[kind]);
   assert.doesNotMatch(JSON.stringify(visible.body),/accepted|tolerance|98213\.2|answer|criteria|expected|PRIVADO|resolução|witness|sources/i);
   await fail(detail(ctx,teacher,1,item,1),404,'item_not_found');
   await fail(ctx.run('/questoes/v1/editor/item',owner,{...scopeB,id:item}),404,'editor_item_not_found');
   await fail(route(ctx,owner,'v1','publish',packet),404,'editor_item_not_found');
   extended.push({item,create});
 }
 await fail(list(ctx,teacher,1,{limit:1,cursor:cursorBefore}),409,'catalog_cursor_context_changed');
 const page=await list(ctx,teacher,1,{limit:2,stage:'ef'});
 assert.deepEqual(page.body.items.map(x=>x.id),['q-009',legacy]);
 assert(page.body.cursor);
 const last=await list(ctx,teacher,1,{limit:2,stage:'ef',cursor:page.body.cursor});
 assert.deepEqual(last.body.items.map(x=>x.id),[pending]);assert.equal(last.body.cursor,null);
 await fail(list(ctx,teacher,2,{limit:2,stage:'ef',cursor:page.body.cursor}),409,'catalog_cursor_context_changed');
 const all=await list(ctx,teacher,2,{limit:20});
 assert.deepEqual(all.body.items.map(x=>x.id),['q-009',legacy,...extended.map(x=>x.item),pending]);
 for(const {item} of extended)assert.deepEqual((await list(ctx,teacher,1,{id:item})).body,{scope:scopeB,items:[],cursor:null});
 const inval={...pin,slotId:randomUUID(),questionId:extended[0].item};
 await fail(ctx.run('/questoes/v1/composer/save',teacher,scopeB,{body:{...oldSave,requestId:randomUUID(),expectedVersion:2,slots:[pin,inval]}}),409,'inactive_reference');
 const read=await ctx.run('/questoes/v1/composer/draft',teacher,{...scopeB,id:draft});
 assert.deepEqual(read.body.draft.slots,[{...pin,availability:'active'}]);assert.equal(read.body.draft.version,2);
 await fail(route(ctx,owner,'v2','revise',cmd(extended[0].item,3,{question:q})),409,'editor_format_family_conflict');
 await fail(route(ctx,owner,'v2','revise',cmd(legacy,3,{question:ext('true_false')})),409,'editor_format_family_conflict');
 const pulled=await route(ctx,owner,'v2','withdraw',cmd(extended[0].item,3));
 assert.equal(pulled.body.receipt?.action,'withdraw');await fail(detail(ctx,teacher,2,extended[0].item,1),404,'item_not_found');
 assert.deepEqual(await detail(ctx,teacher,1,legacy,1),before);
});
test('v2 switches default off and D1 rejects ordinary family mismatch independent of route policy',async t=>{
 const off=await context(t,{enable:false});await off.upgrade();
 const cookie=await off.token('mapped-owner');
 await fail(list(off,cookie,2),503,'formats_catalog_disabled');
 await fail(route(off,cookie,'v2','create',cmd(id(1),0,{question:ext('numeric')})),503,'formats_editor_disabled');
 assert.equal((await list(off,cookie,1)).status,200);
 const ctx=await context(t);await ctx.upgrade();
 const owner=await ctx.token('mapped-owner'),item=id(5);
 assert.equal((await route(ctx,owner,'v2','create',cmd(item,0,{question:ext('numeric')}))).status,200);
 const old=(await rows(ctx,'qed_events',item))[0];
 const newer=prepareQuestion(fixture(),item,2);
 const changed={...old,seq:2,revision:2,affected_revision:2,request_id:randomUUID(),question:JSON.stringify(newer.q),projection:newer.projection,terms:newer.terms};
 const names=Object.keys(changed);
 await assert.rejects(ctx.db.prepare('INSERT INTO qed_events('+names.join(',')+') VALUES('+names.map(()=>'?').join(',')+')').bind(...names.map(k=>changed[k])).run(),/immutable editorial projection family/u);
 assert.deepEqual(await rows(ctx,'qed_events',item),[old]);
 const altered=await witness(ctx,ext('short_text'),item,1);
 await fail(route(ctx,owner,'v2','review',cmd(item,1,{witnessId:altered})),409,'editor_rights_or_pointer_unverified');
});
