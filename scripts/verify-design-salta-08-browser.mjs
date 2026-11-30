import {chromium,webkit} from 'playwright';import {createServer} from 'node:http';import {readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';import {resolve,extname} from 'node:path';import {createRequire} from 'node:module';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
const out='design-salta-08-evidence';mkdirSync(out,{recursive:true});const roots={before:resolve(process.env.SALTA_BASE_DIR),after:process.cwd()},mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const d03FixBase='d82f13de906cbac2d6026e1c318b99248b349110',d03FixBefore=execFileSync('git',['show',d03FixBase+':plataforma/diario-teste.html'],{encoding:'utf8',maxBuffer:2*1024*1024});
const server=createServer((req,res)=>{try{const [,variant,...parts]=decodeURIComponent(new URL(req.url,'http://localhost').pathname).split('/');if(variant==='fix-before'&&parts.join('/')==='plataforma/diario-teste.html'){res.setHeader('Content-Type','text/html');res.end(d03FixBefore);return;}const root=roots[variant==='fix-before'?'after':variant];if(!root)throw Error('root');let p=resolve(root,parts.join('/'));if(p!==root&&!p.startsWith(root+'/'))throw Error('path');if(statSync(p).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',mime[extname(p)]||'application/octet-stream');res.end(readFileSync(p))}catch{res.statusCode=404;res.end('not found')}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const report={synthetic:true,productionRequests:0,cases:[],failures:[],zoom:[],print:[],limitations:['No physical devices or real authentication. XLSX external script blocked: import form inspected, no workbook processing claim. Chromium uses native chrome.tabs.setZoom(2); WebKit reflow simulation only, not native zoom.','D03 before retains legacy heuristic; after uses explicit per-column session precision. Clipboard, composition and mobile-style input events are synthetic, not physical-device certification. Individual report handler has no visible entry point on baseline.','Optical printing/OMR sources byte-identical, separate CI. Academic print: Chromium real PDF, WebKit print media screenshot only. No physical printing claim; synthetic small tables only.']};
const cls={id:1,name:'Turma Sintética A',segment:'regular',evaluation_system:'df',minimum:5,period_count:4},cls2={...cls,id:2,name:'Turma Sintética B',evaluation_system:'goias'};const roster=[{id:1,name:'Estudante Sintético Um'},{id:2,name:'Estudante Sintético Dois'},{id:3,name:'Estudante Sintético Três'}];const items=[{id:10,class_id:1,period:1,kind:'avaliacao',component:'prova',title:'Avaliação de exemplo',max_score:10},{id:11,class_id:1,period:1,kind:'atividade',component:'atividade',title:'Atividade de exemplo',max_score:10},{id:12,class_id:1,period:1,kind:'visto',title:'Caderno',activity_date:'2026-11-02',max_score:0}];
const student={nome:'Aluno Sintético',turma:'TURMA-TESTE',bimestre1_media:7,bimestre1_status:'concluido',bimestre1_vistos:3,bimestre2_media:8,bimestre2_status:'andamento'};
for(const engine of [chromium,webkit])for(const width of [320,390,768,1440]){const browser=await engine.launch();try{for(const variant of ['before','after']){const prefix=engine.name()+'-'+width+'-'+variant,rec={engine:engine.name(),width,variant,states:[],calls:[],errors:[],checks:[]};report.cases.push(rec);let records=[{student_id:2,item_id:10,score:5,completed:null},...(variant==='after'?[{student_id:3,item_id:10,score:2.345678,completed:null}]:[])],noteMode='normal',pendingNote=null,persisted=[],sessionId=null,version=0,authenticated=true;const fixGates=[],allFixGates=[];
const queueFixGate=(method,opts={})=>{let release;const promise=new Promise(r=>release=r),gate={method,opts,promise,release,entered:false};fixGates.push(gate);allFixGates.push(gate);return gate;};
const takeFixGate=method=>{const i=fixGates.findIndex(g=>g.method===method);return i<0?null:fixGates.splice(i,1)[0];};
let date='2026-01-05';const occ=()=>({class_id:1,date,shift_id:1,weekday:1,lesson_number:1,start_time:'07:00',end_time:'07:50',future:false,session_id:sessionId,presentes:persisted.filter(x=>x.present).length,total:persisted.length,registros:persisted});const closure={id:1,academic_year:2026,calendar_period:3,created_at:'2026-11-29T00:00:00Z',student_count:3,activity_count:2};const c=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block',locale:'pt-BR',acceptDownloads:true});const routeFixture=async route=>{const req=route.request(),u=new URL(req.url());if(u.origin===origin)return route.continue();if(u.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'application/javascript',body:'window.turnstile={render:(s,o)=>{window.__ts=o;return 1},execute:()=>window.__ts.callback("synthetic-token"),reset:()=>{}}'});if(u.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:'/* offline fixture: workbook not exercised */'});if(u.hostname!=='salta-stats.dannyel-moises.workers.dev'){rec.errors.push('blocked '+u.origin);return route.abort()}const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS','access-control-allow-headers':'content-type'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});const body=req.postDataJSON();rec.calls.push({path:u.pathname,method:req.method(),body});let data,status=200;switch(u.pathname){
case '/auth/session':data={authenticated,ok:true};break;
case '/public/student-lookup':assert.equal(body.turnstileToken,'synthetic-token');if(body.codigo==='INVALIDO'){status=404;data={error:'Código não encontrado'}}else if(body.codigo==='FALHA'){status=503;data={error:'Falha sintética'}}else if(body.codigo==='INCOMPLET'){data={nome:'Incompleto'}}else {if(body.codigo==='LENTO')await new Promise(r=>setTimeout(r,650));data=student}break;
case '/public/grade-rule':data={rede:'DF',quantidadeBimestres:4,mediaMinimaBimestral:5,somaMinimaFinal:20};break;
case '/comms/student':data={announcements:[]};break;case '/comms/student/read':data={ok:true};break;
case '/diario/resumo':data={turmas:[cls,cls2],totalAlunos:3,totalRegistros:3};break;
case '/diario/horarios':data={turnos:[{id:1,name:'Matutino',start_time:'07:00',lesson_minutes:50,lesson_count:6,intervalos:[]}],horarios:[]};break;
case '/diario/bimestres':data={bimestres:[{period:1,start_date:'2026-01-01',end_date:'2026-03-31'}]};break;
case '/diario/alunos':data={alunos:roster};break;
case '/diario/notas':if(req.method()==='PUT'){
 const mode=noteMode;noteMode='normal';
 const gate=takeFixGate('PUT');if(gate){gate.entered=true;await gate.promise;}
 if(mode==='delayed')await new Promise(resolve=>{pendingNote=resolve;});
 if(mode==='error'){status=503;data={error:'Falha sintética de gravação'};break;}
 if(mode==='no-receipt'){data={ok:true};break;}
 if(mode==='wrong-receipt'){data={ok:true,saved:0};break;}
 for(const x of body.registros){records=records.filter(y=>y.student_id!==x.student_id||y.item_id!==body.item_id);if(x.score!==null||x.completed!==undefined)records.push({...x,item_id:body.item_id});}
 data={ok:true,saved:body.registros.length};
}else{
 const classId=Number(u.searchParams.get('turma')),period=Number(u.searchParams.get('bimestre'));
 // Same IDs deliberately reused in synthetic other context to catch accidental inheritance.
 data={alunos:roster,itens:variant==='after'?[...items.map(i=>i.id===11?{...i,max_score:20}:i),{id:13,class_id:1,period:1,kind:'atividade',component:'outro',title:'Avaliação fracionária',max_score:2.55}]:items,registros:variant==='after'&&(classId!==1||period!==1)?[{student_id:1,item_id:10,score:7.25,completed:null}]:records};
 const gate=takeFixGate('GET');if(gate){data=JSON.parse(JSON.stringify(data));gate.entered=true;await gate.promise;if(gate.opts.error){status=503;data={error:'Falha sintética de reconciliação 503'};}}
}break;
case '/diario/frequencia/ocorrencias':if(req.method()==='GET')data={periodo:{inicio:'2026-01-01',fim:'2026-03-31',rede:'df'},ocorrencias:[occ()]};else{assert.equal(body.confirm,true);assert.equal(body.expected_version,version);persisted=body.registros;sessionId=123;version++;data={ok:true,request_id:body.request_id,institution_id:1,id:123,version,total:persisted.length,presentes:persisted.filter(x=>x.present).length,faltas:persisted.filter(x=>!x.present).length}}break;
case '/diario/frequencia/contrato':data={version:'d04-v1',enabled:true,institution_id:1};break;
case '/diario/frequencia/ocorrencias/rascunho':data={contract:'d04-v1',institution_id:1,session_id:sessionId,version,snapshot:'synthetic-'+version,registros:roster.map(x=>({student_id:x.id,present:persisted.find(y=>y.student_id===x.id)?.present??null}))};break;
case '/diario/configuracoes/avaliacoes':data={avaliacoes:[{id:1,title:'Avaliação padrão',kind:'avaliacao',component:'prova',max_score:10}]};break;
case '/diario/relatorios':data={turmas:[cls],itens:items,alunos:roster.map(x=>({id:x.id,nome:x.name,class_id:1,turma:cls.name,media:5,componentesBimestrais:[],registros:[]}))};break;
case '/admin/fechamentos-bimestre':data={fechamentos:[closure]};break;
case '/admin/fechamento-bimestre':if(req.method()==='POST'){assert.equal(body.confirm,'fechar-bimestre');data={fechamento:{id:1,alunos:3,atividades:2}}}else data={anoLetivo:Number(u.searchParams.get('ano')),bimestre:Number(u.searchParams.get('bimestre')),bimestreEja:2,quantidadeAlunos:3,quantidadeAtividades:2,alunosComMedia:3,turmas:[{turma:cls.name,alunos:3,atividades:2,comMedia:3}],fechamentosAnteriores:1};break;
case '/admin/fechamentos-bimestre/1':data={fechamento:closure,alunos:roster.map(x=>({student_name:x.name,turma:cls.name,segment:'regular',segment_period:3,media:5,vistos:1,avaliacoes:[]}))};break;
default:rec.errors.push('unexpected API '+u.pathname);return route.abort()}return route.fulfill({status,json:data,headers})};await c.route('**/*',routeFixture);
const p=await c.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>rec.errors.push(e.message));const go=path=>p.goto(origin+'/'+variant+'/'+path),vis=sel=>p.locator(sel).first().waitFor({state:'visible'}),click=sel=>p.locator(sel).first().click(),hidden=async sel=>assert.equal(await p.locator(sel).isVisible(),false,sel),check=(name)=>rec.checks.push(name);
const shot=async(name,audit=false)=>{await p.evaluate(()=>document.fonts.ready);const item={name,overflow:await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)};if(audit){await p.addScriptTag({content:axe});item.axe=await p.evaluate(async()=>{const x=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {violations:x.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),incomplete:x.incomplete.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}})}await p.screenshot({path:out+'/'+prefix+'-'+name+'.png',fullPage:true,animations:'disabled'});rec.states.push(item);if(variant==='after'&&item.overflow)report.failures.push(prefix+' '+name+' overflow')};

const printProof=async(name,markers)=>{
 if(width!==1440)return;
 await p.emulateMedia({media:'print'});
 try{
  await p.evaluate(()=>document.fonts.ready);
  const metrics=await p.evaluate(()=>{const main=document.querySelector('main'),shell=document.querySelector('.teacher-shell-topbar'),table=[...main.querySelectorAll('table')].filter(x=>x.getClientRects().length);return {mainWidth:main.clientWidth,mainScrollWidth:main.scrollWidth,shellHidden:getComputedStyle(shell).display==='none',tables:table.map(t=>({width:t.getBoundingClientRect().width,parentWidth:t.parentElement.clientWidth,rows:t.rows.length})),visibleText:main.innerText}});
  const file=out+'/'+prefix+'-print-'+name;
  const png=await p.screenshot({path:file+'.png',fullPage:true,animations:'disabled'});
  const entry={engine:engine.name(),variant,name,metrics,sha256:createHash('sha256').update(png).digest('hex')};
  if(engine===chromium){
   const pdf=await p.pdf({path:file+'.pdf',preferCSSPageSize:true,printBackground:true,format:'A4',landscape:true});
   const extracted=execFileSync('pdftotext',['-raw',file+'.pdf','-'],{encoding:'utf8'}).replace(/\s+/g,' ');
   const info=execFileSync('pdfinfo',[file+'.pdf'],{encoding:'utf8'});
   entry.pdf={sha256:createHash('sha256').update(pdf).digest('hex'),pages:Number(info.match(/Pages:\s+(\d+)/)?.[1]),text:extracted};
   if(variant==='after'){assert.ok(entry.pdf.pages>0);for(const marker of markers)assert.ok(extracted.includes(marker),'PDF missing '+name+' '+marker);assert.ok(!extracted.includes('Sessão administrativa protegida'),'PDF contains sidebar');}
  }
  if(variant==='after'){assert.ok(metrics.shellHidden,name+' print shell');assert.ok(metrics.tables.length>0,name+' visible print table');for(const x of metrics.tables)assert.ok(x.width<=x.parentWidth+2,name+' print table clipped');}
  report.print.push(entry);
 }finally{await p.emulateMedia({media:'screen'});}
};

const writes=path=>rec.calls.filter(x=>x.path===path&&['POST','PUT','DELETE'].includes(x.method));const back=section=>click('#section-'+section+' .back-row button');
try{
await go('plataforma/diario-teste.html');await vis('.class-card[data-open-class]');await shot('diary',true);
const classCard=p.locator('.class-card[data-open-class]').first();await classCard.focus();await p.keyboard.press('Enter');await vis('#section-turma');await shot('class');check('keyboard class entry');
await click('[data-class-action="alunos"]');await vis('#studentList .student-row');await shot('roster',true);await back('alunos');await click('[data-class-action="notas"]');await vis('.gradebook input[type=text]');await shot('grades',true);await printProof('grades',['Notas da turma','Estudante Sintético Um','Estudante Sintético Três','Avaliação de exemplo']);
if(variant==='before'){
const grade=p.locator('.gradebook input[data-student="1"][data-item="10"]');const n=writes('/diario/notas').length;await grade.fill('11,0');await grade.press('Tab');await p.getByText('Nota acima do máximo ou inválida').waitFor();assert.equal(writes('/diario/notas').length,n);for(const [value,score] of [['0',0],['1,5',1.5],['',null]]){await grade.fill(value);await grade.press('Tab');await p.waitForFunction(()=>document.querySelector('#gradeEditor input[data-student="1"][data-item="10"]').disabled===false&&document.querySelector('#gradeEditor input[data-student="1"][data-item="10"]').parentElement.querySelector('.cell-state').textContent==='Salvo');assert.equal(writes('/diario/notas').at(-1).body.registros[0].score,score)}check('D03 conventional decimal rejection, zero, decimal and null writes');
}else{
 const sel=id=>p.locator('[data-grade-precision="'+id+'"]'),cell=(student,id=10)=>p.locator('.gradebook input[data-student="'+student+'"][data-item="'+id+'"]');
 const grade=cell(1),legacy=cell(3),saved=()=>grade.locator('..').locator('.cell-state');
 const writeCount=()=>writes('/diario/notas').length;
 const initial=writeCount();
 assert.equal(await sel(10).inputValue(),'');assert.equal(await sel(11).inputValue(),'');
 assert.equal(await grade.evaluate(e=>e.readOnly),true);assert.equal(await legacy.inputValue(),'2,345678');
 await grade.focus();await grade.press('1');await grade.press('Tab');assert.equal(writeCount(),initial);
 await sel(10).selectOption('1');assert.equal(await cell(2).inputValue(),'5,0');assert.equal(await legacy.inputValue(),'2,345678');
 assert.equal(await sel(11).inputValue(),'');assert.equal(writeCount(),initial);
 const type=async(raw,target=grade)=>{await target.focus();await target.selectText();await target.pressSequentially(raw);};
 const paste=async(raw,target=grade)=>{await target.focus();await target.evaluate((e,text)=>{const event=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(event,'clipboardData',{value:{getData:()=>text}});e.dispatchEvent(event);},raw);};
 const confirm=async(score,target=grade,key='Tab')=>{const n=writeCount();await target.press(key);await p.waitForFunction(({student,item})=>{const e=document.querySelector('.gradebook input[data-student="'+student+'"][data-item="'+item+'"]');return e&&!e.disabled&&e.parentElement.querySelector('.cell-state').textContent==='Salvo';},{student:await target.getAttribute('data-student'),item:await target.getAttribute('data-item')});assert.equal(writeCount(),n+1);assert.equal(writes('/diario/notas').at(-1).body.registros[0].score,score);};
 await type('100');assert.equal(await grade.inputValue(),'10,0');const beforeInvalid=await grade.evaluate(e=>({value:e.value,start:e.selectionStart,end:e.selectionEnd,status:document.querySelector('#gradeSaveState').textContent,cell:e.parentElement.querySelector('.cell-state').textContent}));await grade.press('1');assert.deepEqual(await grade.evaluate(e=>({value:e.value,start:e.selectionStart,end:e.selectionEnd,status:document.querySelector('#gradeSaveState').textContent,cell:e.parentElement.querySelector('.cell-state').textContent})),beforeInvalid);
 await confirm(10);
 let n=writeCount();await grade.focus();await grade.press('Tab');assert.equal(writeCount(),n);
 await sel(10).selectOption('2');assert.equal(await grade.inputValue(),'10,00');assert.equal(writeCount(),n);
 await type('245');assert.equal(await grade.inputValue(),'2,45');await confirm(2.45,grade,'Enter');
 await grade.focus();await grade.press('End');await grade.press('Backspace');assert.equal(await grade.inputValue(),'0,24');await grade.press('Escape');assert.equal(await grade.inputValue(),'2,45');n=writeCount();
 await paste('11');assert.equal(await grade.inputValue(),'2,45');await paste('12,2222');assert.equal(await grade.inputValue(),'2,45');await grade.press('Tab');assert.equal(writeCount(),n);
 await paste('3');assert.equal(await grade.inputValue(),'3,00');await confirm(3);
 await type('0');assert.equal(await grade.inputValue(),'0,00');await confirm(0);
 await grade.focus();await grade.selectText();await grade.press('Backspace');assert.equal(await grade.inputValue(),'');await confirm(null);
 await sel(10).selectOption('0');await type('10');assert.equal(await grade.inputValue(),'10');await confirm(10);
 n=writeCount();await legacy.focus();await legacy.press('Tab');assert.equal(await legacy.inputValue(),'2,345678');assert.equal(writeCount(),n);
 await grade.focus();await grade.selectText();await grade.press('1');await grade.press('Escape');assert.equal(await grade.inputValue(),'10');assert.equal(writeCount(),n);
 await sel(10).selectOption('2');await grade.focus();await grade.evaluate(e=>{e.value='12,2222';e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertReplacementText',data:'12,2222'}));});assert.equal(await grade.inputValue(),'10,00');await grade.press('Tab');assert.equal(writeCount(),n);
 // Composition and input fallback cannot bypass independent final validation.
 await grade.focus();await grade.evaluate(e=>{e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));e.value='2,345';e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'2,345'}));});assert.equal(await grade.inputValue(),'10,00');await grade.press('Tab');assert.equal(writeCount(),n);
 await grade.focus();await grade.evaluate(e=>{e.value='2,50';e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertReplacementText'}));});assert.equal(await grade.inputValue(),'2,50');await confirm(2.5);
 for(const mode of ['error','no-receipt','wrong-receipt']){
  noteMode=mode;await paste('4,25');const old=writeCount();await grade.press('Tab');await p.waitForFunction(()=>{const e=document.querySelector('.gradebook input[data-student="1"][data-item="10"]');return !e.disabled&&e.parentElement.querySelector('.cell-state').textContent==='Falha ao salvar';});assert.equal(writeCount(),old+1);assert.equal(await grade.inputValue(),'2,50');assert.ok((await p.locator('#gradeSaveState').textContent()).length>0);
 }
 // Real delayed receipt while changing context; neither value nor precision inherited.
 noteMode='delayed';await paste('4,25');const delayed=writeCount();await grade.press('Tab');await p.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]').disabled);for(let i=0;!pendingNote&&i<100;i++)await new Promise(r=>setTimeout(r,20));assert.equal(writeCount(),delayed+1);
 await p.locator('#entryClass').selectOption('2');await p.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]')?.value==='7,25');assert.equal(await sel(10).inputValue(),'');assert.equal(await grade.evaluate(e=>e.readOnly),true);
 for(let i=0;!pendingNote&&i<100;i++)await new Promise(r=>setTimeout(r,20));assert.ok(pendingNote);pendingNote();pendingNote=null;
 await p.waitForTimeout(100);assert.equal(await grade.inputValue(),'7,25');assert.equal(await sel(10).inputValue(),'');
 await p.locator('#entryClass').selectOption('1');await p.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]')?.value==='4,25');assert.equal(await sel(10).inputValue(),'2');
 // Different period uses independent precision even with a reused synthetic item ID.
 await p.locator('#entryPeriodTabs [data-period="2"]').click();await p.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]')?.value==='7,25');assert.equal(await sel(10).inputValue(),'');
 await p.locator('#entryPeriodTabs [data-period="1"]').click();await p.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]')?.value==='4,25');assert.equal(await sel(10).inputValue(),'2');
 assert.equal(await legacy.inputValue(),'2,345678');
 await sel(11).selectOption('0');await type('20',cell(1,11));assert.equal(await cell(1,11).inputValue(),'20');await cell(1,11).press('1');assert.equal(await cell(1,11).inputValue(),'20');await confirm(20,cell(1,11));
 const fractional=cell(1,13),beforePrecision=writeCount();
 await fractional.focus();assert.equal(await fractional.evaluate(e=>document.activeElement===e&&e.readOnly),true);
 await sel(13).selectOption('2');assert.equal(await fractional.evaluate(e=>document.activeElement===e&&!e.readOnly),true);assert.equal(writeCount(),beforePrecision);
 await fractional.pressSequentially('255');assert.equal(await cell(1,13).inputValue(),'2,55');await cell(1,13).press('6');assert.equal(await cell(1,13).inputValue(),'2,55');await confirm(2.55,cell(1,13));
 const beforeChange=writeCount();await type('125',fractional);assert.equal(await fractional.inputValue(),'1,25');await sel(13).selectOption('1');assert.equal(await fractional.inputValue(),'2,55');assert.equal(writeCount(),beforeChange);await fractional.press('Escape');assert.equal(writeCount(),beforeChange);
 check('D03 explicit p0/p1/p2, legacy, silent block, selection, paste, alternate input, no-op, cancellation, receipts and context isolation');
 await shot('grades-d03',true);

 // D03-FIX-01: compare exact authorized predecessor and current candidate
 // against identical API fixtures. Native pointer/focus/keyboard; touch event synthetic.
 if(width===390){
  const q=await c.newPage(),originalRecords=records;
  q.setDefaultTimeout(10000);q.on('pageerror',e=>rec.errors.push('D03-FIX-01 '+e.message));
  const evidence={pin:d03FixBase,engine:engine.name(),before:{},after:{}};
  const qcell=(student=1,id=10)=>q.locator('.gradebook input[data-student="'+student+'"][data-item="'+id+'"]');
  const qselect=id=>q.locator('[data-grade-precision="'+id+'"]');
  const qwrites=()=>writes('/diario/notas').length;
  const qlabel=(student=1)=>qcell(student).locator('..').locator('.cell-state');
  const waitGate=async gate=>{for(let i=0;i<500&&!gate.entered;i++)await new Promise(r=>setTimeout(r,20));assert.ok(gate.entered,'controlled '+gate.method+' reached route');};
  const settled=()=>q.waitForFunction(()=>gradePending.size===0);
  const frame=()=>q.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const reset=async version=>{
   records=[{student_id:1,item_id:10,score:2.55,completed:null},{student_id:2,item_id:10,score:5,completed:null},{student_id:3,item_id:10,score:2.345678,completed:null}];noteMode='normal';
   await q.goto(origin+'/'+version+'/plataforma/diario-teste.html');
   await q.locator('.class-card[data-open-class]').first().click();await q.locator('[data-class-action="notas"]').click();
   await qcell().waitFor();assert.equal(await qcell().inputValue(),'2,55');await qselect(10).selectOption('2');
  };
  const qedit=async(value,student=1)=>{
   const e=qcell(student);await e.focus();await e.selectText();
   if(value==='')await e.press('Backspace');else await e.pressSequentially(value);
  };
  const qcommit=async(student=1)=>{await qcell(student).press('Tab');await q.locator('#gradeEditor .gradebook-wrap').focus();};
  const reload=()=>q.evaluate(()=>{window.__fixLoad=loadGradebook();});
  const loaded=()=>q.evaluate(()=>window.__fixLoad);
  const oldRead=async()=>{const gate=queueFixGate('GET');await reload();await waitGate(gate);return gate;};
  const setRecord=(student,score)=>{records=records.filter(r=>r.student_id!==student||r.item_id!==10);if(score!==null)records.push({student_id:student,item_id:10,score,completed:null});};
  try{
   for(const version of ['fix-before','after']){
    const prior=version==='fix-before',ev=prior?evidence.before:evidence.after;
    await reset(version);
    let n=qwrites();await qedit('125');assert.equal(await qcell().inputValue(),'1,25');
    await qselect(10).click();await q.keyboard.press('Escape');await qselect(10).focus();await settled();await frame();
    ev.pointer={puts:qwrites()-n,value:await qcell().inputValue()};
    assert.equal(ev.pointer.puts,prior?1:0);assert.equal(ev.pointer.value,prior?'1,25':'2,55');
    await reset(version);n=qwrites();
    await qedit('125');await qselect(10).focus();await q.keyboard.press('ArrowUp');await q.keyboard.press('Tab');await settled();await frame();
    ev.keyboard={puts:qwrites()-n,value:await qcell().inputValue()};
    assert.equal(ev.keyboard.puts,prior?1:0);assert.equal(ev.keyboard.value,prior?'1,25':'2,55');
    if(!prior){
     await reset(version);n=qwrites();await qedit('125');
     await qselect(10).dispatchEvent('touchstart');await qselect(10).focus();await q.keyboard.press('Escape');await settled();await frame();
     assert.equal(qwrites()-n,0);assert.equal(await qcell().inputValue(),'2,55');ev.touchEvent={puts:0,synthetic:true};
    }
    await reset(version);n=qwrites();let pg=queueFixGate('PUT');
    await qedit('125');await qcommit();await waitGate(pg);
    const late=await oldRead();pg.release();await settled();late.release();await loaded();
    ev.lateRead={value:await qcell().inputValue(),puts:qwrites()-n};
    assert.equal(ev.lateRead.value,prior?'2,55':'1,25');assert.equal(ev.lateRead.puts,1);
    if(!prior){setRecord(1,3.25);await reload();await loaded();assert.equal(await qcell().inputValue(),'3,25');ev.laterRead='3,25';}
    await reset(version);n=qwrites();pg=queueFixGate('PUT');
    await qedit('125');await qcommit();await waitGate(pg);await reload();await loaded();
    if(!prior){await qedit('425',2);assert.equal(await qcell(2).inputValue(),'4,25');}
    const bad=queueFixGate('GET',{error:true});pg.release();await waitGate(bad);bad.release();
    await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('Falha sintética de reconciliação 503'));
    await settled();ev.reconciliation={value:await qcell().inputValue(),disabled:await qcell().isDisabled(),puts:qwrites()-n};
    assert.deepEqual(ev.reconciliation,{value:prior?'2,55':'1,25',disabled:prior,puts:1});
    if(!prior){
     assert.equal(await qcell(2).inputValue(),'4,25');await qcell(2).press('Escape');
     assert.equal(await qlabel().textContent(),'Salvo');await qedit('325');await qcommit();await settled();
     assert.equal(await qcell().inputValue(),'3,25');assert.equal(qwrites()-n,2);ev.recovered='3,25';
    }
   }
   await reset('after');let n=qwrites(),g1=queueFixGate('PUT');
   await qedit('0');await qcommit();await waitGate(g1);
   const g2=queueFixGate('PUT');await qedit('',2);await qcommit(2);await waitGate(g2);
   const stale=await oldRead();g2.release();await q.waitForFunction(()=>gradePending.size===1);
   g1.release();await settled();stale.release();await loaded();
   assert.equal(await qcell().inputValue(),'0,00');assert.equal(await qcell(2).inputValue(),'');assert.equal(qwrites()-n,2);
   evidence.after.concurrent={zero:await qcell().inputValue(),deleted:await qcell(2).inputValue(),puts:2};
   await reset('after');n=qwrites();g1=queueFixGate('PUT');await qedit('125');await qcommit();await waitGate(g1);
   await q.locator('#entryClass').selectOption('2');await q.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]')?.value==='7,25');
   assert.equal(await qcell().evaluate(e=>e.readOnly),true);
   const returnGate=queueFixGate('GET');await q.locator('#entryClass').selectOption('1');await waitGate(returnGate);
   g1.release();await settled();returnGate.release();await q.waitForFunction(()=>document.querySelector('.gradebook input[data-student="1"][data-item="10"]')?.value==='1,25');
   assert.equal(qwrites()-n,1);assert.equal(await qselect(10).inputValue(),'2');evidence.after.context={foreign:'7,25',returned:'1,25'};
   await reset('after');n=qwrites();g1=queueFixGate('PUT');await qedit('125');await qcommit();await waitGate(g1);await reload();await loaded();
   const oldRecon=queueFixGate('GET');g1.release();await waitGate(oldRecon);assert.equal(await qcell().inputValue(),'1,25');assert.equal(await qcell().isDisabled(),false);
   await qedit('325');await qcommit();await settled();assert.equal(await qcell().inputValue(),'3,25');
   const response=q.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname==='/diario/notas');
   oldRecon.release();await response;await frame();assert.equal(await qcell().inputValue(),'3,25');assert.equal(qwrites()-n,2);evidence.after.newer='3,25';
   for(const mode of ['error','wrong-receipt']){
    await reset('after');n=qwrites();noteMode=mode;g1=queueFixGate('PUT');await qedit('125');await qcommit();await waitGate(g1);
    await reload();await loaded();await qedit('425',2);g1.release();await settled();
    assert.equal(await qcell().inputValue(),'2,55');assert.equal(await qcell().isDisabled(),false);assert.equal(await qlabel().textContent(),'Falha ao salvar');assert.equal(await qcell(2).inputValue(),'4,25');assert.equal(qwrites()-n,1);
    await qcell(2).press('Escape');evidence.after[mode]={value:'2,55',otherDraft:'4,25',puts:1};
   }
   rec.d03Fix=evidence;check('D03-FIX-01 exact predecessor reproduces three defects; candidate counters them with native focus and controlled asynchronous GET/PUT');
  }finally{
   for(const gate of allFixGates)gate.release();fixGates.length=0;records=originalRecords;noteMode='normal';await q.close();
  }
 }

}

