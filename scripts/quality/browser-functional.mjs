import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import worker from '../../stats-worker/worker.js';
import {fixture} from '../../stats-worker/tests/support/d04-fixture.mjs';
import {inlineEvidence,usedRanges,scriptOffset} from './inline-coverage.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const out=process.env.SALTA_FUNCTIONAL_OUT,modulePath=process.env.SALTA_PLAYWRIGHT_MODULE;
assert.ok(out&&modulePath);
mkdirSync(out,{recursive:true});
const {chromium}=await import(pathToFileURL(modulePath).href);
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const tracked=new Set(git('ls-files','-z').split('\0').filter(Boolean));
const types={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon'};
const server=createServer((req,res)=>{
  try{
    let rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/,'');
    if(!rel||rel.endsWith('/'))rel+='index.html';
    if(req.method!=='GET'||!types[path.extname(rel)]||!tracked.has(rel))throw Error('not allowed');
    res.writeHead(200,{'Content-Type':types[path.extname(rel)],'Cache-Control':'no-store'});
    res.end(readFileSync(path.join(root,rel)));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
const report={candidate:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),synthetic:true,productionRequests:0,authentication:'fixture only; no real Auth or Turnstile',cases:[],inlineCoverage:[],failures:[]};
let browser;
try{
  browser=await chromium.launch();
  for(const width of [390,1440]){
    const f=fixture();
    const db=f.db;
    db.sqlite.exec('CREATE TABLE alunos(codigo TEXT PRIMARY KEY,nome TEXT,turma TEXT,bimestre1_avaliacoes TEXT,bimestre2_avaliacoes TEXT,bimestre3_avaliacoes TEXT,bimestre4_avaliacoes TEXT)');
    db.sqlite.prepare('INSERT INTO alunos VALUES(?,?,?,?,?,?,?)').run('2026SYN','Aluno Sintético','Turma sintética A','[]','[]','[]','[]');
    const env={...f.env,DB:db,PROFESSOR_DISPLAY_NAME:'Professor Sintético'};
    const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',locale:'pt-BR',timezoneId:'UTC'});
    const calls=[],blocked=[],errors=[];
    let signedIn=false;
    const cors={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,PUT,OPTIONS','access-control-allow-headers':'content-type'};
    try{
      await ctx.route('**/*',async route=>{
        const req=route.request(),u=new URL(req.url()),method=req.method();
        if(u.origin===origin)return route.continue();
        if(u.hostname==='challenges.cloudflare.com'&&u.pathname==='/turnstile/v0/api.js')return route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(s,o)=>{window.__fixture=o;return 1},execute:()=>window.__fixture.callback("synthetic-token"),reset:()=>{}}'});
        // Exporting XLSX is outside this read-only Diary journey.
        if(u.href==='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js')return route.fulfill({contentType:'application/javascript',body:'/* XLSX export not exercised in this isolated journey */'});
        if(u.origin!=='https://salta-stats.dannyel-moises.workers.dev'){blocked.push(u.origin+u.pathname);return route.abort();}
        if(method==='OPTIONS')return route.fulfill({status:204,headers:cors});
        calls.push(method+' '+u.pathname);
        const json=(data,status=200)=>route.fulfill({status,headers:cors,json:data});
        if(u.pathname==='/auth/session'&&method==='GET')return json({authenticated:signedIn});
        if(u.pathname==='/auth/login'&&method==='POST'){
          const body=req.postDataJSON();
          if(body.username!=='professor-sintetico'||body.password!=='fixture-only'||body.turnstileToken!=='synthetic-token')return json({ok:false},401);
          signedIn=true;return json({ok:true});
        }
        if(u.pathname==='/auth/logout'&&method==='POST'){signedIn=false;return json({ok:true});}
        if(u.pathname==='/public/student-lookup'&&method==='POST'){
          const b=req.postDataJSON();if(b.codigo!=='2026SYN'||b.turnstileToken!=='synthetic-token')return json({error:'Fixture inválida'},400);
          return json({codigo:'2026SYN',nome:'Aluno Sintético',turma:'Turma sintética A',bimestre1_media:7,bimestre1_status:'concluido'});
        }
        const permitted=new Set(['GET /diario/resumo','GET /comms/teacher/announcements','POST /comms/teacher/announcement','GET /comms/student','POST /comms/student/read','GET /public/grade-rule','GET /comms/teacher/announcement-readers']);
        if(!permitted.has(method+' '+u.pathname)){blocked.push(method+' '+u.pathname);return route.abort();}
        const response=await worker.fetch(new Request('https://salta-functional.test'+u.pathname+u.search,{method,headers:{Origin:'https://d4nny3l.github.io','Content-Type':'application/json',...(signedIn?{Cookie:'synthetic=valid'}:{})},...(req.postData()?{body:req.postData()}:{})}),env);
        return route.fulfill({status:response.status,headers:{...cors,'content-type':'application/json'},body:await response.text()});
      });
      const page=await ctx.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
      async function inspect(file,action,nav){
        const cdp=await ctx.newCDPSession(page);
        const parsed=new Map();
        cdp.on('Debugger.scriptParsed',event=>parsed.set(event.scriptId,event));
        await cdp.send('Debugger.enable');
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:true});
        try{
          if(nav)await nav();else await page.goto(origin+'/'+file);
          await action();
          const html=readFileSync(path.join(root,file),'utf8');
          const normalized=html.replace(/\r\n?/g,'\n');
          const url=page.url();
          const measured=await cdp.send('Profiler.takePreciseCoverage');
          const entries=[],sourceDiagnostics=[];
          for(const entry of measured.result){
            const meta=parsed.get(entry.scriptId);
            if(!meta||meta.url!==url)continue;
            const {scriptSource:text}=await cdp.send('Debugger.getScriptSource',{scriptId:entry.scriptId});
            if(typeof text!=='string')continue;
            const sourceOffset=scriptOffset(normalized,meta.startLine,meta.startColumn);
            const exact=normalized.slice(sourceOffset,sourceOffset+text.length)===text;
            sourceDiagnostics.push({startLine:meta.startLine,startColumn:meta.startColumn,length:text.length,exact});
            if(exact)entries.push({url,text,sourceOffset,ranges:usedRanges(entry.functions,text.length)});
          }
          const result=inlineEvidence(html,url,entries);
          report.inlineCoverage.push({width,file,...result,sourceDiagnostics});
          assert.ok(result.scripts.some(s=>s.status==='EXERCISED'),'No inline source identified: '+file+' '+JSON.stringify(sourceDiagnostics));
        }finally{
          await cdp.send('Profiler.stopPreciseCoverage');
          await cdp.detach();
        }
      }
      await inspect('plataforma/professor.html',async()=>{
        await page.locator('#loginForm').waitFor();
        await page.locator('#usuario').fill('professor-sintetico');
        await page.locator('#senha').fill('fixture-only');
        await page.locator('#loginForm button[type=submit]').click();
        await page.locator('#appShell').waitFor();
        assert.equal(await page.locator('#loginScreen').isVisible(),false);
      });
      await inspect('plataforma/mensagens.html',async()=>{
        await page.locator('#app').waitFor();
        await page.locator('#announcementList').getByText('Nenhum aviso publicado ainda.',{exact:false}).waitFor();
        await page.locator('#announcementTitle').fill('Aviso sintético DEC64');
        await page.locator('#announcementBody').fill('Comunicado exclusivamente de teste.');
        await page.locator('#publishButton').click();
        await page.locator('#announcementList').getByText('Aviso sintético DEC64',{exact:true}).waitFor();
        assert.equal(await page.locator('#statAnnouncements').textContent(),'1');
      },()=>page.locator('.module-card[href="./mensagens.html"]').click());
      await inspect('index.html',async()=>{
        await page.locator('#studentCode').fill('2026SYN');await page.locator('#lookupButton').click();
        await page.getByRole('button',{name:'Marcar como lido',exact:true}).waitFor();
        assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM salta_comms_announcement_reads').get().n,0);
        await page.getByRole('button',{name:'Marcar como lido',exact:true}).click();
        await page.getByRole('button',{name:'Lido ✓',exact:true}).waitFor();
        assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM salta_comms_announcement_reads').get().n,1);
      });
      await inspect('plataforma/mensagens.html',async()=>{
        await page.locator('#announcementList').getByText('Leituras registradas: 1 de 1 destinatários').waitFor();
        await page.getByRole('button',{name:'Ver quem leu'}).click();
        await page.locator('.reader-list').getByText('Aluno Sintético',{exact:false}).waitFor();
      });
      await inspect('plataforma/diario-teste.html',async()=>{
        await page.waitForFunction(()=>document.querySelector('#metricStudents')?.textContent==='60');
        assert.equal(await page.locator('#metricClasses').textContent(),'3');
      });
      await inspect('plataforma/estatistica.html',async()=>{
        await page.locator('body.auth-ready').waitFor();
        assert.ok(await page.locator('a.reports-card').count()>=3);
      });
      assert.deepEqual(errors,[],'Unexpected browser exceptions');
      assert.deepEqual(blocked,[],'Unexpected routes were blocked');
      report.cases.push({width,status:'PASS',calls});
    }catch(e){report.failures.push({width,error:e.message,errors,blocked,calls});}
    finally{await ctx.close();db.sqlite.close();}
  }
}catch(e){report.failures.push({error:e.message});}
finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
  writeFileSync(path.join(out,'functional-browser-report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
if(report.failures.length)process.exitCode=1;
