import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {capability} from '../authority.mjs';
import {seedSyntheticCatalog,scopeA,scopeA2,scopeB} from './synthetic.mjs';

const require=createRequire(new URL('../../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
const apparent='https://qac-fixture.invalid', origin='https://catalog-gateway-fixture.invalid';
const secret=()=>randomBytes(32).toString('base64url');
async function context(t){
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker=name=>({name,script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,...(name==='enabled'?{QUESTOES_READ_ONLY_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}});
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[worker('enabled'),worker('default-disabled'),{
   name:'auth',script:readFileSync(path('../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
 }]});
 options.isolatedResourcePersistencePath=dir;options.resourcePersistencePath=dir;mf=new Miniflare(options);
 const db=await mf.getD1Database('QUESTOES_CATALOG_DB','enabled');
 const sql=readFileSync(path('../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1);
 for(const stmt of sql)await db.exec(stmt.trim().replace(/\s+/gu,' '));
 await seedSyntheticCatalog(db);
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
   const headers=new Headers({Origin:origin,...over.headers});if(cookie)headers.set('Cookie',cookie);
   const init={headers:Object.fromEntries(headers),method:over.method??'GET'};
   const r=over.worker?await (await mf.getWorker(over.worker)).fetch(new Request(url,init)):
     await mf.dispatchFetch(url,init);
   const raw=await r.text();
   assert.match(r.headers.get('Cache-Control')??'',/no-store/,'Unexpected workerd response: '+r.status+' '+raw.slice(0,250));assert.equal(r.headers.has('Access-Control-Allow-Origin'),false);
   assert.equal(r.headers.has('Set-Cookie'),false);return {status:r.status,body:JSON.parse(raw)};
 };
 return {db,token,run,logout:async cookie=>(await mf.getWorker('auth')).fetch('https://salta-auth/logout',{
   method:'POST',headers:{Cookie:cookie,Origin:origin}
 })};
}
const missing=async (r,status,error)=>assert.deepEqual(await r,{status,body:{error}});
test('real SALTA Auth and D1 appoint explicit authority, disabled by default, exact scopes and no owner ambient scope',async t=>{
 const {db,token,run,logout}=await context(t);
 const [a,b,o,n,u,student,disabled]=await Promise.all(['teacher-a','teacher-b','mapped-owner','no-entitlement','unknown-owner-looking','student','disabled-teacher'].map(token));
 await missing(run('/session',a,{}, {worker:'default-disabled'}),503,'catalog_disabled');
 await missing(run('/session',null),401,'session_required');
 await missing(run('/session',a+'; '+a),401,'session_required');
 await missing(run('/session',a.replace('__Host-','')),401,'session_required');
 await missing(run('/session',a,{}, {headers:{Origin:'https://another.invalid'}}),403,'origin_denied');
 await missing(run('/session',a,{}, {method:'POST'}),405,'method_denied');
 assert.deepEqual((await run('/session',a)).body,{authenticated:true,capability,role:'teacher',hasGrant:true});
 assert.deepEqual((await run('/grants',a)).body.grants,[scopeA,scopeA2]);
 assert.deepEqual((await run('/grants',b)).body.grants,[scopeB]);
 assert.deepEqual((await run('/session',o)).body,{authenticated:true,capability,role:'owner',hasGrant:true});
 assert.deepEqual((await run('/grants',o)).body.grants,[scopeB]);
 assert.equal((await run('/session',n)).body.hasGrant,false);
 assert.deepEqual((await run('/grants',n)).body.grants,[]);
 for(const raw of [u,student,disabled])await missing(run('/session',raw,{}, {headers:{'X-Role':'owner'}}),403,'catalog_access_denied');
 for(const [raw,scope] of [[b,scopeA],[o,scopeA],[n,scopeA],[a,scopeB],[a,{...scopeA2,periodId:scopeA.periodId}]])
  await missing(run('/catalog/search',raw,scope),403,'scope_denied');
 assert.equal((await run('/catalog/search',a,scopeA2)).body.items[0].title,'Equações de outro período');
 assert.equal((await run('/catalog/search',o,scopeB)).body.items[0].id,'q-009');
 const granted=Object.values(scopeA);
 await db.prepare('UPDATE qac_grants SET enabled=0,epoch=epoch+1 WHERE principal_id=? AND institution_id=? AND class_id=? AND period_id=?')
   .bind('fixture-teacher-a',...granted).run();
 assert.deepEqual((await run('/grants',a)).body.grants,[scopeA2]);
 await missing(run('/catalog/item',a,{...scopeA,id:'q-001',revision:2}),403,'scope_denied');
 assert.equal((await logout(a)).status,200);
 await missing(run('/catalog/search',a,scopeA2),401,'session_required');
});
test('real async D1 active-only indexed search, pagination and pinned typed detail, disclosing no private content',async t=>{
 const {db,token,run}=await context(t);
 const a=await token('teacher-a'),sameTeacher=await token('teacher-a'),owner=await token('mapped-owner');
 const q={...scopeA,q:'equações',stage:'ef',topic:'equacoes',difficulty:'facil',bncc:'EF08MA07',limit:1};
 const first=(await run('/catalog/search',a,q)).body;
 assert.deepEqual(first.items.map(x=>[x.id,x.revision]),[['q-001',2]]);
 assert.match(first.cursor,/^[\w-]+\.[\w-]+$/u);
 const second=(await run('/catalog/search',a,{...q,cursor:first.cursor})).body;
 assert.deepEqual(second.items.map(x=>[x.id,x.revision]),[['q-002',1]]);assert.equal(second.cursor,null);
 await missing(run('/catalog/search',a,{...q,cursor:first.cursor+'x'}),400,'invalid_cursor');
 await missing(run('/catalog/search',sameTeacher,{...q,cursor:first.cursor}),409,'catalog_cursor_context_changed');
 await missing(run('/catalog/search',a,{...q,...scopeA2,cursor:first.cursor}),409,'catalog_cursor_context_changed');
 await missing(run('/catalog/search',a,{...q,difficulty:'media',cursor:first.cursor}),409,'catalog_cursor_context_changed');
 await missing(run('/catalog/search',owner,{...q,cursor:first.cursor}),403,'scope_denied');
 await missing(run('/catalog/search',a,{...q,answers:1}),400,'invalid_query');
 await missing(run('/catalog/search',a,q,{duplicate:'stage'}),400,'invalid_query');
 await missing(run('/catalog/search',a,{...q,limit:21}),400,'invalid_filter');
 const browse=(await run('/catalog/search',a,scopeA)).body;
 assert.deepEqual(browse.items.map(x=>x.id),['q-001','q-002','q-005']);
 assert.deepEqual((await run('/catalog/search',a,{...q,id:'q-002'})).body.items.map(x=>x.id),['q-002']);
 const good=await run('/catalog/item',a,{...scopeA,id:'q-001',revision:2});assert.equal(good.status,200);
 assert.equal(good.body.item.kind,'multiple_choice');
 assert.deepEqual(good.body.item.stem[1],{kind:'math',syntax:'plain',value:'x^2 + 4'});
 assert.equal(good.body.item.choices.length,4);
 assert.doesNotMatch(JSON.stringify([browse,good.body]),/answer|correct|gabarito|rubrica|resolution|data:image|public_doc/i);
 for(const [id,revision] of [['q-001',1],['q-003',1],['q-004',1],['q-009',1]])
   await missing(run('/catalog/item',a,{...scopeA,id,revision}),404,'item_not_found');
 await db.prepare('UPDATE qac_live SET state=? WHERE institution_id=? AND class_id=? AND period_id=? AND id=?')
   .bind('withdrawn',...Object.values(scopeA),'q-001').run();
 await missing(run('/catalog/search',a,{...q,cursor:first.cursor}),409,'catalog_cursor_context_changed');
 await missing(run('/catalog/item',a,{...scopeA,id:'q-001',revision:2}),404,'item_not_found');
 assert.deepEqual((await run('/catalog/search',a,q)).body.items.map(x=>x.id),['q-002']);
 const {results}=await db.prepare("EXPLAIN QUERY PLAN SELECT id FROM qac_versions INDEXED BY qac_topic WHERE institution_id=? AND class_id=? AND period_id=? AND topic=? AND id>? ORDER BY id LIMIT ?")
   .bind(...Object.values(scopeA),'equacoes','',2).all();
 assert(results.some(r=>r.detail.includes('qac_topic')),'structured range index was not selected');
});
