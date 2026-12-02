const {chromium,webkit}=await import(process.env.SALTA_PLAYWRIGHT_MODULE||'playwright');
import {harness,packet} from './helpers.mjs';
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const out=process.env.SALTA_E3_EVIDENCE||'tmp/e3-03';mkdirSync(out,{recursive:true});
const report={synthetic:true,cases:[],errors:[]};
for(const engine of [chromium,webkit]){
 const h=await harness({lifecycle:true}),browser=await engine.launch();
 const calls=[];let contextNo=0,omitLifecycle=false,readonlyRecord=false,holdGet=null,failGet=false;
 async function open(){
  const actor=contextNo++?'second':'a';
  const c=await browser.newContext({viewport:{width:390,height:844},locale:'pt-BR',serviceWorkers:'block'});
  await c.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin==='https://d4nny3l.github.io'){
    const name=decodeURIComponent(u.pathname).replace(/^\/portal-do-aluno\//,'');const file=resolve(name);
    if(!file.startsWith(process.cwd()+'/')||!existsSync(file))return route.fulfill({status:404,body:''});
    return route.fulfill({body:readFileSync(file),contentType:({'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.wasm':'application/wasm','.woff2':'font/woff2'})[extname(file)]||'application/octet-stream'});
   }
   if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'https://d4nny3l.github.io','access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS','access-control-allow-headers':'content-type,x-salta-assessment-lifecycle'}});
    calls.push({method:req.method(),path:u.pathname});
    if(req.method()==='GET'&&/\/assessments\/[0-9a-f-]+$/.test(u.pathname)){if(holdGet)await holdGet();if(failGet){failGet=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'synthetic unavailable'})});}}
    let response=u.pathname==='/auth/session'?await h.env.AUTH.fetch(new Request('https://salta-auth/session',{headers:{Cookie:h.tokens[actor]}})):await h.request(u.pathname.replace('/assessments/v1','')+u.search,{actor,method:req.method(),...(req.postData()?{data:JSON.parse(req.postData())}:{}),headers:{'X-Salta-Assessment-Lifecycle':'salta-assessment-lifecycle-v1'}});
    if(response.ok&&((omitLifecycle&&u.pathname.endsWith('/assessments/v1/session'))||(readonlyRecord&&req.method()==='GET'&&/\/assessments\/[0-9a-f-]+$/.test(u.pathname)))){const data=await response.json();if(omitLifecycle)delete data.assessmentLifecycleVersion;if(readonlyRecord&&data.record)data.record.archived=true;response=new Response(JSON.stringify(data),{status:200,headers:response.headers});}
    const headers=Object.fromEntries(response.headers);headers['access-control-allow-origin']='https://d4nny3l.github.io';headers['access-control-allow-credentials']='true';
    return route.fulfill({status:response.status,headers,body:await response.text()});
   }
   if(u.protocol==='blob:')return route.continue();report.errors.push('external '+u.origin);return route.abort();
  });
  const p=await c.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>report.errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.goto('https://d4nny3l.github.io/portal-do-aluno/plataforma/corretor-v2.html');
  await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));
  await p.waitForFunction(()=>[...document.querySelectorAll('#savedAssessments button')].some(b=>b.textContent==='Salvar avaliação'&&!b.disabled));
  return {c,p};
 }
 try{
  let {c,p}=await open();let btn=name=>p.getByRole('button',{name,exact:true});
  await p.locator('#assessmentTitle').fill('Conjunto sintético E3');await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');await p.locator('#assessmentDate').fill('2026-12-02');
  await p.locator('#identitySettings summary').click();await p.locator('#identityMode').selectOption('none');
  await p.locator('#count').fill('3');await p.locator('#sectionLabel').fill('Bloco');await p.locator('#add').click();await p.locator('#preview svg').waitFor({state:'attached'});
  await p.locator('#savedAssessments details.library-answers summary').click();
  for(const [n,a] of [[1,'A'],[2,'B'],[3,'C']])await p.getByRole('button',{name:'Questão '+n+' alternativa '+a,exact:true}).click();
  await p.getByLabel('Nome do gabarito',{exact:true}).fill('B');await btn('Duplicar gabarito').click();await p.getByLabel('Pontuação do gabarito',{exact:true}).selectOption('custom');await p.getByLabel('Valor Bloco',{exact:true}).fill('6');await p.getByLabel('Precisão da nota do gabarito',{exact:true}).selectOption('0');
  const paste=()=>p.locator('#savedAssessments .library-answers textarea');await paste().fill('C C C');await btn('Aplicar gabarito').click();
  await p.getByLabel('Nome do gabarito',{exact:true}).fill('C');await btn('Novo gabarito').click();await p.getByLabel('Pontuação do gabarito',{exact:true}).selectOption('custom');await p.getByLabel('Valor Bloco',{exact:true}).fill('9');await p.getByLabel('Precisão da nota do gabarito',{exact:true}).selectOption('1');await paste().fill('B B B');await btn('Aplicar gabarito').click();
  await btn('Salvar avaliação').click();await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.match(/^(Salvo|Pronto para corrigir)/));
  const row=h.db.sqlite.prepare('SELECT id,current_revision FROM av_assessments').get();assert.ok(row);
  const record=(await(await h.request('/assessments/'+row.id)).json()).record;
  assert.equal(record.definition.keys.length,3);await p.screenshot({path:out+'/'+engine.name()+'-saved.png',fullPage:true});await c.close();
  ({c,p}=await open());btn=name=>p.getByRole('button',{name,exact:true});
  await p.getByRole('combobox',{name:'Minhas avaliações',exact:true}).selectOption(row.id);await p.getByLabel('Gabarito em edição',{exact:true}).locator('option').filter({hasText:'Gabarito A'}).waitFor({state:'attached'});
  await p.locator('#savedAssessments details.library-answers summary').click();
  const options=await p.getByLabel('Gabarito em edição',{exact:true}).locator('option').allTextContents();assert.ok(options.some(v=>v.startsWith('B ·'))&&options.some(v=>v.startsWith('C ·')));
  const reread=(await(await h.request('/assessments/'+row.id,{actor:'second'})).json()).record;assert.deepEqual(reread.definition,record.definition);
  const image=await p.evaluate(({questions})=>new Promise((resolve,reject)=>{
   const svg=document.querySelector('#preview svg').cloneNode(true);
   questions.forEach((q,i)=>{const b=q.bubbles.find(b=>b.choice===['A','B','C'][i]);const mark=document.createElementNS('http://www.w3.org/2000/svg','circle');for(const[k,v]of Object.entries({cx:b.x,cy:b.y,r:b.radiusMm*.84,fill:'#101010'}))mark.setAttribute(k,v);svg.append(mark);});
   const img=new Image();img.onload=()=>{const canvas=document.createElement('canvas');canvas.width=1488;canvas.height=2105;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/png').split(',')[1]);};img.onerror=reject;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
  }),reread.definition.manifest);
  await p.locator('[data-view=corrigir]').click();const requestCount=calls.length;
  for(const [name,grade]of [['Gabarito A','10,00 / 10,00'],['B','2 / 6']]){
   await p.locator('#e3ScanSummary').click();await p.locator('#e3ScanList button').filter({hasText:new RegExp('^'+name+' ·')}).click();
   await p.locator('#file').setInputFiles({name:name+'.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
   await p.waitForFunction(({name,grade})=>document.querySelector('#e3LastGrade').textContent.includes(grade)&&document.querySelector('#e3LastGrade').textContent.endsWith(' · '+name),{name,grade});
  }
  assert.equal(calls.length,requestCount,'per-card network request');await p.screenshot({path:out+'/'+engine.name()+'-correction.png',fullPage:true});
  await p.locator('[data-view=criar]').click();
  const edit=p.getByLabel('Gabarito em edição',{exact:true});
  const bId=reread.definition.keys.find(k=>k.name==='B').keyId;await edit.selectOption(bId);
  await p.getByLabel('Nome do gabarito',{exact:true}).fill('B alterado');await btn('Renomear gabarito').click();
  await p.getByLabel('Nome do gabarito',{exact:true}).fill('D');await btn('Duplicar gabarito').click();
  await btn('Salvar avaliação').click();await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.match(/^(Salvo|Pronto para corrigir)/)&&![...document.querySelectorAll('#savedAssessments button')].find(b=>b.textContent==='Salvar avaliação').disabled);
  const four=(await(await h.request('/assessments/'+row.id)).json()).record;assert.equal(four.definition.keys.length,4);assert.equal(four.definition.keys.find(k=>k.keyId===bId).name,'B alterado');
  await edit.selectOption(four.definition.keys.find(k=>k.name==='D').keyId);await btn('Excluir gabarito').click();await btn('Salvar avaliação').click();
  await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.match(/^(Salvo|Pronto para corrigir)/)&&![...document.querySelectorAll('#savedAssessments button')].find(b=>b.textContent==='Salvar avaliação').disabled);
  const latest=(await(await h.request('/assessments/'+row.id)).json()).record;assert.equal(latest.definition.keys.length,3);assert.ok(!latest.definition.keys.some(k=>k.name==='D'));
  await btn('Duplicar avaliação').click();await p.waitForFunction(old=>document.querySelector('#savedAssessments select[aria-label="Minhas avaliações"]').value!==old,row.id);
  const copies=h.db.sqlite.prepare('SELECT id FROM av_assessments WHERE id<>?').all(row.id);assert.equal(copies.length,1);
  const copied=(await(await h.request('/assessments/'+copies[0].id)).json()).record;assert.deepEqual(copied.definition,latest.definition);
  assert.deepEqual((await(await h.request('/assessments/'+row.id)).json()).record.definition,latest.definition);
  // FIX01: same-session V4 -> V4 and reopening the same record must not
  // interpret deliberate disposal of the previous bridge as a human edit.
  const catalog=p.getByRole('combobox',{name:'Minhas avaliações',exact:true});
  await catalog.selectOption(row.id);
  await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.startsWith('Pronto para corrigir'));
  assert.equal(await edit.locator('option').count(),4);
  const reopen=p.getByRole('button',{name:'Abrir avaliação',exact:true,includeHidden:true});await p.waitForFunction(()=>![...document.querySelectorAll('#savedAssessments button')].find(b=>b.textContent==='Abrir avaliação').disabled);await reopen.evaluate(b=>b.click());
  await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.startsWith('Pronto para corrigir'));
  const legacyId=crypto.randomUUID();assert.equal((await h.request('/assessments/'+legacyId,{method:'PUT',data:packet(0,{definition:{...Object.fromEntries(['title','subject','kind','date','manifest','editorSnapshot'].map(k=>[k,latest.definition[k]])),schemaVersion:'salta-assessment-definition-v3',blocks:latest.definition.sharedScoring.blocks,display:latest.definition.sharedScoring.display,answers:latest.definition.keys[0].answers},lifecycleVersion:'salta-assessment-lifecycle-v1'})})).status,201);
  // Refresh the catalog without touching the existing records.
  await c.close();({c,p}=await open());await p.getByRole('combobox',{name:'Minhas avaliações',exact:true}).selectOption(row.id);
  const waitReady=()=>p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.startsWith('Pronto para corrigir')&&![...document.querySelectorAll('#savedAssessments button')].find(b=>b.textContent==='Abrir avaliação').disabled);
  await waitReady();await p.getByRole('combobox',{name:'Minhas avaliações',exact:true}).selectOption(legacyId);await waitReady();
  assert.equal(await p.getByLabel('Gabarito em edição',{exact:true}).inputValue(),'');
  await p.getByRole('combobox',{name:'Minhas avaliações',exact:true}).selectOption(row.id);await waitReady();
  // Retain real edit detection while a GET is delayed.
  let release,entered;const seen=new Promise(r=>entered=r),gate=new Promise(r=>release=r);holdGet=async()=>{entered();await gate;};
  await p.getByRole('button',{name:'Abrir avaliação',exact:true,includeHidden:true}).evaluate(b=>b.click());await seen;
  await p.locator('#assessmentTitle').fill('Edição humana durante GET');holdGet=null;release();
  await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').textContent.includes('editada durante a abertura'));
  assert.equal(await p.locator('#assessmentTitle').inputValue(),'Edição humana durante GET');assert.ok(await p.getByRole('button',{name:'Salvar avaliação',exact:true}).isDisabled());
  // A failed GET must not retain the preceding writable context.
  failGet=true;await p.getByRole('combobox',{name:'Minhas avaliações',exact:true}).selectOption(copies[0].id);
  await p.waitForFunction(()=>document.querySelector('#savedAssessments [role=status]').dataset.state==='error');assert.ok(await p.getByRole('button',{name:'Salvar avaliação',exact:true}).isDisabled());
  await c.close();
  for(const reason of ['archived','no-lifecycle']){
   readonlyRecord=reason==='archived';omitLifecycle=reason==='no-lifecycle';({c,p}=await open());
   await p.getByRole('combobox',{name:'Minhas avaliações',exact:true}).selectOption(row.id);
   await p.getByLabel('Gabarito em edição',{exact:true}).locator('option').filter({hasText:'B alterado'}).waitFor({state:'attached'});
   if(await p.locator('#savedAssessments details.library-answers:not([open])').count())await p.locator('#savedAssessments details.library-answers summary').click();
   const inspect=p.getByLabel('Gabarito em edição',{exact:true});assert.ok(await inspect.isEnabled());await inspect.selectOption(bId);
   for(const label of ['Nome do gabarito','Pontuação do gabarito','Precisão da nota do gabarito','Valor Bloco'])assert.ok(await p.getByLabel(label,{exact:true}).isDisabled(),reason+' '+label);
   for(const name of ['Novo gabarito','Duplicar gabarito','Renomear gabarito','Excluir gabarito','Aplicar gabarito','Salvar avaliação'])assert.ok(await p.getByRole('button',{name,exact:true}).isDisabled(),reason+' '+name);
   assert.ok(await p.locator('#savedAssessments .library-answers textarea').isDisabled());assert.ok(await p.locator('[data-e3-answer]').first().isDisabled());
   const before=calls.filter(x=>x.method==='PUT').length;
   await p.locator('[data-e3-answer]').first().evaluate(b=>{b.disabled=false;b.click()});
   await p.getByLabel('Precisão da nota do gabarito',{exact:true}).evaluate(b=>{b.value='2';b.onchange()});
   assert.equal(calls.filter(x=>x.method==='PUT').length,before);
   await inspect.selectOption(latest.definition.keys[0].keyId);await inspect.selectOption(bId);assert.equal(await p.getByLabel('Precisão da nota do gabarito',{exact:true}).inputValue(),'0');
   assert.deepEqual((await(await h.request('/assessments/'+row.id)).json()).record.definition,latest.definition);await p.screenshot({path:out+'/'+engine.name()+'-'+reason+'.png',fullPage:true});await c.close();
  }
  report.cases.push({engine:engine.name(),saved:3,recovered:3,edited:true,duplicatedKey:true,deletedKey:true,duplicatedEvaluation:true,correction:['10,00/10,00','2/6'],requestsPerCard:0,definitionPreserved:true,sameSessionReopen:true,v4ToV3:true,concurrentEditProtected:true,failedOpenClosed:true,readOnly:['archived','no-lifecycle']});
 }catch(e){const page=browser.contexts()[0]?.pages()[0];if(page){await page.screenshot({path:out+'/'+engine.name()+'-failure.png',fullPage:true});writeFileSync(out+'/'+engine.name()+'-failure.txt',await page.locator('body').innerText());}report.errors.push(engine.name()+': '+e.stack)}finally{await browser.close();h.close();}
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));assert.deepEqual(report.errors,[]);assert.equal(report.cases.length,2);console.log('E3-03 persistent browser PASS');
