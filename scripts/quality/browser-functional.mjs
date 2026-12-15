import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import worker from '../../stats-worker/worker.js';
import {fixture} from '../../stats-worker/tests/support/d04-fixture.mjs';
import {inlineEvidence,usedRanges,scriptOffset,consolidateInline} from './inline-coverage.mjs';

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
    db.sqlite.exec('CREATE TABLE alunos(codigo TEXT PRIMARY KEY,nome TEXT,turma TEXT,ultima_atualizacao TEXT,'+Array.from({length:4},(_,i)=>['status TEXT','media REAL','vistos REAL','avaliacoes TEXT'].map(field=>'bimestre'+(i+1)+'_'+field).join(',')).join(',')+')');
    const seedStudent=(code,name,cls,grades)=>db.sqlite.prepare('INSERT INTO alunos VALUES('+Array(20).fill('?').join(',')+')').run(code,name,cls,'2026-11-10',...Array.from({length:4},(_,i)=>[grades[i]===null?'nao_iniciado':'concluido',grades[i],grades[i]===null?null:i+1,JSON.stringify(grades[i]===null?[]:[{nome:'Avaliação sintética '+(i+1),pontos:grades[i]}])]).flat());
    seedStudent('2026SYN','Aluno Sintético','Turma sintética A',[6,7,8,9]);
    const env={...f.env,DB:db,PROFESSOR_DISPLAY_NAME:'Professor Sintético'};
    // Seed academic data through the real Diary API, not its report formula.
    // Values are synthetic and this memory database is created per viewport.
    const academic=async(route,body,method,status)=>{
      const r=await f.call(route,{method,body});
      assert.equal(r.status,status,JSON.stringify(r.body));return r.body;
    };
    for(const item of [
      {title:'Prova sintética DEC64',component:'prova',max_score:5,score:4},
      {title:'Estudo sintético DEC64',component:'estudo_dirigido',max_score:3,score:1},
      {title:'Recuperação sintética DEC64',component:'recuperacao_estudo',max_score:3,score:3},
      {title:'Visto sintético DEC64',component:'caderno',max_score:0,kind:'visto',completed:true}
    ]){
      const created=await academic('/itens',{class_id:1,period:4,title:item.title,component:item.component,max_score:item.max_score,kind:item.kind||'avaliacao',...(item.kind==='visto'?{activity_date:'2026-11-09'}:{})},'POST',201);
      await academic('/notas',{item_id:created.id,registros:[{student_id:1,...(item.kind==='visto'?{completed:true}:{score:item.score})}]},'PUT',200);
    }
    const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',locale:'pt-BR',timezoneId:'UTC'});
    const calls=[],blocked=[],errors=[];
    let signedIn=false;
    const cors={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,PUT,OPTIONS','access-control-allow-headers':'content-type'};
    try{
      await ctx.route('**/*',async route=>{
        const req=route.request(),u=new URL(req.url()),method=req.method();
        if(u.origin===origin)return route.continue();
        if(u.hostname==='challenges.cloudflare.com'&&u.pathname==='/turnstile/v0/api.js')return route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(s,o)=>{window.__fixture=o;return 1},execute:()=>window.__fixture.callback("synthetic-token"),reset:()=>{}}'});
        // Exporting XLSX is outside this Diary journey.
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
          return json(db.sqlite.prepare('SELECT * FROM alunos WHERE codigo=?').get(b.codigo));
        }
        const permitted=new Set(['GET /diario/resumo','GET /diario/alunos','GET /diario/frequencia/ocorrencias','GET /diario/frequencia/contrato','GET /diario/frequencia/ocorrencias/rascunho','POST /diario/frequencia/ocorrencias','GET /diario/relatorios','GET /comms/teacher/announcements','POST /comms/teacher/announcement','GET /comms/student','POST /comms/student/read','GET /public/grade-rule','GET /comms/teacher/announcement-readers','GET /admin/turmas','GET /admin/alunos','GET /admin/aluno','GET /admin/turma-estatistica','GET /admin/estatistica-global','GET /admin/acessos-alunos']);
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
      await page.clock.setFixedTime(new Date('2026-11-10T12:00:00Z'));
      await inspect('plataforma/diario-teste.html',async()=>{
        await page.waitForFunction(()=>document.querySelector('#metricStudents')?.textContent==='60');
        assert.equal(await page.locator('#metricClasses').textContent(),'3');
        await page.locator('#quickClasses [data-open-class="1"]').click();
        await page.locator('#section-turma [data-class-action="frequencia"]').click();
        await page.locator('#entryPeriodTabs [data-period="4"]').click();
        const occurrence=page.locator('#attendanceCalendar [data-open-occurrence*="2026-11-09"]').filter({hasText:'08:00–08:50'});
        await occurrence.waitFor();
        await occurrence.click();
        const editor=page.locator('#attendanceEditor');
        await editor.locator('[data-confirm-attendance]').first().waitFor();
        assert.deepEqual(f.counts(),{sessions:0,records:0,receipts:0});
        for(const id of [4,12,27]){
          const mark=editor.locator('[data-toggle-attendance][data-student="'+id+'"]').first();
          await mark.click();
          await page.waitForFunction(id=>document.querySelector('#attendanceEditor [data-toggle-attendance][data-student="'+id+'"]')?.textContent==='F',id);
        }
        assert.deepEqual(f.counts(),{sessions:0,records:0,receipts:0});
        await editor.locator('[data-confirm-attendance]').first().click();
        await page.getByText('Chamada confirmada: 27 presente(s), 3 falta(s).',{exact:true}).waitFor();
        assert.deepEqual(f.counts(),{sessions:1,records:30,receipts:1});
        assert.deepEqual(db.sqlite.prepare('SELECT student_id FROM salta_diario_lesson_records WHERE present=0 ORDER BY student_id').all().map(r=>r.student_id),[4,12,27]);
        await page.locator('#attendanceBack').click();
        await occurrence.getByText('Lançada · 27 de 30',{exact:true}).waitFor();
        await page.locator('#section-lancamentos [data-open-section="turma"]').click();
        await page.locator('#section-turma [data-open-section="inicio"]').click();
        await page.locator('#section-inicio [data-open-section="relatorios"]').click();
        await page.locator('#reportClasses [data-report-class="1"]').click();
        await page.locator('#reportPeriod').selectOption('4');
        await page.waitForFunction(()=>{
          const row=[...document.querySelectorAll('#reportTable tbody tr')].find(r=>r.cells[0]?.textContent==='Pessoa Sintética 1');
          return row?.cells[row.cells.length-1]?.textContent==='9,0';
        });
        assert.equal(await page.locator('#reportTable tbody tr').count(),30);
        assert.equal(await page.locator('#reportTable tbody').getByText('Pessoa Sintética 31',{exact:true}).count(),0);
      });
      await inspect('plataforma/estatistica.html',async()=>{
        await page.locator('body.auth-ready').waitFor();
        assert.ok(await page.locator('a.reports-card').count()>=3);
      });
      // The legacy public portal dataset and Diary have distinct stores.
      // Exercise the real statistics contracts using a shared synthetic
      // public fixture; no claim of automatic Diary-to-legacy synchronization.
      seedStudent('2026SYNB','Aluno Sintético B','Turma sintética A',[4,5,6,7]);
      seedStudent('2026SYNE','Aluno Sintético EJA','Turma sintética EJA',[5,7,null,null]);
      // The real /comms/student request from the earlier journey already
      // persisted one visit. Preserve it and seed only the second student.
      assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM salta_student_access_logs WHERE student_code=?').get('2026SYN').n,1);
      db.sqlite.prepare("INSERT INTO salta_student_access_logs(student_code,accessed_at) VALUES(?,datetime('now'))").run('2026SYNB');
      await inspect('plataforma/estatistica-individual.html',async()=>{
        await page.locator('#turma option[value="Turma sintética A"]').waitFor({state:'attached'});
        await page.locator('#turma').selectOption('Turma sintética A');
        await page.locator('#alunoSelect').selectOption('2026SYN');
        await page.waitForFunction(()=>document.querySelector('#pFinal')?.textContent==='7,5');
        assert.equal(await page.locator('#bimTabs button').count(),4);
        await page.locator('#bimTabs button').nth(3).click();
        assert.equal(await page.locator('#bim4 .summary-card strong').first().textContent(),'9,0');
        await page.locator('#bim4').getByText('Avaliação sintética 4',{exact:true}).waitFor();
      });
      await inspect('plataforma/estatistica-turma.html',async()=>{
        await page.locator('#turma option[value="Turma sintética A"]').waitFor({state:'attached'});
        await page.locator('#periodo').selectOption('final');
        await page.locator('#turma').selectOption('Turma sintética A');
        await page.waitForFunction(()=>document.querySelector('#mMedia')?.textContent==='6,5');
        assert.equal(await page.locator('#mTotal').textContent(),'2');
        assert.equal(await page.locator('#students tr').count(),2);
        assert.equal(await page.locator('#mMaior').textContent(),'7,5');
        assert.equal(await page.locator('#mMenor').textContent(),'5,5');
        await page.locator('#turma').selectOption('__GLOBAL__');
        await page.waitForFunction(()=>document.querySelector('#gTotal')?.textContent==='3');
        assert.equal(await page.locator('#globalClasses tr').count(),2);
        assert.equal(await page.locator('#globalStudents tr').count(),3);
        assert.equal(await page.locator('#gMedia').textContent(),'6,3');
      });
      await inspect('plataforma/estatistica-acessos.html',async()=>{
        await page.waitForFunction(()=>document.querySelector('#totalAccesses')?.textContent==='2');
        assert.equal(await page.locator('#rows tr').count(),2);
        await page.locator('#classFilter option[value="Turma sintética A"]').waitFor({state:'attached'});
        await page.locator('#classFilter').selectOption('Turma sintética A');
        await page.locator('#studentFilter option[value="2026SYN"]').waitFor({state:'attached'});
        await page.locator('#studentFilter').selectOption('2026SYN');
        await page.waitForFunction(()=>document.querySelectorAll('#rows tr').length===1);
        assert.equal(await page.locator('#rows tr td').first().textContent(),'Aluno Sintético');
      });
      // Persistence after a fresh student lookup, not merely button state.
      await inspect('index.html',async()=>{
        await page.locator('#studentCode').fill('2026SYN');
        await page.locator('#lookupButton').click();
        await page.getByRole('button',{name:'Lido ✓',exact:true}).waitFor();
        assert.equal(await page.locator('#noticeUnreadCount').textContent(),'0');
        assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM salta_comms_announcement_reads').get().n,1);
      });
      // Explicit logout and ordinary unauthenticated navigation; no real auth.
      await inspect('plataforma/professor.html',async()=>{
        await page.locator('#appShell').waitFor();
        await page.locator('#sair').click();
        await page.locator('#loginForm').waitFor();
        assert.equal(signedIn,false);
        assert.equal(await page.locator('#appShell').isVisible(),false);
      });
      const beforeLocked=calls.filter(c=>c==='GET /comms/teacher/announcements').length;
      await inspect('plataforma/mensagens.html',async()=>{
        await page.locator('#lockedPanel').waitFor();
        assert.equal(await page.locator('#app').isVisible(),false);
        assert.equal(calls.filter(c=>c==='GET /comms/teacher/announcements').length,beforeLocked);
      });
      assert.deepEqual(errors,[],'Unexpected browser exceptions');
      assert.deepEqual(blocked,[],'Unexpected routes were blocked');
      report.cases.push({width,status:'PASS',calls});
    }catch(e){report.failures.push({width,error:e.message,stack:e.stack?.split('\n').slice(0,5),errors,blocked,calls});}
    finally{await ctx.close();db.sqlite.close();}
  }
}catch(e){report.failures.push({error:e.message});}
finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
  try{report.inlineConsolidated=consolidateInline(Object.fromEntries([...tracked].filter(f=>f.endsWith('.html')).sort().map(f=>[f,readFileSync(path.join(root,f),'utf8')])),report.inlineCoverage);}catch(e){report.failures.push({error:e.message});}
  writeFileSync(path.join(out,'functional-browser-report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({...report,inlineConsolidated:report.inlineConsolidated?{...report.inlineConsolidated,files:Object.fromEntries(Object.entries(report.inlineConsolidated.files).map(([f,v])=>[f,{status:v.status,coveredCodeUnits:v.coveredCodeUnits,totalMeasuredCodeUnits:v.totalMeasuredCodeUnits,percent:v.percent}]))}:null,inlineCoverage:report.inlineCoverage.map(v=>({...v,scripts:v.scripts.map(({executedRanges,...s})=>s)}))},null,2));
}
if(report.failures.length)process.exitCode=1;
