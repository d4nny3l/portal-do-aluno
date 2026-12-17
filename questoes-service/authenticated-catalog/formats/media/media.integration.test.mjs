import {httpsFixture} from './gateway-fixture.mjs';
import {admit} from './editorial-witness.mjs';
import {byteDigest} from './png-proof.mjs';
import {deflateSync} from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {seedSyntheticCatalog,scopeA,scopeB} from '../../tests/synthetic.mjs';

const require=createRequire(new URL('../../../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
import {prepareQuestion,digest} from '../../editor/contract.mjs';
import {projectV2,LEGACY,EXTENDED} from '../projection.mjs';
const apparent='https://qac-fixture.invalid', origin='https://catalog-gateway-fixture.invalid';
const secret=()=>randomBytes(32).toString('base64url');
async function context(t,{enable=true}={}){
 const legacy=process.env.SALTA_QUESTOES_PREDECESSOR_210_TREE;if(!legacy)throw Error('Exact predecessor tree is required.');
 const dir=await mkdtemp(join(tmpdir(),'salta-questions-readonly-'));let mf;
 t.after(async()=>{await mf?.dispose();await rm(dir,{recursive:true,force:true});});
 const bundle=(await build({entryPoints:[path('../../editor/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const composer=(await build({entryPoints:[path('../../composer/worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const catalog=(await build({entryPoints:[path('../../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const compile=async file=>(await build({entryPoints:[file],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
 const old=Object.fromEntries(await Promise.all(Object.entries({editor:'editor/worker.mjs',catalog:'worker.mjs',composer:'composer/worker.mjs',editor2:'formats/editor-worker.mjs',catalog2:'formats/catalog-worker.mjs'}).map(async ([s,x])=>[s,await compile(join(legacy,'questoes-service/authenticated-catalog',x))])));
 const [editorV2,catalogV2,stimulus]=await Promise.all([compile(path('../editor-worker.mjs')),compile(path('../catalog-worker.mjs')),compile(path('../stimulus-worker.mjs'))]);
 const key=secret(),dbid='questoes-catalog-synthetic-only';
 const worker={name:'editor',r2Buckets:{QUESTOES_PRIVATE_PNG:'synthetic-private-media-only'},script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
  QUESTOES_ADMITTED_ORIGIN:origin,QUESTOES_CURSOR_SIGNING_SECRET:key,QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:Object.values(scopeB).join('/'),QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true',QUESTOES_SYNTHETIC_STIMULUS_ENABLED:'true',QUESTOES_SYNTHETIC_MEDIA_ENABLED:'true',QUESTOES_COMPOSER_ENABLED:'true',QUESTOES_READ_ONLY_ENABLED:'true',...(enable?{QUESTOES_FORMATS_EDITOR_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true'}:{})
 },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:dbid}};
 const options=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
  script:"export default {fetch(request, env) { const u=new URL(request.url), p=u.pathname; if(p.startsWith('/unbound/')){u.pathname=p.slice(8);return env.UNBOUND_EDITOR.fetch(new Request(u,request));} if(p.startsWith('/off/')) {u.pathname=p.slice(4);return (p.includes('/stimulus/')?env.OFF_STIMULUS:p.includes('/editor/')?env.OFF_EDITOR:env.OFF_CATALOG).fetch(new Request(u,request));} if(p.startsWith('/legacy2/')) { u.pathname=p.slice(8); return (p.includes('/editor/') ? env.OLD_EDITOR_2 : env.OLD_CATALOG_2).fetch(new Request(u,request)); } if(p.startsWith('/legacy/')) { u.pathname=p.slice(7); const legacy=p.startsWith('/legacy/questoes/v1/catalog/') ? env.OLD_CATALOG : p.startsWith('/legacy/questoes/v1/editor/') ? env.OLD_EDITOR : env.OLD_COMPOSER; return legacy.fetch(new Request(u,request)); } return (p.startsWith('/questoes/v2/stimulus/') ? env.STIMULUS : p.startsWith('/questoes/v2/catalog/') || p.startsWith('/questoes/v2/session') ? env.CATALOG_V2 : p.startsWith('/questoes/v2/editor/') ? env.EDITOR_V2 : p.startsWith('/questoes/v1/catalog/') ? env.CATALOG : p.startsWith('/questoes/v1/editor/') ? env.EDITOR : env.COMPOSER).fetch(request); }}",
  serviceBindings:{CATALOG:'catalog',EDITOR:'editor',COMPOSER:'composer',CATALOG_V2:'catalog-v2',EDITOR_V2:'editor-v2',STIMULUS:'stimulus',OFF_STIMULUS:'stimulus-off',OFF_EDITOR:'editor-off',UNBOUND_EDITOR:'editor-unbound',OFF_CATALOG:'catalog-off',OLD_CATALOG:'old-catalog',OLD_EDITOR:'old-editor',OLD_COMPOSER:'old-composer',OLD_EDITOR_2:'old-editor2',OLD_CATALOG_2:'old-catalog2'}},worker,{...worker,name:'catalog',script:catalog,bindings:{...worker.bindings,QUESTOES_READ_ONLY_ENABLED:'true'}},{...worker,name:'composer',script:composer,bindings:{...worker.bindings,QUESTOES_COMPOSER_ENABLED:'true'}},
   ...Object.entries(old).map(([s,script])=>({...worker,name:'old-'+s,script})),
 {...worker,name:'catalog-v2',script:catalogV2},{...worker,name:'editor-v2',script:editorV2},{...worker,name:'editor-off',script:editorV2,bindings:{...worker.bindings,QUESTOES_SYNTHETIC_MEDIA_ENABLED:'false'}},{...worker,name:'editor-unbound',script:editorV2,r2Buckets:{}},{...worker,name:'stimulus',script:stimulus},{...worker,name:'stimulus-off',script:stimulus,bindings:{...worker.bindings,QUESTOES_SYNTHETIC_MEDIA_ENABLED:'false'}},{...worker,name:'catalog-off',script:catalogV2,bindings:{...worker.bindings,QUESTOES_SYNTHETIC_MEDIA_ENABLED:'false'}},{
name:'auth',script:readFileSync(path('../../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
   durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
 }]});
 options.isolatedResourcePersistencePath=dir;options.resourcePersistencePath=dir;mf=new Miniflare(options);
 const db=await mf.getD1Database('QUESTOES_CATALOG_DB','editor');
 const sql=readFileSync(path('../../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1);
 for(const stmt of sql)await db.exec(stmt.trim().replace(/\s+/gu,' '));
 await seedSyntheticCatalog(db);
 for(const stmt of readFileSync(path('../../composer/0002_composer_drafts.sql'),'utf8').split('-- qcp:statement').slice(1))await db.exec(stmt.trim().replace(/\s+/gu,' '));
 for(const stmt of readFileSync(path('../../editor/0003_editorial_pilot.sql'),'utf8').split('-- qed:statement').slice(1))await db.prepare(stmt.trim()).run();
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
 const objects=await mf.getR2Bucket('QUESTOES_PRIVATE_PNG','editor');
 const web=await httpsFixture(dir,(url,session)=>mf.dispatchFetch(apparent+url.pathname+url.search,{headers:{Origin:origin,...(session?{Cookie:session}:{})}}));
 t.after(()=>web.close());
 return {db,objects,web,token,run,installPredecessor:async()=>{
  for(const stmt of readFileSync(path('../0004_projection_families.sql'),'utf8').split('-- qfmt:statement').slice(1))await db.prepare(stmt.trim()).run();
 },installPrimitives:async()=>{
  const statements=readFileSync(path('../0005_add_response_primitives.sql'),'utf8').split('-- qfmt:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },installWrappers:async()=>{
  const statements=readFileSync(path('../0006_structured_wrappers.sql'),'utf8').split('-- qfmt:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },installStimulus:async()=>{
  const statements=readFileSync(path('../0007_shared_stimulus.sql'),'utf8').split('-- qstim:statement').slice(1);
  await db.batch(statements.map(stmt=>db.prepare(stmt.trim())));
 },upgrade:async()=>{
  const statements=readFileSync(path('./0008_contextual_png.sql'),'utf8').split('-- qmd:statement').slice(1);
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

import {prepareStimulus} from '../stimulus-contract.mjs';
const sid=n=>'qs-'+n.toString(16).padStart(8,'0')+'-0000-4000-8000-000000000000';
const stimulus=(ctx,owner,op,body,scope=scopeB)=>ctx.run('/questoes/v2/stimulus/'+op,owner,scope,{body});
const pointed=(id,revision=1)=>({id,revision});
const stimulusData=(label)=>({body:[...text(label),{kind:'math',syntax:'plain',value:'x ≤ 7'}],sources:fixture().sources});
async function approval(ctx,id,revision,s,scope=scopeB){
 const token=randomUUID();
 await ctx.db.prepare('INSERT INTO qst_approvals VALUES(?,?,?,?,?,?,?,?)')
   .bind(token,...Object.values(scope),id,revision,await digest(prepareStimulus(s,id,revision,{allowMedia:true}).canonical),'salta-synthetic-stimulus-v1').run();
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

function chunk(type,part){
 const content=Buffer.concat([Buffer.from(type),part]),out=Buffer.alloc(content.length+8);
 let c=0xffffffff;
 for(const byte of content){c^=byte;for(let j=0;j<8;j++)c=c&1?0xEDB88320^(c>>>1):c>>>1;}
 out.writeUInt32BE(part.length);content.copy(out,4);out.writeUInt32BE((c^0xffffffff)>>>0,out.length-4);return out;
}
function png(w,h,value){
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;
 const bytes=Buffer.alloc((w+1)*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)bytes[y*(w+1)+x+1]=value(x,y);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]);
}
const pair=n=>({original:png(96,64,(x,y)=>n+x+y),derivative:png(48,32,(x,y)=>n+2*x+2*y+1)});
const rights={...fixture().sources[0].rights,adaptation:true};
async function declared(assetId,files){
 const sha256=await byteDigest(files.derivative);
 return {ref:{kind:'image',assetId,sha256,alt:'Diagrama cinza sintético '+assetId},
   asset:{id:assetId,sha256,rights:{...rights},print:'grayscale',adapted:true}};
}
function qCanonical(q,id){return prepareQuestion(q,id,1,{types:[...LEGACY,...EXTENDED],project:projectV2}).q;}
function sCanonical(s,id){return prepareStimulus(s,id,1,{allowMedia:true}).canonical;}
async function prove(ctx,kind,canonical,assetId,files){
 return admit({db:ctx.db,objects:ctx.objects,scope:scopeB,kind,canonical,assetId,...files,attestationId:randomUUID(),evidenceDigest:'a'.repeat(64)});
}
const fromWeb=r=>JSON.parse(r.bytes.toString('utf8'));
const imageOf=xs=>xs.find(n=>n.kind==='image');
test('same #210-populated D1: exact private R2 derivatives, media gates, scoped HTTPS and known/physical loss',async t=>{
 const ctx=await context(t);await ctx.installPredecessor();await ctx.installPrimitives();await ctx.installWrappers();await ctx.installStimulus();
 const owner=await ctx.token('mapped-owner'),teacher=await ctx.token('teacher-b'),outsider=await ctx.token('teacher-a');
 const earlier=id(1),old=fixture('Equação anterior sem imagem','discursive');
 old.content.interpretation=text('Interpretação anterior sem mídia.');
 assert.equal((await editor(ctx,owner,'old2','create',cmd(earlier,0,{question:old}))).status,200);
 assert.equal((await editor(ctx,owner,'old2','review',cmd(earlier,1,{witnessId:await witness(ctx,old,earlier,1)}))).status,200);
 const pub=cmd(earlier,2),receipt=await editor(ctx,owner,'old2','publish',pub);
 assert.equal(receipt.status,200);
 const before=await Promise.all([dbRows(ctx,'qed_events',earlier),dbRows(ctx,'qac_versions',earlier)]);
 const oldView=await catalog(ctx,teacher,'old2','item',{id:earlier,revision:1});
 assert.equal(oldView.status,200);
 const visible=pair(5),reserved=pair(25),shared=pair(40);
 const [a,b,c]=await Promise.all([declared('visible-one',visible),declared('only-resolution',reserved),declared('shared-visual',shared)]);
 const source=sid(4),qId=id(8);
 const s={...stimulusData('Estímulo cinza revisado.'),assets:[c.asset]};
 s.body.push(c.ref);
 const q=fixture('Equações sintéticas com figura','discursive');q.assets=[a.asset,b.asset];q.content.stem.push(a.ref);
 q.resolution.push(b.ref);q.content.stimulus=pointed(source);
 const n=(scope,verb,body)=>ctx.run('/off/questoes/v2/stimulus/'+verb,owner,scope,{body});
 await fail(stimulus(ctx,owner,'create',cmd(source,0,{stimulus:s})),503,'media_disabled');
 assert.equal((await editor(ctx,owner,2,'create',cmd(qId,0,{question:q}))).status,503);
 await ctx.upgrade();
 assert.deepEqual(await Promise.all([dbRows(ctx,'qed_events',earlier),dbRows(ctx,'qac_versions',earlier)]),before);
 assert.deepEqual(await editor(ctx,owner,2,'publish',pub),receipt);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:earlier,revision:1}),oldView);
 await fail(stimulus(ctx,owner,'create',cmd(source,0,{stimulus:s})),503,'media_disabled');
 await ctx.db.prepare('UPDATE qmd_switch SET enabled=1 WHERE id=1').run();
 await fail(n(scopeB,'create',cmd(source,0,{stimulus:s})),503,'media_disabled');
 const off=(lane,op,body)=>ctx.run('/'+lane+'/questoes/v2/editor/'+op,owner,scopeB,{body});
 await fail(off('off','create',cmd(qId,0,{question:q})),503,'media_disabled');
 await fail(off('unbound','create',cmd(qId,0,{question:q})),503,'media_disabled');
 assert.deepEqual(await dbRows(ctx,'qed_events',qId),[]);
 const plainId=sid(20);
 assert.equal((await n(scopeB,'create',cmd(plainId,0,{stimulus:stimulusData('Só texto com mídia desligada.')}))).status,200);
 assert.equal((await stimulus(ctx,owner,'create',cmd(source,0,{stimulus:s}))).status,200);
 const sApproval=await approval(ctx,source,1,s);
 await fail(n(scopeB,'publish',cmd(source,1,{approvalId:sApproval})),503,'media_disabled');
 await fail(stimulus(ctx,owner,'publish',cmd(source,1,{approvalId:sApproval})),503,'stimulus_unavailable');
 const sWitness=await prove(ctx,'stimulus',sCanonical(s,source),c.asset.id,shared);
 assert.equal((await stimulus(ctx,owner,'publish',cmd(source,1,{approvalId:sApproval}))).status,200);
 assert.equal((await editor(ctx,owner,2,'create',cmd(qId,0,{question:q}))).status,200);
 const qc=qCanonical(q,qId);
 await assert.rejects(prove(ctx,'question',qc,a.asset.id,{original:visible.original,derivative:shared.derivative}),/synthetic_png_proof_failed|wrong_derivative_bytes/u);
 const direct=await prove(ctx,'question',qc,a.asset.id,visible);
 const attested=await composite(ctx,q,qId,1,[[source,1,await digest(sCanonical(s,source))]]);
 await fail(editor(ctx,owner,2,'review',cmd(qId,1,{witnessId:attested})),503,'editor_unavailable');
 const sealed=await prove(ctx,'question',qc,b.asset.id,reserved);
 assert(sealed.id!==direct.id);
 assert.equal((await editor(ctx,owner,2,'review',cmd(qId,1,{witnessId:attested}))).status,200);
 assert.equal((await editor(ctx,owner,2,'publish',cmd(qId,2))).status,200);
 // A separately active textual v2 revision must not be replaced by a hidden media revision while off.
 const anchor=id(3);
 const textDraft=await off('off','create',cmd(anchor,0,{question:old}));assert.equal(textDraft.status,200,JSON.stringify(textDraft));
 assert.equal((await off('off','review',cmd(anchor,1,{witnessId:await witness(ctx,old,anchor,1)}))).status,200);
 assert.equal((await off('off','publish',cmd(anchor,2))).status,200);
 const fromOld=await catalog(ctx,teacher,2,'item',{id:anchor,revision:1});assert.equal(fromOld.status,200);
 const mediaNext=fixture('Revisão com mídia sintética pendente','discursive');
 mediaNext.assets=[a.asset];mediaNext.content.stem.push(a.ref);
 const revise=cmd(anchor,3,{question:mediaNext});
 await fail(off('off','revise',revise),503,'media_disabled');
 assert.equal((await editor(ctx,owner,2,'revise',revise)).status,200);
 const approved=await witness(ctx,mediaNext,anchor,2);
 const canonical=prepareQuestion(mediaNext,anchor,2,{types:[...LEGACY,...EXTENDED],project:projectV2}).q;
 await prove(ctx,'question',canonical,a.asset.id,visible);
 const review=cmd(anchor,4,{witnessId:approved});
 await fail(off('off','review',review),503,'media_disabled');
 assert.equal((await editor(ctx,owner,2,'review',review)).status,200);
 const newer=cmd(anchor,5);
 await fail(off('off','publish',newer),503,'media_disabled');
 await fail(off('unbound','publish',newer),503,'media_disabled');
 assert.equal((await dbRows(ctx,'qed_events',anchor)).length,5);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:anchor,revision:1}),fromOld);
 assert.equal((await editor(ctx,owner,2,'publish',newer)).status,200);
 assert.equal((await off('off','publish',newer)).status,200); // Existing immutable receipt, no new write.
 assert.equal((await dbRows(ctx,'qed_events',anchor)).length,6);
 assert.equal((await off('off','withdraw',cmd(anchor,6))).body.receipt?.action,'withdraw');
 const qs=new URLSearchParams({...scopeB,id:qId,revision:'1'});
 const detail=await ctx.web.get('/questoes/v2/catalog/item?'+qs,teacher);
 assert.equal(detail.status,200);
 const item=fromWeb(detail).item,directNode=imageOf(item.stem),stimulusNode=imageOf(item.presentation.stimulus.body);
 assert.equal(item.kind,'media_question');
 assert.deepEqual(directNode.layout,{width:48,height:32});assert.deepEqual(stimulusNode.layout,{width:48,height:32});
 assert.doesNotMatch(JSON.stringify(item),/original\/|derivative\/|only-resolution|correct|expected|evidence|rights|https:\/\/|sha256/i);
 const picture=await ctx.web.get(directNode.src,teacher),other=await ctx.web.get(stimulusNode.src,teacher);
 assert.equal(picture.status,200);assert.equal(picture.headers['content-type'],'image/png');
 assert.match(picture.headers['cache-control'],/no-store/);assert.equal(picture.headers['cross-origin-resource-policy'],'same-origin');
 assert.equal(picture.headers['access-control-allow-origin'],undefined);
 assert.deepEqual(picture.bytes,visible.derivative);assert.deepEqual(other.bytes,shared.derivative);
 assert.notDeepEqual(picture.bytes,visible.original);assert.notDeepEqual(other.bytes,shared.original);
 const change=(url,k,v)=>{const u=new URL(url,'https://fixture.invalid');u.searchParams.set(k,v);return u.pathname+u.search;};
 for(const path of [change(directNode.src,'assetId',b.asset.id),change(stimulusNode.src,'sourceRevision','2'),change(stimulusNode.src,'sourceId',sid(90)),
                    '/original/'+direct.id,'/derivative/'+direct.id]){
   assert.equal((await ctx.web.get(path,teacher)).status,404);
 }
 assert.equal((await ctx.web.get(directNode.src,outsider)).status,403);
 assert.equal((await ctx.web.get(directNode.src,null)).status,401);
 assert.equal((await ctx.web.get(directNode.src,teacher,'https://external.invalid')).status,404);
 await fail(catalog(ctx,teacher,1,'item',{id:qId,revision:1}),404,'item_not_found');
 await fail(ctx.run('/off/questoes/v2/catalog/item',teacher,{...scopeB,id:qId,revision:1}),404,'item_not_found');
 const oldPage=await catalog(ctx,teacher,2,'search',{limit:1});assert(oldPage.body.cursor);
 await ctx.objects.delete(direct.derivedKey); // Only synthetic administration; no runtime deletion route.
 assert.deepEqual((await catalog(ctx,teacher,2,'search',{id:qId})).body.items.map(x=>x.id),[qId]);
 assert.equal((await ctx.web.get(directNode.src,teacher)).status,404);
 await fail(catalog(ctx,teacher,2,'item',{id:qId,revision:1}),404,'item_not_found');
 await ctx.db.prepare('INSERT INTO qmd_quarantine VALUES(?)').bind(direct.id).run();
 await fail(catalog(ctx,teacher,2,'search',{limit:1,cursor:oldPage.body.cursor}),409,'catalog_cursor_context_changed');
 assert.deepEqual((await catalog(ctx,teacher,2,'search',{id:qId})).body.items,[]);
 assert.deepEqual(await catalog(ctx,teacher,2,'item',{id:earlier,revision:1}),oldView);
 await ctx.objects.delete(sWitness.derivedKey);
 await ctx.db.prepare('UPDATE qmd_switch SET enabled=0 WHERE id=1').run();
 assert.equal((await n(scopeB,'withdraw',cmd(source,2))).body.receipt?.action,'withdraw');
 assert.equal((await ctx.web.get(stimulusNode.src,teacher)).status,404);
});
