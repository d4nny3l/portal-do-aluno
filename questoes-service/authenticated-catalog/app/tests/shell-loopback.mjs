import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {seedSyntheticCatalog,scopeB} from '../../tests/synthetic.mjs';
import {publishFixtures,cases} from '../../formats/staging/synthetic.mjs';
import {seedMedia} from '../../formats/media/staging/fixture.mjs';

const require=createRequire(new URL('../../../../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url)),root=path('../../../../');
const salt=()=>randomBytes(32).toString('base64url');
const virtual='https://salta-questions-app-local.invalid';
const filePage='/portal-do-aluno/plataforma/professor.html';
export const legacyOrigin='https://salta-stats.dannyel-moises.workers.dev';
const allowfiles={
 '/portal-do-aluno/salta-theme.css':'salta-theme.css',
 '/portal-do-aluno/plataforma/professor-theme.css':'plataforma/professor-theme.css',
 '/portal-do-aluno/plataforma/admin-shell.mjs':'plataforma/admin-shell.mjs',
 '/portal-do-aluno/plataforma/salta-visual/foundation.css':'plataforma/salta-visual/foundation.css',
 '/portal-do-aluno/plataforma/salta-visual/InterVariable.woff2':'plataforma/salta-visual/InterVariable.woff2',
 '/portal-do-aluno/plataforma/salta-visual/SALTA-logo-oficial.svg':'plataforma/salta-visual/SALTA-logo-oficial.svg',
 '/portal-do-aluno/plataforma/salta-visual/icons.svg':'plataforma/salta-visual/icons.svg'
};
const mime={css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',woff2:'font/woff2',svg:'image/svg+xml'};
const options={format:'esm',bundle:true,write:false,platform:'browser',target:'es2022'};
export async function startApp({enabled=false,optIn=false,baseline=false,composerV2=false,populatedUpgrade=false,draftRecovery=false,populatedRecovery=false,teacherReferences=false,populatedReferences=false,automaticAssembly=false,populatedAssembly=false,privateAuthoring=false,populatedAuthoring=false,draftHistory=false,populatedHistory=false,versionPreview=false,populatedVersions=false,versionRecipes=false,populatedRecipes=false,technicalA4=false,populatedA4=false,a4Binding=true,pdfProof=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'salta-app-native-'));let server,mf,origin,on=enabled===true,hold=null,media=null,laneOn=composerV2,recoveryOn=draftRecovery,refsOn=teacherReferences,autoOn=automaticAssembly,authorOn=privateAuthoring;
 const pending=new Map(),calls=[];
 const close=async()=>{
   if(server?.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}
   try{await mf?.dispose();}finally{await rm(dir,{recursive:true,force:true});}
 };
 try{
   const bundles=await Promise.all(['../worker.mjs','../../formats/editor-worker.mjs','../../formats/stimulus-worker.mjs',
     '../../../../plataforma/salta-questoes/app/bootstrap.mjs'].map(f=>build({...options,entryPoints:[path(f)],...(pdfProof&&f.endsWith('/bootstrap.mjs')?{
       plugins:[{name:'synthetic-pdf-capture-only',setup(b){b.onLoad({filter:/[\\/]app[\\/]a4\.mjs$/},async args=>{
        const src=await readFile(args.path,'utf8');
        const injected=src.replace('function technicalPreview({api,scope,proofObserver}={})','function technicalPreview({api,scope,proofObserver=observeFixtureA4}={})');
        if(injected===src)throw Error('A4 test seam changed');
        return {contents:`import {observeFixtureA4} from ${JSON.stringify(path('../../../tests/fixtures/q4-authenticated-pdf-capture.mjs'))};\n`+injected,loader:'js',resolveDir:dirname(args.path)};
       });}}]}:{})}).then(r=>r.outputFiles[0].text)));
   const [app,editor,stimulus,web]=bundles;
   const a4Engine=technicalA4&&a4Binding?(await build({...options,external:['node:crypto'],
      entryPoints:[path('../../a4/engine.mjs')]})).outputFiles[0].text:null;
   const oldA4App=populatedA4?(await build({...options,entryPoints:[join(process.env.SALTA_A4_ARCHIVED_TREE,
      'questoes-service/authenticated-catalog/app/worker.mjs')]})).outputFiles[0].text:null;
   const nativeComposer=[await build({...options,entryPoints:[path('../../composer/worker.mjs')]}).then(r=>r.outputFiles[0].text)];
   if(populatedRecipes||populatedVersions||populatedHistory||populatedAuthoring||populatedAssembly||populatedReferences||populatedRecovery||populatedUpgrade)nativeComposer.push(await build({...options,entryPoints:[join(populatedRecipes?process.env.SALTA_RECIPES_ARCHIVED_TREE:populatedVersions?process.env.SALTA_VERSIONS_ARCHIVED_TREE:populatedHistory?process.env.SALTA_HISTORY_ARCHIVED_TREE:populatedAuthoring?process.env.SALTA_AUTHOR_ARCHIVED_TREE:populatedAssembly?process.env.SALTA_AUTO_ARCHIVED_TREE:populatedReferences?process.env.SALTA_REFS_ARCHIVED_TREE:populatedRecovery?process.env.SALTA_RECOVERY_ARCHIVED_TREE:process.env.SALTA_COMPOSER_ARCHIVED_TREE,'questoes-service/authenticated-catalog/composer/worker.mjs')]}).then(r=>r.outputFiles[0].text));
   const cert=join(dir,'fixture.pem'),key=join(dir,'fixture.key');
   execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
     '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000});
   const html=await readFile(baseline?join(process.env.SALTA_APP_ARCHIVED_TREE,'plataforma/professor.html'):join(root,'plataforma/professor.html'),'utf8');
   server=createServer({cert:await readFile(cert),key:await readFile(key)},async(req,res)=>{
    const reply=(b,s=200,h={})=>{res.writeHead(s,{'Cache-Control':'no-store',...h});res.end(b);};
    try{
      if(req.headers.host!==new URL(origin).host)return reply('',403);
      const u=new URL(req.url,origin);if(u.origin!==origin)return reply('',403);
      if(pdfProof&&req.method==='GET'&&!u.search&&['/plataforma/vendor/pdf/jspdf.umd.min.js','/plataforma/vendor/pdf/svg2pdf.umd.min.js'].includes(u.pathname))
       return reply(await readFile(join(root,u.pathname.slice(1))),200,{'Content-Type':mime.mjs});
      if(req.method==='GET'&&u.pathname.startsWith('/__fixture/session/')){
        const nonce=u.pathname.split('/').at(-1),token=pending.get(nonce);pending.delete(nonce);
        if(!token)return reply('',404);
        return reply('',303,{Location:filePage,'Set-Cookie':'__Host-salta_session='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax'});
      }
      if(req.method==='GET'&&u.pathname===filePage){
        const boot=optIn&&!baseline?html.replace('</body>','<link rel="stylesheet" href="/salta-questoes/assets/app.css"><script type="module" src="/salta-questoes/assets/app.mjs"></script>\n</body>'):html;
        return reply(boot,200,{'Content-Type':'text/html; charset=utf-8'});
      }
      if(req.method==='GET'&&optIn&&!baseline&&u.pathname==='/salta-questoes/assets/app.mjs')return reply(web,200,{'Content-Type':mime.mjs});
      if(req.method==='GET'&&optIn&&!baseline&&u.pathname==='/salta-questoes/assets/app.css')return reply(await readFile(join(root,'plataforma/salta-questoes/app/app.css')),200,{'Content-Type':mime.css});
      if(req.method==='GET'&&Object.hasOwn(allowfiles,u.pathname)){
        const f=allowfiles[u.pathname];return reply(await readFile(join(root,f)),200,{'Content-Type':mime[f.split('.').at(-1)]});
      }
      if(!u.pathname.startsWith('/salta-questoes/api/'))return reply('',404);
      calls.push({path:u.pathname,method:req.method});
      const chunks=[];let length=0;
      if(req.method==='POST')for await(const c of req){length+=c.length;if(length>24000)return reply('',413);chunks.push(c);}
      const request=new Request(u,{method:req.method,headers:Object.fromEntries(Object.entries(req.headers).filter(([,v])=>typeof v==='string')),
        ...(length?{body:Buffer.concat(chunks)}:{})});
      const result=await mf.dispatchFetch(request.url,{method:request.method,headers:Object.fromEntries(request.headers),...(length?{body:Buffer.concat(chunks)}:{}),
        headers:{...Object.fromEntries(request.headers),...(!on?{'X-Fixture-Off':'1'}:{}),...(!laneOn?{'X-Fixture-Composer-Off':'1'}:{}),...(!recoveryOn?{'X-Fixture-Recovery-Off':'1'}:{}),...(!refsOn?{'X-Fixture-Refs-Off':'1'}:{}),...(!autoOn?{'X-Fixture-Auto-Off':'1'}:{}),...(!authorOn?{'X-Fixture-Author-Off':'1'}:{})}});
      if(hold)await hold({u,logicalRequest:request,result});
      if(!on&&result.ok)return reply(JSON.stringify({error:'app_disabled'}),503,{'Content-Type':'application/json'});
      return reply(Buffer.from(await result.arrayBuffer()),result.status,Object.fromEntries(result.headers));
    }catch{return reply('{"error":"fixture_unavailable"}',503,{'Content-Type':'application/json'});}
   });
   await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
   origin='https://127.0.0.1:'+server.address().port;
   const common={modules:true,compatibilityDate:'2026-10-01',serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:'unified-app-synthetic-only'},
    r2Buckets:{QUESTOES_PRIVATE_PNG:'unified-app-private-synthetic-only'}};
   if(a4Engine)common.serviceBindings.QUESTOES_A4_ENGINE='a4-engine';
   const flags={QUESTOES_A4_TECHNICAL_ENABLED:String(technicalA4),QUESTOES_A4_TECHNICAL_KEY:salt(),QUESTOES_APP_ORIGIN:origin,QUESTOES_ADMITTED_ORIGIN:virtual,QUESTOES_APP_ENABLED:'true',QUESTOES_APP_CONTINUITY_KEY:salt(),
    QUESTOES_VERSION_RECIPES_ENABLED:String(versionRecipes),QUESTOES_VERSION_RECIPE_KEY:salt(),QUESTOES_VERSION_PREVIEW_ENABLED:String(versionPreview),QUESTOES_HISTORY_ENABLED:String(draftHistory),QUESTOES_AUTHORING_ENABLED:'true',QUESTOES_ASSEMBLY_ENABLED:'true',QUESTOES_ASSEMBLY_KEY:salt(),QUESTOES_TEACHER_REFERENCES_ENABLED:'true',QUESTOES_DRAFT_RECOVERY_ENABLED:'true',QUESTOES_COMPOSER_V2_ENABLED:'true',QUESTOES_READ_ONLY_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true',QUESTOES_COMPOSER_ENABLED:'true',QUESTOES_CURSOR_SIGNING_SECRET:salt(),
    QUESTOES_SYNTHETIC_MEDIA_ENABLED:'true',QUESTOES_SYNTHETIC_STIMULUS_ENABLED:'true',QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true',QUESTOES_FORMATS_EDITOR_ENABLED:'true',
    QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:'inst-sul/turma-comum/periodo-um'};
   // Fixture-only routing: exercise all independent capability switches against the same native stores.
   const variants=['000','001','010','011','100','101','110','111'].flatMap(m=>automaticAssembly?[m+'0',m+'1']:[m+'0']).flatMap(m=>privateAuthoring?[m+'0',m+'1']:[m+'0']);
   const variantName=m=>m===('111'+(automaticAssembly?'1':'0')+(privateAuthoring?'1':'0'))?'app':'app-'+m;
   const appServices=Object.fromEntries(variants.map(m=>['APP_'+m,variantName(m)]));
   const appWorkers=variants.map(m=>({...common,name:variantName(m),script:app,bindings:{...flags,
    QUESTOES_COMPOSER_V2_ENABLED:String(m[0]==='1'),QUESTOES_DRAFT_RECOVERY_ENABLED:String(m[1]==='1'),
    QUESTOES_TEACHER_REFERENCES_ENABLED:String(m[2]==='1'),QUESTOES_ASSEMBLY_ENABLED:String(m[3]==='1'),QUESTOES_AUTHORING_ENABLED:String(m[4]==='1')}}));
   const opts=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{
    name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
    script:"export default {fetch(r,e){const p=new URL(r.url).pathname,enable=(name)=>r.headers.has('X-Fixture-'+name+'-Off')?'0':'1',m=enable('Composer')+enable('Recovery')+enable('Refs')+enable('Auto')+enable('Author');return (r.headers.has('X-Fixture-A4-Archive')&&e.A4_ARCHIVE?e.A4_ARCHIVE:p.startsWith('/questoes/v2/editor/')?e.EDITOR:p.startsWith('/questoes/v2/stimulus/')?e.STIMULUS:p.startsWith('/questoes/v1/composer/')||p.startsWith('/questoes/v2/composer/')?r.headers.has('X-Fixture-Archived')?e.ARCHIVED:m[0]==='0'?e.COMPOSER_OFF:m[1]==='0'?e.COMPOSER_NO_RECOVERY:e.COMPOSER:r.headers.has('X-Fixture-Off')?e.OFF:e['APP_'+m]).fetch(r);}}",
    serviceBindings:{EDITOR:'editor',STIMULUS:'stimulus',OFF:'off',COMPOSER:'composer',COMPOSER_OFF:'composer-off',ARCHIVED:'archived',COMPOSER_NO_RECOVERY:'composer-no-recovery',...(oldA4App?{A4_ARCHIVE:'a4-archive'}:{}),...appServices}
   },...appWorkers,...(a4Engine?[{name:'a4-engine',script:a4Engine,modules:true,compatibilityDate:'2026-10-01',compatibilityFlags:['nodejs_compat'],bindings:{SALTA_A4_PRIVATE_PROFILE:'salta-a4-technical-demo-v1'}}]:[]),...(oldA4App?[{...common,name:'a4-archive',script:oldA4App,bindings:flags}]:[]),{...common,name:'off',script:app,bindings:{...flags,QUESTOES_APP_ENABLED:'false'}},
   {...common,name:'composer',script:nativeComposer[0],bindings:flags},
   {...common,name:'composer-off',script:nativeComposer[0],bindings:{...flags,QUESTOES_COMPOSER_V2_ENABLED:'false'}},
   {...common,name:'composer-no-recovery',script:nativeComposer[0],bindings:{...flags,QUESTOES_DRAFT_RECOVERY_ENABLED:'false'}},
   {...common,name:'archived',script:nativeComposer[1]??nativeComposer[0],bindings:{...flags,QUESTOES_COMPOSER_V2_ENABLED:(populatedAuthoring||populatedHistory||populatedVersions||populatedRecipes)?'true':'false',QUESTOES_DRAFT_RECOVERY_ENABLED:'false'}},
   {...common,name:'editor',script:editor,bindings:flags},{...common,name:'stimulus',script:stimulus,bindings:flags},
   {name:'auth',script:readFileSync(join(root,'auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
    durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}}]});
   opts.isolatedResourcePersistencePath=dir;opts.resourcePersistencePath=dir;mf=new Miniflare(opts);
   const db=await mf.getD1Database('QUESTOES_CATALOG_DB','app'),objects=await mf.getR2Bucket('QUESTOES_PRIVATE_PNG','app');
   for(const [file,marker,batch]of [
    ['migrations/0001_catalog_local.sql','-- qac:statement',false],['composer/0002_composer_drafts.sql','-- qcp:statement',false],
    ['editor/0003_editorial_pilot.sql','-- qed:statement',false],['formats/0004_projection_families.sql','-- qfmt:statement',false],
    ['formats/0005_add_response_primitives.sql','-- qfmt:statement',true],['formats/0006_structured_wrappers.sql','-- qfmt:statement',true],
    ['formats/0007_shared_stimulus.sql','-- qstim:statement',true],['formats/media/0008_contextual_png.sql','-- qmd:statement',true]
   ]){
     const items=readFileSync(path('../../'+file),'utf8').split(marker).slice(1).map(sql=>db.prepare(sql.trim()));
     if(batch)await db.batch(items);else for(const item of items)await item.run();
   }
   await seedSyntheticCatalog(db);await db.prepare('UPDATE qmd_switch SET enabled=1 WHERE id=1').run();
   await db.prepare("INSERT INTO qac_grants SELECT 'fixture-teacher-b',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-a' AND class_id='turma-dois'").run();
   const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'),storage=ns.get(ns.idFromName('salta-professor-sessions'));
   const auth=await mf.getWorker('auth');
   const newToken=async name=>{
     if(!['teacher-a','teacher-b','student','no-entitlement','mapped-owner'].includes(name))throw Error('fixture account only');
     const token=salt(),r=await storage.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({id:token,user:'synthetic-'+name,expiresAt:Math.floor(Date.now()/1000)+1800})});
     assert.equal(r.status,204);return token;
   };
   const applyLane=()=>db.batch(readFileSync(path('../../composer/0009_draft_composition_lane.sql'),'utf8')
    .split('-- qcp:statement').slice(1).map(sql=>db.prepare(sql.trim())));
   if((composerV2||draftRecovery||populatedRecovery||populatedReferences||populatedAssembly||populatedAuthoring)&&!populatedUpgrade)await applyLane();
   const applyRecovery=()=>db.batch(readFileSync(path('../../composer/0010_draft_recovery_metadata.sql'),'utf8')
    .split('-- qcp:statement').slice(1).map(sql=>db.prepare(sql.trim())));
   if((draftRecovery&&!populatedRecovery)||populatedReferences||populatedAssembly||populatedAuthoring)await applyRecovery();
   const applyAuthoring=()=>db.batch(readFileSync(path('../../authoring/0012_authored_draft_revisions.sql'),'utf8')
    .split('-- qpa:statement').slice(1).map(sql=>db.prepare(sql.trim())));
   if(privateAuthoring&&!populatedAuthoring)await applyAuthoring();
   const applyRecipes=()=>db.batch(readFileSync(path('../../versions/0013_logical_version_recipes.sql'),'utf8').split(/^-- qvp:statement$/mu).slice(1).map(sql=>db.prepare(sql.trim())));
   if(versionRecipes&&!populatedRecipes)await applyRecipes();
   const applyRefs=()=>db.batch(readFileSync(path('../../references/0011_teacher_references.sql'),'utf8')
    .split('-- qrf:statement').slice(1).map(sql=>db.prepare(sql.trim())));
   if(teacherReferences&&!populatedReferences)await applyRefs();
   const actor='__Host-salta_session='+await newToken('mapped-owner');
   const req=(lane,cookie,scope,body)=>{
    const url=new URL(virtual+'/questoes/v2'+lane);
    url.search=new URLSearchParams(scope).toString();
    return mf.dispatchFetch(url,{method:'POST',headers:{Cookie:cookie,Origin:virtual,'Content-Type':'application/json'},body:JSON.stringify(body)});
   };
   if(!baseline){await publishFixtures({db,actor,request:req});media=await seedMedia({db,objects,actor,request:req});}
   return {origin,pageUrl:origin+filePage,close,db,calls:()=>calls.slice(),enable:v=>{on=v===true;},hold:fn=>{hold=fn;},...media,
    async seedA4Recipe({unsupported=false}={}){
     if(!technicalA4)throw Error('no A4 fixture');
     const cookie='__Host-salta_session='+await newToken('teacher-b'),archived=oldA4App?{'X-Fixture-A4-Archive':'1'}:{};
     const fixtureLane=pdfProof?{...(!laneOn?{'X-Fixture-Composer-Off':'1'}:{}),...(!recoveryOn?{'X-Fixture-Recovery-Off':'1'}:{}),
      ...(!refsOn?{'X-Fixture-Refs-Off':'1'}:{}),...(!autoOn?{'X-Fixture-Auto-Off':'1'}:{}),...(!authorOn?{'X-Fixture-Author-Off':'1'}:{})}:{};
     async function send(path,params,body,continuity){
      const url=origin+'/salta-questoes/api/'+path+(params?'?'+new URLSearchParams(params):'');
      const r=await mf.dispatchFetch(url,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,...archived,...fixtureLane,
       ...(continuity?{'X-Salta-Continuity':continuity}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      if(pdfProof){assert.match(r.headers.get('content-type')??'',/^application\/json\b/u,path+' status '+r.status);}
      const data=await r.json();assert.equal(r.status,200,path+': '+JSON.stringify({error:data.error}));return data;
     }
     const {continuity}=await send('capability');
     const go=(path,params,body)=>send(path,{...scopeB,...params},body,continuity);
     const d={id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Rascunho técnico A4',slots:[]};
     await go('draft/create',null,d);
     const mc={kind:'multiple_choice',options:['Alternativa vermelha','Alternativa azul','Alternativa verde','Alternativa amarela'],correct:2};
     const essay={kind:'discursive',expected:'NÃO EXPOR A RESPOSTA A4',criteria:['NÃO EXPOR A RUBRICA A4'],space:{kind:unsupported?'box':'lines',amount:30}};
     const official={slotId:randomUUID(),questionId:cases[0].id,sourceKind:'official',revision:1,pointsMills:1250};
     const slots=pdfProof?[]:[official];
     for(const [i,response] of [mc,mc,essay,essay,essay].entries()){
       const id=randomUUID();
       await go('authoring/create',null,{draftId:d.id,expectedDraftVersion:1,id,expectedRevision:0,requestId:randomUUID(),
         item:{title:'Item autoral sintético '+(i+1),stem:'Mostre como resolveu a questão '+(i+1)+' usando a relação dada.',math:pdfProof?'20% e x < y': '20% e x<y>0',response}});
       slots.push({slotId:randomUUID(),questionId:id,sourceKind:'authored',revision:1,pointsMills:2000+i*125});
     }
     await go('authoring/save',null,{...d,requestId:randomUUID(),expectedVersion:1,slots,promote:true,upgrade:false});
     const modes={A:'original',B:'both',C:'alternatives'},fixedSlots=[{slotId:slots[0].slotId,position:1}],
       optionLocks=[{slotId:slots[0].slotId,childId:null,optionId:pdfProof?'op-1':'op-a',position:1}];
     let preview;
     for(let i=0;i<12;i++){
      preview=await go('versions/preview',{id:d.id,version:2},{seed:'prova técnica '+i,modes,fixedSlots,optionLocks});
      if(preview.versions[1].items.some((x,j)=>x.slotId!==slots[j].slotId))break;
     }
     assert(preview.versions[1].items.some((x,j)=>x.slotId!==slots[j].slotId));
     const recipeId=randomUUID();
     await go('versions/save-recipe',null,{id:recipeId,requestId:randomUUID(),proposal:preview.proposal});
     return {recipeId,draftId:d.id,slots,ordered:preview.versions[1].items};
    },
    token:newToken,applyRecipes,recipeKey:flags.QUESTOES_VERSION_RECIPE_KEY,applyAuthoring,authoringEnable:v=>{if(v&&!privateAuthoring)throw Error('not provisioned');authorOn=v===true;},assemblyKey:flags.QUESTOES_ASSEMBLY_KEY,assemblyEnable:v=>{if(v&&!automaticAssembly)throw Error('not provisioned');autoOn=v===true;},applyLane,applyRecovery,applyRefs,referencesEnable:v=>{refsOn=v===true;},recoveryEnable:v=>{recoveryOn=v===true;},composerEnable:v=>{laneOn=v===true;},
    editor:(verb,body,scope)=>req('/editor/'+verb,actor,scope,body),
    nativeComposer:(version,verb,cookie,params,body,{archived=false,enabled=true,recovery=true}={})=>{
      if(archived&&!populatedUpgrade&&!populatedRecovery&&!populatedReferences&&!populatedAssembly&&!populatedAuthoring&&!populatedHistory&&!populatedVersions&&!populatedRecipes)throw Error('no archived fixture');
      const url=virtual+'/questoes/v'+version+'/composer/'+verb+'?'+new URLSearchParams(params);
      return mf.dispatchFetch(url,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:virtual,'Content-Type':'application/json',
       ...(archived?{'X-Fixture-Archived':'1'}:{}),...(!enabled?{'X-Fixture-Composer-Off':'1'}:{}),...(!recovery?{'X-Fixture-Recovery-Off':'1'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    },
    bootstrapUrl:async name=>{const nonce=salt();pending.set(nonce,await newToken(name));return origin+'/__fixture/session/'+nonce;},
    legacyAuth:async (what,cookie)=>{
      if(!['session','logout'].includes(what))throw Error('fixture may not sign in');
      return auth.fetch('https://salta-auth/'+what,{method:what==='logout'?'POST':'GET',headers:cookie?{Cookie:cookie}:{}});
    },
    dispatch:(lane,init)=>{const headers=new Headers(init?.headers);if(!laneOn)headers.set('X-Fixture-Composer-Off','1');if(!recoveryOn)headers.set('X-Fixture-Recovery-Off','1');if(!refsOn)headers.set('X-Fixture-Refs-Off','1');if(!autoOn)headers.set('X-Fixture-Auto-Off','1');if(!authorOn)headers.set('X-Fixture-Author-Off','1');return mf.dispatchFetch(origin+'/salta-questoes/api/'+lane,{...init,headers});}
   };
 }catch(e){await close();throw e;}
}
