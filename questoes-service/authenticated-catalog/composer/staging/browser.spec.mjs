import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startSyntheticComposerStage} from './loopback.mjs';
const browsers=createRequire(import.meta.url)('playwright'), output=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
const north='inst-norte · turma-comum · periodo-um', south='inst-norte · turma-dois · periodo-dois';
const selected={institutionId:'inst-norte',classId:'turma-comum',periodId:'periodo-um'};
const status=(page,text)=>page.locator('#draft-state').getByText(text).waitFor();
const line=(page,text)=>page.locator('#stage-status').getByText(text).waitFor();
const b=(page,name)=>page.getByRole('button',{name,exact:true});
async function open(browser,stage,user,width=1360){
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:890}});
 if(user)await context.addCookies([{name:'__Host-salta_session',value:await stage.newSession(user),url:stage.origin+'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),calls=[],errors=[];
 page.on('request',r=>calls.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 await page.goto(stage.origin+'/stage/montador');return {context,page,calls,errors};
}
async function choose(page,scope=north){await line(page,/Acesso confirmado/);await page.getByLabel('Instituição, turma e período',{exact:true}).selectOption({label:scope});}
async function create(page,title='Avaliação de equações'){
 await page.getByLabel('Título do novo rascunho',{exact:true}).fill(title);await b(page,'Criar rascunho').click();
 await status(page,'Salvo · versão 1');return await page.locator('#draft-id').textContent();
}
async function reopen(page,code){
 await page.getByLabel('Código do rascunho',{exact:true}).fill(code);await b(page,'Reabrir rascunho').click();
}
async function catalog(page){await page.getByLabel('Buscar por palavras',{exact:true}).fill('equações');await b(page,'Pesquisar').click();}
async function addPair(page){
 await catalog(page);await b(page,'Adicionar Equações equivalentes').press('Enter');await b(page,'Adicionar Equações com incógnita').click();
}
async function api(page,route,body,other={}){
 return page.evaluate(async ({route,body,scope})=>{
   const check=await fetch('/stage/api/composer/availability');if(!check.ok)throw Error('composer availability '+check.status);
   const {lease}=await check.json();
   const r=await fetch('/stage/api/composer/'+route+'?'+new URLSearchParams(scope),{headers:{'X-Composer-Session':lease,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   return [r.status,await r.json()];
 },{route,body,scope:{...selected,...other}});
}
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' authentic private composer at desktop and 360px; pinned reorder, millipoints, receipt/reopen and logout',async t=>{
   const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticComposerStage({enabled:true});t.after(()=>stage.close());
   for(const width of [1360,360]){
     const {context,page,errors,calls}=await open(browser,stage,'teacher-a',width);
     await choose(page);
     const cap=page.getByText('Escopo em uso: '+north,{exact:true});await cap.waitFor();
     const code=await create(page);assert.match(code,/^[0-9a-f-]{36}$/u);
     await addPair(page);
     await b(page,'Subir questão 2').press('Enter');
     assert.match(await page.locator('#draft-slots li').first().innerText(),/q-002 · revisão 1/u);
     const points=page.getByLabel('Pontos da questão 1',{exact:true});
     assert(await points.evaluate(n=>n===document.activeElement));
     await points.fill('1,2345');await b(page,'Salvar rascunho').click();
     await status(page,/Informe pontos/);assert.equal(await points.getAttribute('aria-invalid'),'true');
     assert.equal((await api(page,'draft',null,{id:code}))[1].draft.version,1);
     await points.fill('2,375');await status(page,'Alterações não salvas.');
     await page.mouse.move(0,0);
     const save=b(page,'Salvar rascunho');
     assert.equal(await save.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(22, 106, 166)');
     await save.press('Enter');await status(page,'Salvo · versão 2');
     assert(await page.locator('#draft-heading').evaluate(n=>n===document.activeElement));
     const saved=(await api(page,'draft',null,{id:code}))[1].draft;
     assert.deepEqual(saved.slots.map(s=>[s.questionId,s.revision,s.pointsMills]),[['q-002',1,2375],['q-001',2,1000]]);
     await page.reload();await choose(page);await reopen(page,code);await status(page,'Versão 2 reaberta.');
     assert.equal(await page.getByLabel('Pontos da questão 1',{exact:true}).inputValue(),'2,375');
     await catalog(page);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
     if(output)await page.screenshot({path:join(output,engine+'-'+width+'-montador.png'),fullPage:true});
     await b(page,'Remover questão 2').click();await b(page,'Salvar rascunho').click();await status(page,'Salvo · versão 3');
     await b(page,'Sair').click();await line(page,'Sessão encerrada.');
     assert.equal(await page.locator('#draft-id').textContent(),'');assert.equal(await page.locator('#draft-slots li').count(),0);
     assert.equal((await context.cookies()).some(c=>c.name==='__Host-salta_session'),false);
     assert(calls.every(url=>url.startsWith(stage.origin+'/')),calls.join(','));
     assert.deepEqual(errors,[]);
     await context.close();
   }
 });
 test(engine+' ordinary conflict preserves local edits; exact withdrawn pin, uncertain receipt, owner/kill guards',async t=>{
   const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticComposerStage();t.after(()=>stage.close());
   const opened=await open(browser,stage,'teacher-a',360),page=opened.page;
   await line(page,'Montador indisponível.');assert.equal(await page.getByRole('region',{name:'Montador privado'}).count(),0);
   assert.equal(stage.counts().composer,0);
   await page.goto(stage.origin+'/stage/questoes');await line(page,/Acesso confirmado/);
   stage.setEnabled(true);await page.goto(stage.origin+'/stage/montador');await choose(page);
   const code=await create(page);await addPair(page);
   let lost=false,committedId,requests=0;
   stage.interceptComposer(async (url,req,response)=>{
     if(!url.pathname.endsWith('/save'))return response;
     requests++;const packet=JSON.parse(new TextDecoder().decode(req.body));
     if(!lost){assert.equal(response.status,200);committedId=packet.requestId;lost=true;throw Error('synthetic lost response');}
     assert.equal(packet.requestId,committedId);return response;
   });
   await b(page,'Salvar rascunho').click();await status(page,/Gravação não confirmada/);
   await b(page,'Tentar confirmar gravação').click();await status(page,'Salvo · versão 2');assert.equal(requests,2);
   stage.interceptComposer(null);
   const peer=await open(browser,stage,'teacher-a');await choose(peer.page);
   const [codeStatus,snapshot]=await api(peer.page,'draft',null,{id:code});assert.equal(codeStatus,200);
   const latest={id:code,requestId:crypto.randomUUID(),expectedVersion:2,title:'Versão da outra sessão',
     slots:snapshot.draft.slots.map(({availability,...s})=>s)};
   assert.equal((await api(peer.page,'save',latest))[0],200);
   const title=page.getByLabel('Título do rascunho',{exact:true});
   await title.fill('Minha edição em conflito');await b(page,'Salvar rascunho').click();await status(page,/Conflito/);
   assert.equal(await title.inputValue(),'Minha edição em conflito');assert.equal((await api(page,'draft',null,{id:code}))[1].draft.version,3);
   await stage.withdrawSyntheticRevision();
   page.once('dialog',d=>d.accept());
   await b(page,'Recuperar último salvo').click();await status(page,'Versão 3 reaberta.');
   assert.equal(await title.inputValue(),'Versão da outra sessão');
   assert.match(await page.locator('#draft-slots li').first().innerText(),/q-001 · revisão 2/u);
   assert.equal(await page.getByText(/Revisão indisponível/).count(),1);
   if(output)await page.screenshot({path:join(output,engine+'-360-vinculo-retirado.png'),fullPage:true});
   await b(page,'Remover questão 1').click();await b(page,'Salvar rascunho').click();await status(page,'Salvo · versão 4');
   await choose(page,south);assert.equal(await page.locator('#draft-id').textContent(),'');
   await reopen(page,code);await status(page,'Rascunho não encontrado neste escopo.');
   await stage.grantSharedSyntheticScope();
   const other=await open(browser,stage,'teacher-b');await choose(other.page);await reopen(other.page,code);
   await status(other.page,'Rascunho não encontrado neste escopo.');
   await other.context.close();
   for(const who of ['student','mapped-owner','no-entitlement',null]){
     const denied=await open(browser,stage,who,360);
     await line(denied.page,/não autorizado|Sessão encerrada/);
     assert.equal(await denied.page.getByRole('region',{name:'Montador privado'}).count(),0);await denied.context.close();
   }
   await choose(page);await reopen(page,code);await status(page,'Versão 4 reaberta.');
   stage.setEnabled(false);await line(page,'Montador indisponível.');
   assert.equal(await page.locator('#draft-slots li').count(),0);
   assert.equal(await page.locator('#draft-id').textContent(),'');assert.equal(await title.inputValue(),'');
   await page.goto(stage.origin+'/stage/questoes');await line(page,/Acesso confirmado/);
   assert.deepEqual(opened.errors,[]);
 });
 test(engine+' transient access preserves dirty and pending edits; create retry visible; moving focus is respected',async t=>{
   const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticComposerStage({enabled:true});t.after(()=>stage.close());
   const {context,page}=await open(browser,stage,'teacher-a',360);
   await choose(page);
   const requests=[],lookupIds=[];let failRead=true;
   stage.interceptComposer(async (url,req,r)=>{
     if(url.pathname.endsWith('/create')){
       assert.equal(r.status,200);
       const packet=JSON.parse(new TextDecoder().decode(req.body));requests.push([packet.id,packet.requestId]);
       if(requests.length===1)throw Error('resolved create response lost');
     }
     if(url.pathname.endsWith('/draft')&&failRead){
       failRead=false;assert.equal(r.status,200);lookupIds.push(url.searchParams.get('id'));throw Error('receipt received; follow-up read failed');
     }
     return r;
   });
   await page.getByLabel('Título do novo rascunho',{exact:true}).fill('Edição em trânsito');
   await b(page,'Criar rascunho').press('Enter');await status(page,/Gravação não confirmada/);
   const retry=b(page,'Tentar confirmar gravação');await retry.waitFor();
   assert(await retry.evaluate(n=>document.activeElement===n));await retry.press('Enter');
   await status(page,/Gravação não confirmada/);await retry.press('Enter');
   await status(page,'Salvo · versão 1');
   assert.deepEqual(requests,[requests[0],requests[0],requests[0]]);assert.deepEqual(lookupIds,[requests[0][0]]);
   const code=(await page.locator('#draft-id').textContent());assert.equal(code,requests[0][0]);
   await addPair(page);
   const heartbeat='**/stage/api/composer/availability';
   const failAvailability=async r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'composer_unavailable'})});
   const bringBack=async()=>{
     await page.unroute(heartbeat,failAvailability);
     const verify=b(page,'Verificar acesso novamente');
     if(await verify.isVisible())await verify.press('Enter').catch(()=>{});
     await line(page,/Acesso confirmado/);
   };
   await page.route(heartbeat,failAvailability);
   await line(page,/Acesso não confirmado/);
   assert.equal(await page.getByRole('region',{name:'Montador privado'}).count(),0);
   await bringBack();
   assert.equal(await page.locator('#draft-slots li').count(),2);await status(page,'Alterações não salvas.');
   let release,hit,held=new Promise(r=>{release=r;}),entered=new Promise(r=>{hit=r;}),saves=[];
   stage.interceptComposer(async (url,req,r)=>{
     if(url.pathname.endsWith('/save')){
       saves.push(JSON.parse(new TextDecoder().decode(req.body)).requestId);
       if(saves.length===1){hit();await held;}
     }
     return r;
   });
   await b(page,'Salvar rascunho').press('Enter');await entered;
   await page.route(heartbeat,failAvailability);
   await line(page,/Acesso não confirmado/);release();
   await page.locator('#draft-state').getByText(/Gravação não confirmada/).waitFor({state:'attached'});
   await bringBack();await retry.press('Enter');await status(page,'Salvo · versão 2');
   assert.equal(saves.length,2);assert.equal(saves[0],saves[1]);
   assert.equal((await api(page,'draft',null,{id:code}))[1].draft.version,2);
   let opened,continueRead;const start=new Promise(r=>{opened=r;}),stop=new Promise(r=>{continueRead=r;});
   stage.interceptComposer(async (url,_req,r)=>{if(url.pathname.endsWith('/draft')){opened();await stop;}return r;});
   try{
     await b(page,'Reabrir rascunho').press('Enter');await start;
     const nav=page.getByRole('link',{name:'Questões',exact:true});await nav.focus();continueRead();
     await status(page,'Versão 2 reaberta.');assert(await nav.evaluate(n=>document.activeElement===n));
   }finally{continueRead();stage.interceptComposer(null);}
   await b(page,'Reabrir rascunho').press('Enter');await status(page,'Versão 2 reaberta.');
   assert(await page.locator('#draft-heading').evaluate(n=>document.activeElement===n));
   const replacement=await stage.newSession('teacher-a');
   await context.addCookies([{name:'__Host-salta_session',value:replacement,url:stage.origin+'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
   await line(page,/A sessão mudou/);
   assert.equal(await page.locator('#draft-id').textContent(),'');
 });
}