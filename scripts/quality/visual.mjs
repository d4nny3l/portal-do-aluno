import assert from 'node:assert/strict';
import {cpus} from 'node:os';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {widths,engines,screens,compareReferences} from './visual-contract.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const out=process.env.SALTA_VISUAL_OUT;
const modulePath=process.env.SALTA_PLAYWRIGHT_MODULE;
assert.ok(out&&modulePath,'Informe SALTA_VISUAL_OUT e SALTA_PLAYWRIGHT_MODULE');
mkdirSync(out,{recursive:true});
const playwright=await import(pathToFileURL(modulePath).href);
const tracked=new Set(execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0'));
const types={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon'};
// Extra samples are isolated from the official capture map and PNGs.
const base=process.env.GITHUB_HEAD_REF==='feat/quest-professor-login-local'
  ?process.env.SALTA_QUALITY_BASE:undefined;
if(base){
  assert.match(base,/^[a-f0-9]{40}$/);
  assert.equal(execFileSync('git',['rev-parse','HEAD^1'],{cwd:root,encoding:'utf8'}).trim(),base);
}
let sample=null;
const server=createServer((req,res)=>{
  try{
    let rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/,'');
    if(!rel||rel.endsWith('/'))rel+='index.html';
    const type=types[path.extname(rel)];
    if(req.method!=='GET'||!type||!tracked.has(rel))throw Error('not allowed');
    const bytes=sample?.source==='base'
      ?execFileSync('git',['show',base+':'+rel],{cwd:root,maxBuffer:8*1024*1024})
      :readFileSync(path.join(root,rel));
    if(sample)sample.assets[rel]=createHash('sha256').update(bytes).digest('hex');
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
    res.end(bytes);
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const origin='http://127.0.0.1:'+server.address().port;
const report={head:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),synthetic:true,productionRequests:0,captures:{},cases:[],failures:[],comparison:null};
try{
  for(const engine of engines){
    const browser=await playwright[engine].launch({headless:true});
    try{
      const cases=widths.flatMap(width=>screens.map(screen=>({width,screen})));
      if(engine==='chromium'&&base){
        report.loginDiagnostics={base,browser:browser.version(),cpu:cpus()[0]?.model,arch:process.arch,samples:[]};
        const screen=screens.find(x=>x.id==='professor-login');
        for(const width of widths)for(const [index,source] of ['base','candidate','candidate','base'].entries())
          cases.push({width,screen,probe:{width,index,source,assets:{}}});
      }
      for(const {width,screen,probe} of cases){
        sample=probe;
        const key=engine+'-'+width+'-'+screen.id;
        const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},deviceScaleFactor:1,locale:'pt-BR',timezoneId:'UTC',reducedMotion:'reduce',serviceWorkers:'block',colorScheme:'light'});
        const errors=[],blocked=[],bad=[];
        try{
          await ctx.route('**/*',async route=>{
            const req=route.request(),u=new URL(req.url());
            if(u.origin===origin)return route.continue();
            // Only synthetic, unauthenticated responses; no credential or login operation.
            if(u.hostname==='challenges.cloudflare.com'&&u.pathname==='/turnstile/v0/api.js'){
              return route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:()=>1,reset:()=>{},execute:()=>{}}'});
            }
            if(u.protocol==='https:'&&u.hostname==='salta-stats.dannyel-moises.workers.dev'&&u.pathname==='/auth/session'&&req.method()==='GET'){
              // Keep the synthetic session check pending until the login font
              // has rendered. Do not race the removal of the loading overlay
              // against the first layout with the local webfont.
              if(engine==='chromium'&&screen.id==='professor-login'){
                const frame=req.frame();
                await frame.waitForLoadState('domcontentloaded',{timeout:15000});
                await frame.evaluate(async()=>{
                  const fonts=await document.fonts.load('16px SaltaInter');
                  if(!fonts.length)throw Error('Fonte do Professor indisponível');
                  await document.fonts.ready;
                  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
                });
              }
              return route.fulfill({json:{authenticated:false},headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'}});
            }
            blocked.push(u.origin+u.pathname);
            return route.abort();
          });
          const page=await ctx.newPage();
          page.on('pageerror',e=>errors.push(e.message));
          page.on('response',r=>{if(r.url().startsWith(origin+'/')&&r.status()>=400)bad.push(new URL(r.url()).pathname)});
          const response=await page.goto(origin+screen.path,{waitUntil:'load',timeout:20000});
          assert.equal(response.status(),200);
          await page.locator(screen.selector).first().waitFor({state:screen.attached?'attached':'visible',timeout:15000});
          // The form exists even while verificarSessao() is still pending.
          // Capture the signed-out view only after the native shell settles.
          if(screen.id==='professor-login'){
            await page.waitForFunction(()=>document.getElementById('sessionLoading')?.hidden===true
              &&document.getElementById('appShell')?.hidden===true
              &&document.getElementById('loginScreen')?.hidden===false,null,{timeout:15000});
            await page.locator('#erro').waitFor({state:'hidden',timeout:15000});
            await page.evaluate(async()=>{
              await document.fonts.ready;
              await Promise.all([...document.querySelectorAll('#loginScreen img')].map(img=>img.decode()));
              await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
            });
          }
          await page.evaluate(()=>document.fonts.ready);
          const metrics=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
          assert.ok(metrics.document<=metrics.viewport+2,'Overflow horizontal: '+JSON.stringify(metrics));
          assert.deepEqual(errors,[],'Erros de JavaScript');
          assert.deepEqual(bad,[],'Recursos locais ausentes');
          assert.deepEqual(blocked,[],'Solicitações externas não previstas (bloqueadas)');
          const filename=probe?'diagnostic-'+key+'-'+probe.index+'-'+probe.source:key;
          const png=await page.screenshot({path:path.join(out,filename+'.png'),animations:'disabled',caret:'hide',fullPage:false,timeout:15000});
          const digest=createHash('sha256').update(png).digest('hex');
          if(probe){
            const fields=await page.locator('#loginForm input').evaluateAll(nodes=>
              nodes.map(el=>el.getBoundingClientRect().toJSON()));
            report.loginDiagnostics.samples.push({...probe,digest,fields});
            continue;
          }
          report.captures[key]=digest;
          report.cases.push({key,metrics,status:'PASS'});
        }catch(e){report.failures.push({key,error:e.message,errors,bad,blocked});}
        finally{await ctx.close();}
      }
    }finally{await browser.close();}
  }
  if(!report.failures.length){
    const reference=JSON.parse(readFileSync(new URL('./visual-references.json',import.meta.url),'utf8'));
    report.comparison=compareReferences(reference,report.captures);
    if(report.comparison.status==='MISMATCH')report.failures.push({error:'Regressão visual: '+report.comparison.mismatches.join(', ')});
  }
}catch(e){report.failures.push({error:e.message});}
finally{
  await new Promise(resolve=>server.close(resolve));
  writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
if(report.failures.length)process.exitCode=1;
else if(report.comparison.status==='PENDING_OWNER_APPROVAL')console.log('::warning::Capturas e responsividade passaram; comparação visual NÃO HOMOLOGADA (0 comparações).');
