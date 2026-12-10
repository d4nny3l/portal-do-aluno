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
import {prepareQuestion,digest} from './contract.mjs';
const apparent='https://qac-fixture.invalid', origin='https://catalog-gateway-fixture.invalid';
const secret=()=>randomBytes(32).toString('base64url');
async function context(t,{enable=true}={}){
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('./worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const composer=(await build({entryPoints:[path('../composer/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const catalog=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker={name:'editor',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:Object.values(scopeB).join('/'),...(enable?{QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
  script:"export default {fetch(request, env) { const p=new URL(request.url).pathname; return (p.startsWith('/questoes/v1/catalog/') ? env.CATALOG : p.startsWith('/questoes/v1/editor/') ? env.EDITOR : env.COMPOSER).fetch(request); }}",
  serviceBindings:{CATALOG:'catalog',EDITOR:'editor',COMPOSER:'composer'}},worker,{...worker,name:'catalog',script:catalog,bindings:{...worker.bindings,QUESTOES_READ_ONLY_ENABLED:'true'}},{...worker,name:'composer',script:composer,bindings:{...worker.bindings,QUESTOES_COMPOSER_ENABLED:'true'}},{
   name:'auth',script:readFileSync(path('../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
 }]});
 options.isolatedResourcePersistencePath=dir;options.resourcePersistencePath=dir;mf=new Miniflare(options);
 const db=await mf.getD1Database('QUESTOES_CATALOG_DB','editor');
 const sql=readFileSync(path('../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1);
 for(const stmt of sql)await db.exec(stmt.trim().replace(/\s+/gu,' '));
 await seedSyntheticCatalog(db);
 for(const stmt of readFileSync(path('../composer/0002_composer_drafts.sql'),'utf8').split('-- qcp:statement').slice(1))await db.exec(stmt.trim().replace(/\s+/gu,' '));
 for(const stmt of readFileSync(path('./0003_editorial_pilot.sql'),'utf8').split('-- qed:statement').slice(1))await db.prepare(stmt.trim()).run();
 const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'), storage=ns.get(ns.idFromName('salta-professor-sessions'));
 const token=async(subject)=>{
   const id=secret(),r=await storage.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({
     id,user:'synthetic-'+subject,expiresAt:Math.floor(Date.now()/1000)+1800
   })});
   assert.equal(r.status,204);return '__Host-salta_session='+id;
 };
 const run=async(route,cookie,args={},over={})=>{
   const url=new URL(apparent+'/questoes/v1'+route);
   for(const [k,v] of Object.entries(args))url.searchParams.set(k,String(v));
   if(over.duplicate)url.searchParams.append(over.duplicate,'ignored');
   const headers=new Headers({Origin:origin,'Content-Type':'application/json',...over.headers});if(cookie)headers.set('Cookie',cookie);
   const init={headers:Object.fromEntries(headers),method:over.method??(over.body?'POST':'GET'),...(over.body?{body:JSON.stringify(over.body)}:{})};
   const r=await mf.dispatchFetch(url,init);
   const raw=await r.text();
   assert.match(r.headers.get('Cache-Control')??'',/no-store/,'Unexpected workerd response: '+r.status+' '+raw.slice(0,250));assert.equal(r.headers.has('Access-Control-Allow-Origin'),false);
   assert.equal(r.headers.has('Set-Cookie'),false);return {status:r.status,body:JSON.parse(raw)};
 };
 return {db,token,run,logout:async cookie=>(await mf.getWorker('auth')).fetch('https://salta-auth/logout',{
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
const id=()=> 'qe-'+randomUUID();
const cmd=(id,expectedVersion,rest={})=>({id,expectedVersion,requestId:randomUUID(),...rest});
const edit=(ctx,who,op,body,scope=scopeB)=>ctx.run('/editor/'+op,who,scope,{body});
const view=(ctx,who,id,revision,scope=scopeB)=>ctx.run('/catalog/item',who,{...scope,id,revision});
const fail=async(p,status,error)=>assert.deepEqual(await p,{status,body:{error}});
const count=async ctx=>(await ctx.db.prepare('SELECT count(*) AS n FROM qed_events').first()).n;
const witness=async(ctx,question,id,revision,scope=scopeB)=>{
 const token=randomUUID(), q=prepareQuestion(question,id,revision).q;
 await ctx.db.prepare('INSERT INTO qed_witnesses VALUES(?,?,?,?,?,?,?,?)')
   .bind(token,...Object.values(scope),id,revision,await digest(q),'salta-synthetic-rights-fixture-v1').run();
 return token;
};
const publish=async(ctx,owner,item,question,version,revision)=>{
 const proof=await witness(ctx,question,item,revision);
 assert.equal((await edit(ctx,owner,'review',cmd(item,version,{witnessId:proof}))).body.receipt.action,'review');
 assert.equal((await edit(ctx,owner,'publish',cmd(item,version+1))).body.receipt.action,'publish');
};
test('actual Auth, one explicit scope, canonical private draft and independently bound rights witness',async t=>{
 const ctx=await context(t),off=await context(t,{enable:false});
 const [owner,teacher,student]=await Promise.all(['mapped-owner','teacher-b','student'].map(ctx.token));
 const item=id(),q=fixture(),create=cmd(item,0,{question:q});
 const disabled=await off.token('mapped-owner');
 await fail(edit(off,disabled,'create',create),503,'editor_disabled');
 assert.equal((await off.run('/catalog/search',disabled,scopeB)).status,200);
 await fail(edit(ctx,null,'create',create),401,'session_required');
 await fail(edit(ctx,teacher,'create',create),403,'editor_owner_required');
 await fail(edit(ctx,student,'create',create),403,'catalog_access_denied');
 await fail(edit(ctx,owner,'create',create,scopeA),403,'editor_scope_denied');
 const wrongTaxonomy=fixture();wrongTaxonomy.classifications[0].curriculum[0].code='EM13MAT101';
 await fail(edit(ctx,owner,'create',cmd(item,0,{question:wrongTaxonomy})),400,'invalid_editorial_question');
 assert.equal(await count(ctx),0);
 const first=await edit(ctx,owner,'create',create);
 assert.deepEqual(first,{status:200,body:{receipt:{id:item,version:1,action:'draft',revision:1,requestId:create.requestId}}});
 assert.deepEqual(await edit(ctx,owner,'create',create),first);
 await fail(edit(ctx,owner,'create',{...create,question:fixture('Outra questão sintética')}),409,'editor_request_conflict');
 await fail(view(ctx,teacher,item,1),404,'item_not_found');
 await fail(ctx.run('/editor/item',teacher,{...scopeB,id:item}),403,'editor_owner_required');
 assert.deepEqual((await ctx.run('/editor/item',owner,{...scopeB,id:item})).body.question.content.response.correct,['opt-0']);
 await fail(edit(ctx,owner,'publish',cmd(item,1)),409,'editor_transition_denied');
 const wrong=await witness(ctx,fixture('Atestação para outra versão'),item,1);
 await fail(edit(ctx,owner,'review',cmd(item,1,{witnessId:wrong})),409,'editor_rights_or_pointer_unverified');
 const proof=await witness(ctx,q,item,1);
 assert.equal((await edit(ctx,owner,'review',cmd(item,1,{witnessId:proof}))).body.receipt.action,'review');
 await fail(view(ctx,teacher,item,1),404,'item_not_found');
 const request=cmd(item,2), published=await edit(ctx,owner,'publish',request);
 assert.deepEqual(published.body.receipt,{id:item,version:3,action:'publish',revision:1,requestId:request.requestId});
 assert.deepEqual(await edit(ctx,owner,'publish',request),published);
 assert.equal(await count(ctx),3);
 const available=await view(ctx,teacher,item,1);assert.equal(available.status,200);
 assert.equal(available.body.item.kind,'multiple_choice');
 assert.doesNotMatch(JSON.stringify(available.body),/correct|resolução privada|rights|witness|sources|Termo sintético/i);
 const searched=await ctx.run('/catalog/search',teacher,{...scopeB,q:'sintéticas de revisão',id:item});
 assert.deepEqual(searched.body.items.map(x=>x.id),[item]);
 await fail(view(ctx,teacher,item,1,scopeA),403,'scope_denied');
 assert.equal((await ctx.logout(owner)).status,200);
 await fail(edit(ctx,owner,'withdraw',cmd(item,3)),401,'session_required');
});
test('real D1 editor and composer share only exact published pins; revisions/withdrawal and atomic failure',async t=>{
 const ctx=await context(t),owner=await ctx.token('mapped-owner'),teacher=await ctx.token('teacher-b'), item=id();
 const q=fixture(), next=fixture('Equações sintéticas discursivas','discursive'), after=fixture('Equações sintéticas em preparação');
 assert.equal((await edit(ctx,owner,'create',cmd(item,0,{question:q}))).status,200);
 await publish(ctx,owner,item,q,1,1);
 const draft=randomUUID(), draftBody={id:draft,requestId:randomUUID(),expectedVersion:0,title:'Rascunho sintético',slots:[]};
 assert.equal((await ctx.run('/composer/create',teacher,scopeB,{body:draftBody})).status,200);
 const pin={slotId:randomUUID(),questionId:item,revision:1,pointsMills:2500};
 assert.equal((await ctx.run('/composer/save',teacher,scopeB,{body:{...draftBody,requestId:randomUUID(),expectedVersion:1,slots:[pin]}})).status,200);
 const reconcile=async()=> (await ctx.run('/composer/draft',teacher,{...scopeB,id:draft})).body.draft.slots[0];
 assert.deepEqual(await reconcile(),{...pin,availability:'active'});
 assert.equal((await edit(ctx,owner,'revise',cmd(item,3,{question:next}))).body.receipt.revision,2);
 assert.equal((await view(ctx,teacher,item,1)).status,200);
 await fail(view(ctx,teacher,item,2),404,'item_not_found');
 await publish(ctx,owner,item,next,4,2);
 assert.deepEqual(await reconcile(),{...pin,availability:'unavailable'});
 const newView=await view(ctx,teacher,item,2);assert.equal(newView.body.item.kind,'discursive');
 assert.doesNotMatch(JSON.stringify(newView.body),/critério privado|expected|criteria|resolution|origem/i);
 await fail(view(ctx,teacher,item,1),404,'item_not_found');
 assert.equal((await edit(ctx,owner,'revise',cmd(item,6,{question:after}))).status,200);
 const withdraw=await edit(ctx,owner,'withdraw',cmd(item,7));assert.equal(withdraw.body.receipt.revision,2);
 await fail(view(ctx,teacher,item,2),404,'item_not_found');
 assert.deepEqual(await reconcile(),{...pin,availability:'unavailable'});
 assert.equal((await ctx.db.prepare('SELECT count(*) AS n FROM qac_versions WHERE id=?').bind(item).first()).n,2);
 const block=id(), restricted=fixture();
 restricted.sources[0].rights={status:'restricted',license:null,evidence:null,attribution:null,reproduction:false,adaptation:false};
 assert.equal((await edit(ctx,owner,'create',cmd(block,0,{question:restricted}))).status,200);
 const before=await count(ctx);
 await fail(edit(ctx,owner,'review',cmd(block,1,{witnessId:randomUUID()})),409,'publication_blocked');
 assert.equal(await count(ctx),before);
 await fail(view(ctx,teacher,block,1),404,'item_not_found');
 const atomic=id(), witnessId=await witness(ctx,q,atomic,1);
 assert.equal((await edit(ctx,owner,'create',cmd(atomic,0,{question:q}))).status,200);
 assert.equal((await edit(ctx,owner,'review',cmd(atomic,1,{witnessId}))).status,200);
 const pending=await count(ctx);
 // Ordinary migration constraint failure: a staged test schema vetoes the publication row; the D1 batch must leave no receipt or projection.
 await ctx.db.exec("CREATE TRIGGER synthetic_publish_refused BEFORE INSERT ON qac_versions WHEN NEW.id='"+atomic+"' BEGIN SELECT RAISE(ABORT,'synthetic constraint'); END;");
 await fail(edit(ctx,owner,'publish',cmd(atomic,2)),503,'editor_unavailable');
 assert.equal(await count(ctx),pending);
 assert.equal((await ctx.db.prepare('SELECT count(*) AS n FROM qac_versions WHERE id=?').bind(atomic).first()).n,0);
 await fail(view(ctx,teacher,atomic,1),404,'item_not_found');
});