await click('[data-entry-mode="vistos"]');await vis('.gradebook input[type=checkbox]');await shot('checks');await p.locator('.gradebook input[type=checkbox]').first().check();await p.waitForFunction(()=>document.querySelector('.gradebook .cell-state').textContent==='Salvo');assert.equal(writes('/diario/notas').at(-1).body.registros[0].completed,true);check('visto persisted synthetic');
await click('[data-entry-mode="frequencia"]');await vis('.attendance-occurrence');await shot('calendar',true);await click('[data-frequency-mode="rapido"]');await vis('[data-prepare-attendance]');await shot('attendance');const initialWrites=writes('/diario/frequencia/ocorrencias').length;await click('[data-prepare-attendance]');await vis('[data-confirm-attendance]');assert.equal(await p.locator('.attendance-mark.is-draft.is-present').count(),roster.length);assert.equal(writes('/diario/frequencia/ocorrencias').length,initialWrites);await click('[data-toggle-attendance]');await vis('.attendance-mark.is-draft.is-absent');await shot('attendance-draft',true);await click('[data-cancel-attendance]');await vis('[data-prepare-attendance]');assert.equal(writes('/diario/frequencia/ocorrencias').length,initialWrites);await click('[data-prepare-attendance]');await vis('[data-confirm-attendance]');await click('[data-toggle-attendance]');await vis('.attendance-mark.is-draft.is-absent');await click('[data-confirm-attendance]');await p.getByText('Chamada confirmada: 2 presente(s), 1 falta(s).').waitFor();assert.equal(writes('/diario/frequencia/ocorrencias').length,initialWrites+1);assert.equal(persisted.filter(x=>!x.present).length,1);await vis('.attendance-mark.is-absent');await shot('attendance-confirmed');await printProof('attendance',['Estudante Sintético Um','Estudante Sintético Três','07:00']);check('D04 open/edit/cancel no writes; explicit confirmation and receipt');
await back('lancamentos');await back('turma');await click('[data-open-section="cadastros"]');await vis('#adminClassList button');await shot('management',true);await click('[data-admin-view="horario"]');await vis('[data-build-shift]');await click('[data-build-shift]');await vis('#scheduleBuilder');await shot('schedule');await click('[data-admin-view="bimestres"]');await vis('#periodStart1');await shot('periods');await back('cadastros');await click('[data-open-section="configuracoes"]');await vis('#templateList .entry-card');await shot('templates');await back('configuracoes');await click('[data-open-section="importacao"]');await vis('#importClass');await shot('import');await back('importacao');await click('[data-open-section="relatorios"]');await vis('#reportTable tbody tr');await shot('reports',true);if(variant==='after'){const region=p.getByRole('region',{name:'Tabela de relatórios acadêmicos'});await p.locator('#loadReport').focus();await p.keyboard.press('Tab');assert.equal(await region.evaluate(e=>document.activeElement===e),true,'report table keyboard focus');check('AV-08 report region keyboard focus');}await printProof('reports',['Relatórios acadêmicos','Estudante Sintético Um','Estudante Sintético Três']);
await go('plataforma/fechamento-bimestre.html');await vis('.history-item');await shot('closure',true);await click('#previewButton');await vis('#summary');await shot('closure-preview');await printProof('closure-preview',['Fechamento de bimestre','Resumo por turma','Turma Sintética A']);const beforeClosure=writes('/admin/fechamento-bimestre').length;p.once('dialog',d=>d.dismiss());await click('#closeButton');assert.equal(writes('/admin/fechamento-bimestre').length,beforeClosure);await click('.history-item');await vis('#downloadJson');await shot('closure-history');await printProof('closure-history',['Fechamento de bimestre','Arquivo #1','Estudante Sintético Um','Estudante Sintético Três']);check('closure preview and canceled save, archive details');
if(variant==='after'){for(const route of ['index.html','preview-aluno.html']){await go(route);await vis('#studentCode');const tools=p.locator('.s7-tools');assert.equal(await tools.isVisible(),false);assert.equal(await p.getByRole('link',{name:/Mostra Cultural/}).count(),0);await shot(route==='index.html'?'student-initial':'preview-initial',true);await p.locator('#studentCode').focus();await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'lookupButton');const lookup=async code=>{await p.locator('#studentCode').fill(code);await click('#lookupButton');await p.waitForFunction(()=>!document.querySelector('#lookupButton').disabled);};for(const code of ['INVALIDO','FALHA']){await lookup(code);await hidden('.s7-tools');assert.equal(await p.getByRole('link',{name:/Mostra Cultural/}).count(),0)}await lookup('TESTE01');await vis('.s7-tools');assert.deepEqual(await tools.locator('a').evaluateAll(a=>a.map(e=>e.getAttribute('href'))),['./mostra-cultural.html','./solucionador.html']);await shot(route==='index.html'?'student-valid':'preview-valid');await p.locator('#studentCode').fill('LENTO');await click('#lookupButton');await hidden('.s7-tools');await click('#clearStudentButton');await p.waitForFunction(()=>!document.querySelector('#lookupButton').disabled);await hidden('.s7-tools');await lookup('TESTE01');await vis('.s7-tools');await lookup('INVALIDO');await hidden('.s7-tools');await lookup('TESTE01');await vis('.s7-tools');await click('#clearStudentButton');await hidden('.s7-tools');assert.equal(await p.getByRole('link',{name:/Mostra Cultural/}).count(),0);check(route+' initial, keyboard, invalid, failed, valid, pending, clear, stale, retry');}
if(width===1440&&engine===webkit){await go('plataforma/diario-teste.html');await vis('.class-card');await p.setViewportSize({width:720,height:900});await shot('zoom-200-viewport-simulation');}

