// Only synthetic, local test bridge. No public listener, deployment config or shared gateway.
import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {seedSyntheticCatalog} from '../../../tests/synthetic.mjs';
import {createSyntheticStagingGateway} from '../../../staging/gateway.mjs';
import {publishFixtures} from '../../staging/synthetic.mjs';
import {seedMedia} from './fixture.mjs';
import {cookieFrom} from '../../../authority.mjs';

const require=createRequire(new URL('../../../../../assessments-lab/package.json',import.meta.url)),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
const secret=()=>randomBytes(32).toString('base64url');
const virtual='https://questoes-staging-gateway.invalid', database='auth-catalog-browser-synthetic';
const assets={
 '/stage/':['../../staging/preview.html','text/html; charset=utf-8'],
 '/stage/questoes':['../../staging/preview.html','text/html; charset=utf-8'],
 '/stage/assets/foundation.css':['../../../../../plataforma/salta-visual/foundation.css','text/css; charset=utf-8'],
 '/stage/assets/InterVariable.woff2':['../../../../../plataforma/salta-visual/InterVariable.woff2','font/woff2'],
 '/stage/assets/logo.svg':['../../../../../plataforma/salta-visual/SALTA-logo-oficial.svg','image/svg+xml'],
 '/stage/assets/icons.svg':['../../../../../plataforma/salta-visual/icons.svg','image/svg+xml'],
 '/stage/assets/catalog-ui.css':['../../../staging/catalog-ui.css','text/css; charset=utf-8'],
 '/stage/assets/formats.css':['../../staging/formats.css','text/css; charset=utf-8'],
 '/stage/assets/media.css':['./media.css','text/css; charset=utf-8'],
 '/stage/assets/formats-ui.mjs':['./catalog-ui.mjs','text/javascript; charset=utf-8'],
 '/stage/assets/media-ui.mjs':['./media-ui.mjs','text/javascript; charset=utf-8'],
 '/stage/assets/render.mjs':['../../staging/render.mjs','text/javascript; charset=utf-8']
};
export async function startSyntheticMediaStage({enabled=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'salta-stage-catalog-'));let mf,server,on=enabled===true,origin,pass,intercept=null,interceptMedia=null;
 const count={catalog:0,logout:0,media:0};
 const close=async()=>{
   if(server?.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}
   try{await mf?.dispose();}finally{await rm(dir,{recursive:true,force:true});}
 };
 try{
   const bundle=(await build({entryPoints:[path('../../catalog-worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
   const compile=async name=>(await build({entryPoints:[path('../../'+name+'.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
   const [editor,stimulus]=await Promise.all([compile('editor-worker'),compile('stimulus-worker')]);
   const storageBinding={QUESTOES_PRIVATE_PNG:'media-browser-synthetic-v1'};
   const dbBindings={QUESTOES_CATALOG_DB:database},sessions={QUESTOES_AUTH:'auth'};
   const flags={QUESTOES_ADMITTED_ORIGIN:virtual,QUESTOES_EDITOR_PRINCIPAL_ID:'fixture-mapped-owner',QUESTOES_EDITOR_SCOPE:'inst-sul/turma-comum/periodo-um',
     QUESTOES_SYNTHETIC_EDITOR_ENABLED:'true',QUESTOES_FORMATS_EDITOR_ENABLED:'true',QUESTOES_SYNTHETIC_STIMULUS_ENABLED:'true',QUESTOES_SYNTHETIC_MEDIA_ENABLED:'true'};
   const opts=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'staging-router',modules:true,compatibilityDate:'2026-10-01',
    script:"export default {fetch(req,e){const p=new URL(req.url).pathname; return (p.startsWith('/questoes/v2/editor/')?e.EDITOR:p.startsWith('/questoes/v2/stimulus/')?e.STIMULUS:e.CATALOG).fetch(req);}}",
    serviceBindings:{EDITOR:'editor',STIMULUS:'stimulus',CATALOG:'catalog'}},{
    name:'catalog',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
      QUESTOES_ADMITTED_ORIGIN:virtual,QUESTOES_CURSOR_SIGNING_SECRET:secret(),QUESTOES_READ_ONLY_ENABLED:'true',QUESTOES_FORMATS_CATALOG_ENABLED:'true',QUESTOES_SYNTHETIC_MEDIA_ENABLED:'true'
    },serviceBindings:sessions,d1Databases:dbBindings,r2Buckets:storageBinding
   },{name:'editor',script:editor,modules:true,compatibilityDate:'2026-10-01',bindings:flags,serviceBindings:sessions,d1Databases:dbBindings,r2Buckets:storageBinding},
   {name:'stimulus',script:stimulus,modules:true,compatibilityDate:'2026-10-01',bindings:flags,serviceBindings:sessions,d1Databases:dbBindings,r2Buckets:storageBinding},{
    name:'auth',script:readFileSync(path('../../../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
    durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
   }]});
   opts.isolatedResourcePersistencePath=dir;opts.resourcePersistencePath=dir;mf=new Miniflare(opts);
   const db=await mf.getD1Database('QUESTOES_CATALOG_DB','catalog');
   for(const stmt of readFileSync(path('../../../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1))
     await db.exec(stmt.trim().replace(/\s+/gu,' '));
   await seedSyntheticCatalog(db);
   for(const [file,divider,batch] of [
     ['../../../editor/0003_editorial_pilot.sql','-- qed:statement',false],
     ['../../0004_projection_families.sql','-- qfmt:statement',false],
     ['../../0005_add_response_primitives.sql','-- qfmt:statement',true],
     ['../../0006_structured_wrappers.sql','-- qfmt:statement',true],
     ['../../0007_shared_stimulus.sql','-- qstim:statement',true],
     ['../0008_contextual_png.sql','-- qmd:statement',true]
   ]){
     const pending=readFileSync(path(file),'utf8').split(divider).slice(1).map(x=>db.prepare(x.trim()));
     if(batch)await db.batch(pending);else for(const stmt of pending)await stmt.run();
   }
   await db.prepare('UPDATE qmd_switch SET enabled=1 WHERE id=1').run();
   const objects=await mf.getR2Bucket('QUESTOES_PRIVATE_PNG','catalog');
   // Give the synthetic teacher a second exact scope solely to test scope-change cancellation.
   await db.prepare("INSERT INTO qac_grants SELECT 'fixture-teacher-b',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-a' AND class_id='turma-dois'").run();
   const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'), storage=ns.get(ns.idFromName('salta-professor-sessions'));
   const auth=await mf.getWorker('auth');
   const newSession=async user=>{
     if(!['teacher-a','teacher-b','mapped-owner','no-entitlement','student','unknown'].includes(user))throw Error('Only named synthetic identities.');
     const token=secret(),created=await storage.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({
       id:token,user:'synthetic-'+user,expiresAt:Math.floor(Date.now()/1000)+1800
     })});
     if(created.status!==204)throw Error('Synthetic session creation failed.');
     return token;
   };
   const seedIdentity='__Host-salta_session='+await newSession('mapped-owner');
   const nativeFixtureRequest=(lane,cookie,scope,body)=>{
     const url=new URL(virtual+'/questoes/v2'+lane);
     for(const [k,v] of Object.entries(scope))url.searchParams.set(k,v);
     return mf.dispatchFetch(url,{method:'POST',headers:{Origin:virtual,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
   };
   await publishFixtures({db,actor:seedIdentity,request:nativeFixtureRequest});
   const media=await seedMedia({db,objects,actor:seedIdentity,request:nativeFixtureRequest});
   const cert=join(dir,'synthetic-cert.pem'), key=join(dir,'synthetic-key.pem');
   execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
     '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000});
   server=createServer({cert:await readFile(cert),key:await readFile(key)},async(req,res)=>{
     try{
       if(req.headers.host!==new URL(origin).host){res.writeHead(403,{'Cache-Control':'no-store'});res.end();return;}
       const h=new Headers();
       for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')h.set(name,value);
       const request=new Request(new URL(req.url,origin),{headers:h,method:req.method});
       const response=await pass(request);
       res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
     }catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'staging_unavailable'}));}
   });
   await new Promise((r,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',r);});
   origin='https://127.0.0.1:'+server.address().port;
   const catalog=createSyntheticStagingGateway({origin,upstreamOrigin:virtual,allowlistedAssets:assets,
    assetBytes:async file=>{
      const bytes=await readFile(path(file));if(!file.endsWith('/preview.html'))return bytes;
      return bytes.toString('utf8').replace('</head>','<link rel="stylesheet" href="/stage/assets/media.css"></head>');
    },enabled:()=>on,
    catalogFetch:async r=>{
      if(new URL(r.url).origin!==virtual)throw Error('Non-local dispatch denied.');
      count.catalog++;
      const u=new URL(r.url);u.pathname=u.pathname.replace('/questoes/v1/','/questoes/v2/');
      const x=await mf.dispatchFetch(u,{method:r.method,headers:Object.fromEntries(r.headers)});
      if(intercept)await intercept(u,x.status);
      return x;
    },authFetch:r=>{count.logout++;return auth.fetch(r);}
   });
   pass=async req=>{
    const u=new URL(req.url);
    if(u.pathname!=='/stage/api/catalog/media'){
      const response=await catalog(req);
      if(!['/stage/','/stage/questoes'].includes(u.pathname))return response;
      const headers=new Headers(response.headers),policy=headers.get('Content-Security-Policy');
      if(policy)headers.set('Content-Security-Policy',policy.replace("img-src 'self'","img-src 'self' blob:"));
      return new Response(response.body,{status:response.status,headers});
    }
    const deny=s=>new Response(null,{status:s,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
    const sender=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
    if(u.origin!==origin||sender&&sender!==origin||site&&!['same-origin','none'].includes(site))return deny(403);
    if(req.method!=='GET')return deny(405);
    if(!on)return deny(503);
    let cookie;
    try{cookie=cookieFrom(req);}catch{return deny(401);}
    count.media++;
    const target=new URL('/questoes/v2/catalog/media'+u.search,virtual);
    const r=await mf.dispatchFetch(target,{headers:{Cookie:cookie,Origin:virtual,Accept:'image/png'}});
    if(interceptMedia)await interceptMedia(target,r.status);
    if(!on)return deny(503);
    return r;
   };
   return {
    origin,close,counts:()=>({...count}),setEnabled:value=>{on=value===true;},
    holdCatalog:fn=>{intercept=fn;},
    newSession,holdMedia:fn=>{interceptMedia=fn;},...media
   };
 }catch(err){await close();throw err;}
}
