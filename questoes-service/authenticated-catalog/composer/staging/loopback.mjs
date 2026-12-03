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
import {seedSyntheticCatalog} from '../../tests/synthetic.mjs';
import {createSyntheticStagingGateway} from '../../staging/gateway.mjs';
import {createComposerBridge} from './gateway.mjs';

const require=createRequire(new URL('../../../../assessments-lab/package.json',import.meta.url)),{Miniflare,convertV4MiniflareOptions}=require('miniflare'),{build}=require('esbuild');
const path=s=>fileURLToPath(new URL(s,import.meta.url));
const secret=()=>randomBytes(32).toString('base64url');
const virtual='https://questoes-staging-gateway.invalid', database='auth-catalog-browser-synthetic';
const assets={
 '/stage/':['../../staging/catalog-preview.html','text/html; charset=utf-8'],
 '/stage/montador':['./composer.html','text/html; charset=utf-8'],
 '/stage/assets/composer.css':['./composer.css','text/css; charset=utf-8'],
 '/stage/assets/composer-ui.mjs':['./composer-ui.mjs','text/javascript; charset=utf-8'],
 '/stage/questoes':['../../staging/catalog-preview.html','text/html; charset=utf-8'],
 '/stage/assets/foundation.css':['../../../../plataforma/salta-visual/foundation.css','text/css; charset=utf-8'],
 '/stage/assets/InterVariable.woff2':['../../../../plataforma/salta-visual/InterVariable.woff2','font/woff2'],
 '/stage/assets/logo.svg':['../../../../plataforma/salta-visual/SALTA-logo-oficial.svg','image/svg+xml'],
 '/stage/assets/icons.svg':['../../../../plataforma/salta-visual/icons.svg','image/svg+xml'],
 '/stage/assets/catalog-ui.css':['../../staging/catalog-ui.css','text/css; charset=utf-8'],
 '/stage/assets/catalog-ui.mjs':['../../staging/catalog-ui.mjs','text/javascript; charset=utf-8']
};
export async function startSyntheticComposerStage({enabled=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'salta-stage-catalog-'));let mf,server,on=enabled===true,origin,pass,intercept=null;
 const count={catalog:0,composer:0,logout:0};
 const close=async()=>{
   if(server?.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}
   try{await mf?.dispose();}finally{await rm(dir,{recursive:true,force:true});}
 };
 try{
   const bundle=(await build({entryPoints:[path('../../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
   const composer=(await build({entryPoints:[path('../worker.mjs')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
   const opts=convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{name:'fixture-router',modules:true,compatibilityDate:'2026-10-01',
    script:"export default {fetch(request, env) { return (new URL(request.url).pathname.startsWith('/questoes/v1/composer/') ? env.COMPOSER : env.CATALOG).fetch(request); }}",
    serviceBindings:{COMPOSER:'composer',CATALOG:'catalog'}},{
    name:'catalog',script:bundle,modules:true,compatibilityDate:'2026-10-01',bindings:{
      QUESTOES_ADMITTED_ORIGIN:virtual,QUESTOES_CURSOR_SIGNING_SECRET:secret(),QUESTOES_READ_ONLY_ENABLED:'true'
    },serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:database}
   },{name:'composer',script:composer,modules:true,compatibilityDate:'2026-10-01',bindings:{QUESTOES_ADMITTED_ORIGIN:virtual,QUESTOES_COMPOSER_ENABLED:'true'},
    serviceBindings:{QUESTOES_AUTH:'auth'},d1Databases:{QUESTOES_CATALOG_DB:database}}, {
    name:'auth',script:readFileSync(path('../../../../auth-worker/worker.js'),'utf8'),modules:true,compatibilityDate:'2026-09-29',
    durableObjects:{SESSIONS:{className:'SessionStore',useSQLite:true}}
   }]});
   opts.isolatedResourcePersistencePath=dir;opts.resourcePersistencePath=dir;mf=new Miniflare(opts);
   const db=await mf.getD1Database('QUESTOES_CATALOG_DB','catalog');
   for(const stmt of readFileSync(path('../../migrations/0001_catalog_local.sql'),'utf8').split('-- qac:statement').slice(1))
     await db.exec(stmt.trim().replace(/\s+/gu,' '));
   await seedSyntheticCatalog(db);
   for(const stmt of readFileSync(path('../0002_composer_drafts.sql'),'utf8').split('-- qcp:statement').slice(1))
     await db.exec(stmt.trim().replace(/\s+/gu,' '));
   const ns=await mf.getDurableObjectNamespace('SESSIONS','auth'), storage=ns.get(ns.idFromName('salta-professor-sessions'));
   const auth=await mf.getWorker('auth');
   const cert=join(dir,'synthetic-cert.pem'), key=join(dir,'synthetic-key.pem');
   execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
     '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000});
   server=createServer({cert:await readFile(cert),key:await readFile(key)},async(req,res)=>{
     try{
       if(req.headers.host!==new URL(origin).host){res.writeHead(403,{'Cache-Control':'no-store'});res.end();return;}
       const h=new Headers();
       for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')h.set(name,value);
       const chunks=[];let bytes=0;
       if(req.method==='POST')for await(const chunk of req){bytes+=chunk.length;if(bytes>24000){res.writeHead(413,{'Cache-Control':'no-store'});res.end();return;}chunks.push(chunk);}
       const request=new Request(new URL(req.url,origin),{headers:h,method:req.method,...(bytes?{body:Buffer.concat(chunks)}:{})});
       const response=await pass(request);
       res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
     }catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'staging_unavailable'}));}
   });
   await new Promise((r,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',r);});
   origin='https://127.0.0.1:'+server.address().port;
   const catalog=createSyntheticStagingGateway({origin,upstreamOrigin:virtual,allowlistedAssets:assets,
    assetBytes:file=>readFile(path(file)),enabled:()=>true,
    catalogFetch:async r=>{
      if(new URL(r.url).origin!==virtual)throw Error('Non-local dispatch denied.');
      count.catalog++;
      const x=await mf.dispatchFetch(r.url,{method:r.method,headers:Object.fromEntries(r.headers)});
      return x;
    },authFetch:r=>{count.logout++;return auth.fetch(r);}
   });
   pass=createComposerBridge({origin,existing:catalog,enabled:()=>on,dispatch:async (url,init)=>{
     if(new URL(url).origin!==virtual)throw Error('Non-local dispatch denied.');
     count.composer++;const r=await mf.dispatchFetch(url,init);
     return intercept?await intercept(new URL(url),init,r):r;
   }});
   return {
    origin,close,counts:()=>({...count}),setEnabled:value=>{on=value===true;},
    interceptComposer:fn=>{intercept=fn;},
    grantSharedSyntheticScope:()=>db.prepare("INSERT INTO qac_grants SELECT 'fixture-teacher-b',institution_id,class_id,period_id,enabled,epoch,expires_at FROM qac_grants WHERE principal_id='fixture-teacher-a' AND class_id='turma-comum'").run(),
    newSession:async user=>{
      if(!['teacher-a','teacher-b','mapped-owner','no-entitlement','student','unknown'].includes(user))throw Error('Only named synthetic identities.');
      const token=secret(),created=await storage.fetch('https://sessions/create',{method:'POST',body:JSON.stringify({
        id:token,user:'synthetic-'+user,expiresAt:Math.floor(Date.now()/1000)+1800
      })});
      if(created.status!==204)throw Error('Synthetic session creation failed.');
      return token;
    },
    withdrawSyntheticRevision:()=>db.prepare('UPDATE qac_live SET state=? WHERE institution_id=? AND class_id=? AND period_id=? AND id=?')
      .bind('withdrawn','inst-norte','turma-comum','periodo-um','q-001').run()
   };
 }catch(err){await close();throw err;}
}