if(engine===chromium&&width===1440){
 const temp=mkdtempSync(resolve(tmpdir(),'salta8-zoom-')),extension=resolve(temp,'extension');mkdirSync(extension);
 writeFileSync(resolve(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'SALTA AV08 native zoom',version:'1.0',permissions:['tabs'],host_permissions:['http://127.0.0.1/*'],background:{service_worker:'worker.js'}}));writeFileSync(resolve(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 let zctx;
 try{
  zctx=await chromium.launchPersistentContext(resolve(temp,'profile'),{channel:'chromium',headless:true,viewport:null,args:['--window-size=1440,1000','--disable-extensions-except='+extension,'--load-extension='+extension],serviceWorkers:'allow',reducedMotion:'reduce'});
  await zctx.route('**/*',routeFixture);const sw=zctx.serviceWorkers()[0]||await zctx.waitForEvent('serviceworker',{timeout:15000}),z=await zctx.newPage();z.setDefaultTimeout(10000);z.on('pageerror',e=>rec.errors.push('native zoom '+e.message));
  const zoom=async factor=>sw.evaluate(async({url,factor})=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===url);if(!tab)throw Error('tab missing');await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id)},{url:z.url(),factor});
  const metrics=()=>z.evaluate(()=>({innerWidth,outerWidth,devicePixelRatio,scrollWidth:document.documentElement.scrollWidth}));
  const capture=async(id)=>{await zoom(1);await z.waitForTimeout(150);const normal=await metrics();const factor=await zoom(2);await z.waitForTimeout(200);const enlarged=await metrics();assert.equal(factor,2);assert.ok(enlarged.innerWidth<normal.innerWidth*.7&&enlarged.devicePixelRatio>normal.devicePixelRatio*1.8,'native browser zoom not observed');assert.ok(enlarged.scrollWidth<=enlarged.innerWidth+1,'native zoom overflow '+id);await z.screenshot({path:out+'/native-zoom-200-'+id+'.png',fullPage:true});report.zoom.push({id,factor,normal,enlarged});await zoom(1);};
  const zv=sel=>z.locator(sel).first().waitFor({state:'visible'}),zc=sel=>z.locator(sel).first().click();
  await z.goto(origin+'/after/plataforma/diario-teste.html');await zv('.class-card');await capture('diary');await zc('.class-card[data-open-class]');await zv('#section-turma');await zc('[data-class-action="notas"]');await zv('.gradebook input[type=text]');await capture('grades');
  await zc('[data-entry-mode="frequencia"]');await zv('.attendance-occurrence');await capture('calendar');await zc('[data-frequency-mode="rapido"]');await zv('.attendance-mark');await capture('attendance');
  await zc('#section-lancamentos .back-row button');await zc('#section-turma .back-row button');await zc('[data-open-section="relatorios"]');await zv('#reportTable tbody tr');await capture('reports');
  await z.goto(origin+'/after/plataforma/fechamento-bimestre.html');await zv('.history-item');await capture('closure');await zc('#previewButton');await zv('#summary');await capture('closure-preview');await zc('.history-item');await zv('#downloadJson');await capture('closure-history');
 }finally{await zctx?.close();rmSync(temp,{recursive:true,force:true});}
}
}
}catch(e){report.failures.push(prefix+' '+e.stack);try{await p.screenshot({path:out+'/'+prefix+'-failure.png',fullPage:true})}catch{}}finally{if(rec.errors.length)report.failures.push(prefix+' errors '+rec.errors.join('; '));await c.close();}
}}finally{await browser.close()}}
server.close();for(const after of report.cases.filter(x=>x.variant==='after'))for(const s of after.states.filter(x=>x.axe))for(const v of s.axe.violations)report.failures.push(after.engine+' '+after.width+' '+s.name+' axe '+v.id+' '+JSON.stringify(v.targets));if(report.zoom.length!==8)report.failures.push('native zoom incomplete '+report.zoom.length);if(report.print.length!==20)report.failures.push('print proof incomplete '+report.print.length);writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));console.log('DESIGN-08 browser cases',report.cases.length,'failures',report.failures.length);assert.equal(report.cases.length,16);assert.deepEqual(report.failures,[]);
