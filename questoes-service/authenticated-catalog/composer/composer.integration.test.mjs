import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {seedSyntheticCatalog,scopeA,scopeA2,scopeB} from '../tests/synthetic.mjs';

const require=createRequire(new URL('../../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
const apparent='https://qac-fixture.invalid', origin='https://catalog-gateway-fixture.invalid';
const secret=()=>randomBytes(32).toString('base64url');
async function context(t,{enable=true}={}){
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('./worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const catalog=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker={name:'composer',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,...(enable?{QUESTOES_COMPOSER_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
  script:"export default {fetch(request, env) { return (new URL(request.url).pathname.startsWith('/questoes/v1/catalog/') ? env.CATALOG : env.COMPOSER).fetch(request); }}",
  serviceBindings:{CATALOG:'catalog',COMPOSER:'composer'}},worker,{...worker,name:'catalog',script:catalog,bindings:{...worker.bindings,QUESTOES_READ_ONLY_ENABLED:'true'}},{
   name:'auth',script:readFileSync(path('../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
 }]});
 options.isolatedResourcePersistencePath=dir;options.resourcePersistencePath=dir;mf=new Miniflare(options);
 const db=await mf.getD1Database('QUESTOES_CATALOG_DB','composer');
 const sql=readFileSync(path('../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1);
 for(const stmt of sql)await db.exec(stmt.trim().replace(/\s+/gu,' '));
 await seedSyntheticCatalog(db);
 for(const stmt of readFileSync(path('./0002_composer_drafts.sql'),'utf8').split('-- qcp:statement').slice(1))await db.exec(stmt.trim().replace(/\s+/gu,' '));
 const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'), storage=ns.get(ns.idFromName('salta-professor-sessions'));
 const token=async(subject)=>{
   const id=secret(),r=await storage.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({
     id,user:'synthetic-'+subject,expiresAt:Math.floor(Date.now()/1000)+1800
   })});
   assert.equal(r.status,204);return '__Host-salta_session='+id;
 };
 const run=async(route,cookie,args={},over={})=>{
   const url=new URL(apparent+'/questoes/v1/composer'+route);
   for(const [k,v] of Object.entries(args))url.searchParams.set(k,String(v));
   if(over.duplicate)url.searchParams.append(over.duplicate,'ignored');
   const headers=new Headers({Origin:origin,'Content-Type':'application/json',...over.headers});if(cookie)headers.set('Cookie',cookie);
   const init={headers:Object.fromEntries(headers),method:over.method??(over.body?'POST':'GET'),...(over.body?{body:JSON.stringify(over.body)}:{})};
   const r=await mf.dispatchFetch(url,init);
   const raw=await r.text();
   assert.match(r.headers.get('Cache-Control')??'',/no-store/,'Unexpected workerd response: '+r.status+' '+raw.slice(0,250));assert.equal(r.headers.has('Access-Control-Allow-Origin'),false);
   assert.equal(r.headers.has('Set-Cookie'),false);return {status:r.status,body:JSON.parse(raw)};
 };
 return {db,token,run,catalog:async cookie=>{const u=new URL(apparent+'/questoes/v1/catalog/search');for(const [k,v] of Object.entries(scopeA))u.searchParams.set(k,v);return mf.dispatchFetch(u,{headers:{Origin:origin,Cookie:cookie}});},logout:async cookie=>(await mf.getWorker('auth')).fetch('https://salta-auth/logout',{
   method:'POST',headers:{Cookie:cookie}
 })};
}

const fail=async (p,status,error)=>assert.deepEqual(await p,{status,body:{error}});
const slot=(questionId,revision,pointsMills=2000)=>({slotId:randomUUID(),questionId,revision,pointsMills});
const open=(title='Avaliação de equações')=>({id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title,slots:[]});
const send=(ctx,path,who,cmd,scope=scopeA)=>ctx.run(path,who,scope,{body:cmd});
const read=(ctx,who,id,scope=scopeA)=>ctx.run('/draft',who,{...scope,id});
const count=async ctx=>(await ctx.db.prepare('SELECT COUNT(*) AS n FROM qcp_commits').first()).n;
test('native SALTA Auth + actual D1: teacher-owned exact scope, persistence, receipts, isolated off switch',async t=>{
 const ctx=await context(t), off=await context(t,{enable:false});
 const [a,b,owner,student]=await Promise.all(['teacher-a','teacher-b','mapped-owner','student'].map(ctx.token));
 const req=open(),aOff=await off.token('teacher-a');
 await fail(send(off,'/create',aOff,req),503,'composer_disabled');
 assert.equal(await count(off),0);
 const unaffected=await off.catalog(aOff);assert.equal(unaffected.status,200,await unaffected.clone().text());
 assert.equal((await unaffected.json()).items[0].id,'q-001');
 await fail(send(ctx,'/create',null,req),401,'session_required');
 await fail(send(ctx,'/create',student,req),403,'catalog_access_denied');
 await fail(send(ctx,'/create',owner,req,scopeB),403,'teacher_required');
 await fail(send(ctx,'/create',b,req),403,'scope_denied');
 await ctx.db.prepare(`INSERT INTO qac_grants SELECT 'fixture-teacher-b',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-a' AND class_id=?`).bind(scopeA.classId).run();
 const receipt=(await send(ctx,'/create',a,req)).body.receipt;assert.deepEqual(receipt,{id:req.id,version:1,requestId:req.requestId});
 assert.deepEqual((await send(ctx,'/create',a,req)).body.receipt,receipt);
 await fail(send(ctx,'/create',a,{...req,title:'Outro conteúdo'}),409,'request_conflict');
 await fail(read(ctx,b,req.id),404,'draft_not_found');
 await fail(read(ctx,a,req.id,scopeA2),404,'draft_not_found');
 const v1={...req,requestId:randomUUID(),expectedVersion:1,slots:[slot('q-001',2),slot('q-002',1,2250)]};
 await fail(send(ctx,'/save',b,v1),404,'draft_not_found');
 assert.equal((await send(ctx,'/save',a,v1)).body.receipt.version,2);
 const newSession=await ctx.token('teacher-a');assert.equal((await read(ctx,newSession,req.id)).body.draft.version,2);
 assert.deepEqual((await read(ctx,newSession,req.id)).body.draft.slots,v1.slots.map(s=>({...s,availability:'active'})));
 assert.equal(await count(ctx),2);
 assert.equal((await ctx.logout(a)).status,200);
 await fail(read(ctx,a,req.id),401,'session_required');
 await ctx.db.prepare("UPDATE qac_grants SET enabled=0,epoch=epoch+1 WHERE principal_id='fixture-teacher-a' AND class_id=?").bind(scopeA.classId).run();
 await fail(read(ctx,newSession,req.id),403,'scope_denied');
});
test('real D1 revision CAS, concurrent conflicts, bounded score, exact active attachments and immutable receipts',async t=>{
 const ctx=await context(t),a=await ctx.token('teacher-a'),start=open();
 assert.equal((await send(ctx,'/create',a,start)).status,200);
 const cmd=(slots)=>({...start,expectedVersion:1,requestId:randomUUID(),slots});
 for(const [slots,err,status] of [
  [[slot('q-001',1)],'inactive_reference',409],[[slot('q-009',1)],'inactive_reference',409],
  [[slot('q-003',1)],'inactive_reference',409],[[slot('q-001',2,1000001)],'invalid_slot',400],
  [[slot('q-001',2,1.5)],'invalid_slot',400], [Array.from({length:25},()=>slot('q-001',2)),'invalid_draft',400]
 ])await fail(send(ctx,'/save',a,cmd(slots)),status,err);
 assert.equal(await count(ctx),1);
 const race=[cmd([slot('q-001',2)]),cmd([slot('q-002',1)])];
 const responses=await Promise.all(race.map(c=>send(ctx,'/save',a,c)));
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const index=responses.findIndex(r=>r.status===200), committed=race[index]; assert.equal(responses[1-index].body.error,'version_conflict');
 assert.deepEqual(await send(ctx,'/save',a,committed),responses[index]);
 assert.equal(await count(ctx),2);
 await ctx.db.prepare("UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id=?")
  .bind(...Object.values(scopeA),committed.slots[0].questionId).run();
 assert.deepEqual((await read(ctx,a,start.id)).body.draft.slots,committed.slots.map(s=>({...s,availability:'unavailable'})));
 assert.deepEqual(await send(ctx,'/save',a,committed),responses[index]);
 await fail(send(ctx,'/save',a,{...committed,expectedVersion:2,requestId:randomUUID()}),409,'inactive_reference');
 const removed={...committed,expectedVersion:2,requestId:randomUUID(),slots:[]};
 assert.equal((await send(ctx,'/save',a,removed)).body.receipt.version,3);
 assert.equal(await count(ctx),3);
 for(let i=1;i<100;i++)assert.equal((await send(ctx,'/create',a,open())).status,200);
 await fail(send(ctx,'/create',a,open()),409,'draft_capacity');
 assert.equal(await count(ctx),102);
 assert.doesNotMatch(JSON.stringify(await read(ctx,a,start.id)),/gabarito|answer|rubrica|resolution|public_doc/i);
});

test('reopen distinguishes exact replaced/withdrawn pins from a neighbor, then supports intentional removal',async t=>{
 const ctx=await context(t), a=await ctx.token('teacher-a'), req=open(), scope=Object.values(scopeA);
 assert.equal((await send(ctx,'/create',a,req)).status,200);
 const slots=[slot('q-001',2),slot('q-002',1),slot('q-005',1)];
 const command={...req,expectedVersion:1,requestId:randomUUID(),slots};
 const original=await send(ctx,'/save',a,command);assert.equal(original.status,200);
 await ctx.db.prepare(`INSERT INTO qac_versions SELECT institution_id,class_id,period_id,id,3,title,stage,topic,difficulty,bncc,public_doc
  FROM qac_versions WHERE institution_id=? AND class_id=? AND period_id=? AND id='q-001' AND revision=2`).bind(...scope).run();
 await ctx.db.prepare(`UPDATE qac_live SET revision=3 WHERE institution_id=? AND class_id=? AND period_id=? AND id='q-001'`).bind(...scope).run();
 await ctx.db.prepare(`UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id='q-002'`).bind(...scope).run();
 const reopen=await read(ctx,a,req.id);assert.equal(reopen.status,200);
 assert.deepEqual(reopen.body.draft.slots,slots.map((s,i)=>({...s,availability:i===2?'active':'unavailable'})));
 assert.deepEqual(await send(ctx,'/save',a,command),original);
 const next={...command,expectedVersion:2,requestId:randomUUID(),slots:[slots[2]]};
 assert.equal((await send(ctx,'/save',a,next)).body.receipt.version,3);
 assert.deepEqual((await read(ctx,a,req.id)).body.draft.slots,[{...slots[2],availability:'active'}]);
});
