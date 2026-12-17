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
 const legacy=process.env.SALTA_QUESTOES_PREDECESSOR_207_TREE;if(!legacy)throw Error('Exact predecessor tree is required.');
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
 },installPrimitives:async()=>{
  const statements=readFileSync(path('./0005_add_response_primitives.sql'),'utf8').split('-- qfmt:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },upgrade:async()=>{
  const statements=readFileSync(path('./0006_structured_wrappers.sql'),'utf8').split('-- qfmt:statement').slice(1);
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
const questionText=fixture('Equações sintéticas com interpretação');
questionText.content.interpretation=[...text('Texto-base preservado em ordem.'),{kind:'math',syntax:'plain',value:'x < 5'}];
const group=fixture('Equações sintéticas com subitens');
group.content={stem:text('Responda aos subitens na ordem proposta.'),children:[
 {id:'sub-b',stem:text('Segunda letra cadastrada, primeira na apresentação.'),
  response:{kind:'numeric',value:'81127.91',tolerance:'0.39',unit:null}},
 {id:'sub-a',stem:text('Compare a notação.'),interpretation:[{kind:'math',syntax:'plain',value:'4 ≥ x'},{kind:'text',value:'Considere a relação.'}],
  response:{kind:'multiple_answers',options:['Vinte','Dez','Trinta'].map((x,i)=>({id:'a'+i,body:text(x)})),correct:['a2','a0']}},
 {id:'sub-c',stem:text('Justifique a resposta.'),response:{kind:'discursive',expected:null,criteria:['CRITÉRIO PRIVADO'],space:{kind:'lines',amount:6}}}
]};
async function approved(ctx,owner,lane,item,q){
 const newOne=await editor(ctx,owner,lane,'create',cmd(item,0,{question:q}));
 assert.equal(newOne.status,200,JSON.stringify(newOne));
 const checked=await editor(ctx,owner,lane,'review',cmd(item,1,{witnessId:await witness(ctx,q,item,1)}));
 assert.equal(checked.body.receipt?.action,'review',JSON.stringify(checked));
 const pub=cmd(item,2),published=await editor(ctx,owner,lane,'publish',pub);
 assert.equal(published.body.receipt?.action,'publish',JSON.stringify(published));
 return {pub,published};
}
test('exact populated #207 upgrade: wrappers remain named v2 with immutable canonical order, authority and rights',async t=>{
 const ctx=await context(t);await ctx.installPredecessor();await ctx.installPrimitives();
 const owner=await ctx.token('mapped-owner'),teacher=await ctx.token('teacher-b'), classic=id(1),oldItem=id(2),pending=id(30);
 const legacy=fixture(),primitive=fixture('Questão sintética de lacuna');
 primitive.content.response={kind:'blanks',fields:[{id:'lac-1',label:'Lacuna um',accepted:['VALOR PRIVADO']}]};
 const old=await approved(ctx,owner,'old',classic,legacy),v2=await approved(ctx,owner,'old2',oldItem,primitive);
 assert.equal((await editor(ctx,owner,'old2','create',cmd(pending,0,{question:primitive}))).status,200);
 assert.equal((await editor(ctx,owner,'old2','review',cmd(pending,1,{witnessId:await witness(ctx,primitive,pending,1)}))).status,200);
 const savedRows=await Promise.all([dbRows(ctx,'qed_events',classic),dbRows(ctx,'qed_events',oldItem),dbRows(ctx,'qed_events',pending),
   dbRows(ctx,'qac_versions',classic),dbRows(ctx,'qac_versions',oldItem)]);
 const viewBefore=await catalog(ctx,teacher,'old2','item',{id:oldItem,revision:1});
 assert.equal(viewBefore.status,200);
 await fail(editor(ctx,owner,'old','create',cmd(id(4),0,{question:questionText})),400,'invalid_editorial_question');
 await fail(editor(ctx,owner,'old2','create',cmd(id(4),0,{question:questionText})),400,'invalid_editorial_question');
 const blocked=await editor(ctx,owner,2,'create',cmd(id(4),0,{question:questionText}));
 assert.equal(blocked.status,503);
 assert.deepEqual(await dbRows(ctx,'qed_events',id(4)),[]);
 const draft={id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Rascunho legado sintético',slots:[]};
 assert.equal((await compose(ctx,teacher,'create',draft)).status,200);
 const pinned={slotId:randomUUID(),questionId:classic,revision:1,pointsMills:1700};
 const saved={...draft,requestId:randomUUID(),expectedVersion:1,slots:[pinned]};
 const savedReceipt=await compose(ctx,teacher,'save',saved);assert.equal(savedReceipt.status,200);
 await ctx.upgrade();
 assert.deepEqual(await Promise.all([dbRows(ctx,'qed_events',classic),dbRows(ctx,'qed_events',oldItem),dbRows(ctx,'qed_events',pending),
   dbRows(ctx,'qac_versions',classic),dbRows(ctx,'qac_versions',oldItem)]),savedRows);
 assert.deepEqual(await editor(ctx,owner,1,'publish',old.pub),old.published);
 assert.deepEqual(await editor(ctx,owner,2,'publish',v2.pub),v2.published);
 assert.deepEqual(await compose(ctx,teacher,'save',saved),savedReceipt);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:oldItem,revision:1}),viewBefore);
 assert.equal((await editor(ctx,owner,2,'publish',cmd(pending,2))).body.receipt?.action,'publish');
 for(const [item,q] of [[id(4),questionText],[id(6),group]]){
   await fail(editor(ctx,teacher,2,'create',cmd(item,0,{question:q})),403,'editor_owner_required');
   await approved(ctx,owner,2,item,q);
   const read=await catalog(ctx,teacher,2,'item',{id:item,revision:1});assert.equal(read.status,200,JSON.stringify(read));
   const visible=read.body.item;
   assert.equal(visible.kind,'structured_question');assert.deepEqual(visible.stem,q.content.stem);
   if(item===id(4)){
     assert.deepEqual(visible.presentation,{form:'root_response',wrappers:['text_interpretation'],interpretation:q.content.interpretation,
       response:{kind:'multiple_choice',presentation:{options:q.content.response.options.map(({id,body})=>({id,body}))}}});
   }else{
     assert.deepEqual(visible.presentation,{form:'ordered_items',wrappers:['text_interpretation','items'],items:q.content.children.map(({id,stem,interpretation,response})=>({
       id,stem,...(interpretation?{interpretation}:{}),response:{kind:response.kind,presentation:response.kind==='numeric'?{}:
         response.kind==='discursive'?{space:response.space}:{options:response.options.map(({id,body})=>({id,body}))}}
     }))});
   }
   assert.doesNotMatch(JSON.stringify(visible),/correct|accepted|criteria|expected|PRIVADO|81127|tolerance|rights|sources|witness/i);
   await fail(catalog(ctx,teacher,1,'item',{id:item,revision:1}),404,'item_not_found');
   const contrary={...pinned,slotId:randomUUID(),questionId:item};
   await fail(compose(ctx,teacher,'save',{...saved,requestId:randomUUID(),expectedVersion:2,slots:[pinned,contrary]}),409,'inactive_reference');
 }
 const slice=await catalog(ctx,teacher,1,'search',{limit:2});assert.deepEqual(slice.body.items.map(x=>x.id),['q-009',classic]);assert.equal(slice.body.cursor,null);
 const many=await catalog(ctx,teacher,2,'search',{limit:20});
 assert.deepEqual(many.body.items.map(x=>x.id),['q-009',classic,oldItem,id(4),id(6),pending]);
 assert.deepEqual((await getDraft(ctx,teacher,draft.id)).body.draft.slots,[{...pinned,availability:'active'}]);
 assert.equal((await editor(ctx,owner,2,'withdraw',cmd(id(6),3))).body.receipt?.action,'withdraw');
 await fail(catalog(ctx,teacher,2,'item',{id:id(6),revision:1}),404,'item_not_found');
});
test('canonical XOR, no nested group, missing stimulus schema fails closed, exact structured witness and SQL matching order',async t=>{
 const ctx=await context(t);await ctx.installPredecessor();await ctx.installPrimitives();await ctx.upgrade();
 const owner=await ctx.token('mapped-owner'),item=id(8);
 const mixed=structuredClone(group);mixed.content.response=questionText.content.response;
 const nested=structuredClone(group);nested.content.children[0].children=[structuredClone(group.content.children[1])];
 const floating=structuredClone(group);floating.content.children[0].stimulus={id:'stimulus-fixture',revision:1};
 const rootRef=structuredClone(questionText);rootRef.content.stimulus={id:'stimulus-fixture',revision:1};
 const media=structuredClone(questionText);media.content.interpretation.push({kind:'image',assetId:'unavailable',sha256:'0'.repeat(64),alt:'Imagem de teste'});
 // Stimulus references are now valid structure (migration 0007), unlike 0006.
 // The historical rejection remains tested on the exact #208 archive.
 for(const q of [mixed,nested,media])await fail(editor(ctx,owner,2,'create',cmd(item,0,{question:q})),400,'invalid_editorial_question');
 const before=await count(ctx);
 for(const q of [floating,rootRef])await fail(editor(ctx,owner,2,'create',cmd(item,0,{question:q})),503,'editor_unavailable');
 assert.equal(await count(ctx),before,'No editorial event may be appended without the stimulus schema');
 const started=await editor(ctx,owner,2,'create',cmd(item,0,{question:group}));assert.equal(started.status,200);
 const changed=structuredClone(group);changed.content.children.reverse();
 await fail(editor(ctx,owner,2,'review',cmd(item,1,{witnessId:await witness(ctx,changed,item,1)})),409,'editor_rights_or_pointer_unverified');
 const original=(await dbRows(ctx,'qed_events',item))[0];
 const projection=JSON.parse(original.projection),doc=JSON.parse(projection.publicDoc);doc.presentation.items.reverse();projection.publicDoc=JSON.stringify(doc);
 const row={...original,seq:2,request_id:randomUUID(),projection:JSON.stringify(projection)};
 const keys=Object.keys(row);
 await assert.rejects(ctx.db.prepare('INSERT INTO qed_events('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')').bind(...keys.map(k=>row[k])).run(),/structured wrapper projection mismatch/u);
 assert.deepEqual(await dbRows(ctx,'qed_events',item),[original]);
});
