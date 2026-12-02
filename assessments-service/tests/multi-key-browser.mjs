const {chromium,webkit}=await import(process.env.SALTA_PLAYWRIGHT_MODULE||'playwright');
import {harness} from './helpers.mjs';
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const out=process.env.SALTA_E3_EVIDENCE||'tmp/e3-03';mkdirSync(out,{recursive:true});
const report={synthetic:true,cases:[],errors:[]};
for(const engine of [chromium,webkit]){
 const h=await harness({lifecycle:true}),browser=await engine.launch();
 const calls=[];let contextNo=0;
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
    const response=u.pathname==='/auth/session'?await h.env.AUTH.fetch(new Request('https://salta-auth/session',{headers:{Cookie:h.tokens[actor]}})):await h.request(u.pathname.replace('/assessments/v1','')+u.search,{actor,method:req.method(),...(req.postData()?{data:JSON.parse(req.postData())}:{}),headers:{'X-Salta-Assessment-Lifecycle':'salta-assessment-lifecycle-v1'}});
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
  report.cases.push({engine:engine.name(),saved:3,recovered:3,edited:true,duplicatedKey:true,deletedKey:true,duplicatedEvaluation:true,correction:['10,00/10,00','2/6'],requestsPerCard:0,definitionPreserved:true});await p.screenshot({path:out+'/'+engine.name()+'-reopened.png',fullPage:true});await c.close();
 }catch(e){const page=browser.contexts()[0]?.pages()[0];if(page){await page.screenshot({path:out+'/'+engine.name()+'-failure.png',fullPage:true});writeFileSync(out+'/'+engine.name()+'-failure.txt',await page.locator('body').innerText());}report.errors.push(engine.name()+': '+e.stack)}finally{await browser.close();h.close();}
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));assert.deepEqual(report.errors,[]);assert.equal(report.cases.length,2);console.log('E3-03 persistent browser PASS');
