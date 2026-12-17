import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {startApp,legacyOrigin} from './shell-loopback.mjs';
import {scopeB} from '../../tests/synthetic.mjs';
import {cases,extras} from '../../formats/staging/synthetic.mjs';
import {direct} from '../../formats/media/staging/fixture.mjs';
const browsers=createRequire(import.meta.url)('playwright'),output=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
const b=(p,label)=>p.getByRole('button',{name:label,exact:true});
const shellScope='inst-sul · turma-comum · periodo-um',another='inst-norte · turma-dois · periodo-dois';
const quest=p=>p.locator('.qapp-entry');
const view=p=>p.locator('[data-salta-questoes-app]');
const draft=(page,label)=>page.locator('#qapp-draft-status').getByText(label).waitFor();
async function opened(browser,stage,who,width){
 const c=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:900}});
 const p=await c.newPage(),requests=[],errors=[];
 p.on('request',r=>requests.push(r.url()));p.on('pageerror',e=>errors.push(e.message));
 // No browser request can reach the live legacy host: all external requests are terminated here.
 // This lets the unchanged native shell exercise its own verificarSessao/logout flow offline.
 await c.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin===stage.origin||u.protocol==='blob:')return route.continue();
   if(u.origin===legacyOrigin&&['/auth/session','/auth/logout'].includes(u.pathname)&&!u.search){
     const what=u.pathname.split('/').at(-1);
     assert.equal(route.request().method(),what==='session'?'GET':'POST');
     const native=(await c.cookies(stage.origin)).find(x=>x.name==='__Host-salta_session');
     const r=await stage.legacyAuth(what,native?'__Host-salta_session='+native.value:null);
     return route.fulfill({status:r.status,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':stage.origin,
      'Access-Control-Allow-Credentials':'true','Cache-Control':'no-store'},body:await r.text()});
   }
   return route.abort('blockedbyclient');
 });
 await p.goto(who?await stage.bootstrapUrl(who):stage.pageUrl);
 return {c,p,requests,errors};
}
async function activate(p,scope=shellScope){
 await quest(p).waitFor();await quest(p).click();
 await p.getByRole('heading',{name:'Questões',exact:true}).waitFor();
 const field=p.getByLabel('Instituição, turma e período',{exact:true});await field.selectOption({label:scope});return field;
}
async function capture(p,file){
 await p.waitForFunction(async()=>{
   window.scrollTo({top:0,left:0,behavior:'instant'});
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   return scrollY===0;
 },null,{timeout:8000});
 await p.screenshot({path:file,fullPage:true});
}
async function styles(p,node){
 return node.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color,s.borderTopColor];});
}
async function show(p,query,title){
 await p.getByLabel('Buscar por palavras',{exact:true}).fill(query);
 await b(p,'Pesquisar').press('Enter');await b(p,title).press('Enter');
 await p.locator('#qapp-detail').getByRole('heading',{name:title,exact:true}).waitFor();
}
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' exact native Professor default baseline and candidate do not load or probe Questões',async t=>{
   const browser=await browsers[engine].launch();t.after(()=>browser.close());
   for(const baseline of [true,false]){
     const stage=await startApp({baseline,optIn:false});t.after(()=>stage.close());
     const {c,p,requests,errors}=await opened(browser,stage,'teacher-b',360);
     await p.locator('#appShell').waitFor();
     assert.equal(await p.getByRole('link',{name:/Diário de classe/}).count()>0,true);
     assert.equal(await quest(p).count(),0);
     assert.equal(await view(p).isVisible(),false);
     assert(!requests.some(x=>x.includes('/salta-questoes/')));assert.deepEqual(stage.calls(),[]);
     assert.deepEqual(errors,[]);await c.close();
   }
 });
 test(engine+' actual native shell, catalog v2 + media and manual compatible draft, no v2 attach',async t=>{
   const browser=await browsers[engine].launch();t.after(()=>browser.close());
   const stage=await startApp({enabled:true,optIn:true});t.after(()=>stage.close());
   for(const width of [1360,360]){
    const {c,p,requests,errors}=await opened(browser,stage,'teacher-b',width);
    await activate(p);
    assert(await p.locator('#teacherShellSidebar').count());assert(await p.locator('#sair').isVisible());
    const create=b(p,'Criar rascunho'),secondary=b(p,'Voltar às ferramentas');
    await p.mouse.move(0,0);
    assert.deepEqual(await styles(p,create),['rgb(22, 106, 166)','rgb(255, 255, 255)','rgb(22, 106, 166)']);
    await create.hover();assert.equal((await styles(p,create))[0],'rgb(23, 50, 77)');
    assert.deepEqual(await styles(p,secondary),['rgb(255, 255, 255)','rgb(23, 50, 77)','rgb(129, 149, 168)']);
    await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Avaliação de equações no Professor');
    await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
    const code=await p.locator('#qapp-code').textContent();
    const status=p.locator('#qapp-draft-status');
    assert.equal(await status.getAttribute('aria-live'),'polite');
    assert.equal(await status.locator('svg').getAttribute('aria-hidden'),'true');
    assert.match(await status.locator('use').getAttribute('href'),/#v2-check-circle$/u);
    assert.deepEqual(await styles(p,b(p,'Salvar rascunho')),['rgb(245, 248, 251)','rgb(81, 101, 121)','rgb(187, 199, 210)']);
    await show(p,'figura direta',direct.title);
    const image=p.locator('#qapp-detail').getByRole('img',{name:direct.alt,exact:true});await image.waitFor();
    assert(await image.evaluate(n=>n.src.startsWith('blob:')&&n.naturalWidth===48&&n.naturalHeight===32));
    await p.getByText('Revisão disponível apenas para consulta.',{exact:true}).waitFor();
    assert.equal(await b(p,'Adicionar ao rascunho').count(),0);
    if(output)await capture(p,join(output,engine+'-'+width+'-midia.png'));
    await show(p,'outra instituição','Equações de outra instituição');
    await b(p,'Adicionar ao rascunho').press('Enter');await draft(p,'Alterações não salvas.');
    assert.match(await status.locator('use').getAttribute('href'),/#v2-clock$/u);
    const points=p.getByLabel('Pontos da questão 1',{exact:true});
    const fieldId=await points.getAttribute('id');
    await p.waitForFunction(id=>{
      const n=document.getElementById(id),r=n?.getBoundingClientRect(),mast=document.querySelector('.teacher-shell-topbar').getBoundingClientRect();
      return n===document.activeElement&&r.top>=Math.max(0,mast.bottom-1)&&r.bottom<=innerHeight+1;
    },fieldId,{timeout:4000});
    await points.fill('2,375');
    let responses=0;
    stage.hold(async ({u,result})=>{
     if(u.pathname.endsWith('/draft/save')&&responses++===0){assert.equal(result.status,200);throw Error('synthetic response loss after real commit');}
    });
    await b(p,'Salvar rascunho').press('Enter');
    await draft(p,'Gravação não confirmada. Confirme a mesma operação.');
    assert.match(await status.locator('use').getAttribute('href'),/#v2-circle-x$/u);
    stage.hold(null);
    await b(p,'Confirmar a mesma gravação').press('Enter');await draft(p,'Salvo · versão 2');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
    assert(await p.locator('#qapp-composer').evaluate(n=>n===document.activeElement));
    if(output)await capture(p,join(output,engine+'-'+width+'-rascunho.png'));
    await p.goto(stage.pageUrl);await activate(p);
    await p.getByLabel('Código do rascunho',{exact:true}).fill(code);
    await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Versão 2 reaberta.');
    assert.equal(await p.getByLabel('Pontos da questão 1',{exact:true}).inputValue(),'2,375');
    await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
    assert.equal(await quest(p).count(),0);assert.equal(await p.locator('#qapp-code').textContent(),'');
    assert.equal(await p.locator('#qapp-detail img').count(),0);
    assert(!requests.some(url=>/original\/|derivative\/|solucao-reservada/i.test(url)));
    assert.deepEqual(errors,[]);
    await c.close();
   }
 });
 test(engine+' catalog reports incomplete responses and recovers without a reload',async t=>{
   const browser=await browsers[engine].launch();t.after(()=>browser.close());
   const stage=await startApp({enabled:true,optIn:true});t.after(()=>stage.close());
   for(const width of [360,1360]){
     const {c,p,errors}=await opened(browser,stage,'teacher-b',width);
     await p.setViewportSize({width,height:width===360?650:900});
     await activate(p);
     const malformed=route=>route.fulfill({status:200,json:{scope:null}});
     const api=path=>u=>u.origin===stage.origin&&u.pathname==='/salta-questoes/api/catalog/'+path;
     await p.route(api('search'),malformed,{times:1});
     await p.getByLabel('Buscar por palavras',{exact:true}).fill('figura direta');
     await b(p,'Pesquisar').press('Enter');
     await p.locator('#qapp-search-status').getByText('Não foi possível pesquisar neste escopo.',{exact:true}).waitFor({timeout:4500});
     assert.equal(await p.locator('#qapp-results button').count(),0);
     await b(p,'Pesquisar').press('Enter');
     const first=p.locator('#qapp-results button').first();await first.waitFor();
     await p.route(api('item'),malformed,{times:1});await first.press('Enter');
     const itemStatus=p.locator('#qapp-results li').first().getByRole('status');
     assert.equal(await itemStatus.getAttribute('aria-live'),'polite');
     await itemStatus.getByText('Não foi possível abrir. Selecione a questão novamente para tentar.',{exact:true}).waitFor({timeout:4500});
     await p.waitForFunction(()=>{
       const li=document.querySelector('#qapp-results li'),n=li.querySelector('[role=status]'),b=li.querySelector('button');
       const r=n.getBoundingClientRect(),anchor=b.getBoundingClientRect();
       const top=Math.max(0,document.querySelector('.teacher-shell-topbar')?.getBoundingClientRect().bottom??0);
       return document.activeElement===b&&r.top>=top&&r.bottom<=innerHeight&&anchor.top>=top&&anchor.bottom<=innerHeight;
     },null,{timeout:4500});
     assert.equal(await p.locator('#qapp-detail img').count(),0);
     await first.press('Enter');await p.locator('#qapp-detail img').waitFor();
     assert.deepEqual(errors,[]);
     await c.close();
   }
 });
 test(engine+' cached opt-in kill and grant denial; old response never reopens wrong scope',async t=>{
   const browser=await browsers[engine].launch();t.after(()=>browser.close());
   const stage=await startApp({enabled:true,optIn:true});t.after(()=>stage.close());
   const {p,c}=await opened(browser,stage,'teacher-b',360),fields=await activate(p);
   let signal,resume;const hit=new Promise(r=>{signal=r;}),delay=new Promise(r=>{resume=r;});
   stage.hold(async ({u,result})=>{if(u.pathname.endsWith('/catalog/media')){assert.equal(result.status,200);signal();await delay;}});
   try{
    await p.getByLabel('Buscar por palavras',{exact:true}).fill('figura direta');
    await b(p,'Pesquisar').press('Enter');await b(p,direct.title).press('Enter');await hit;
    await fields.selectOption({label:another});
    await show(p,'outro período','Equações de outro período');resume();
   }finally{resume();stage.hold(null);}
   assert.equal(await p.locator('#qapp-detail img').count(),0);
   await fields.selectOption({label:shellScope});await show(p,'figura direta',direct.title);
   await p.locator('#qapp-detail img').waitFor();
   await stage.quarantineDirect();await p.getByText('Esta revisão não está mais ativa. Pesquise novamente.',{exact:true}).waitFor();
   assert.equal(await p.locator('#qapp-detail img').count(),0);
   stage.enable(false);await quest(p).waitFor({state:'detached'});
   assert.equal(await view(p).isVisible(),false);assert.equal(await p.locator('#appShell').isVisible(),true);
   stage.enable(true);
   for(const who of ['student','no-entitlement',null]){
    const denied=await opened(browser,stage,who,360);
    if(who)await denied.p.locator('#appShell').waitFor();else await denied.p.locator('#loginScreen').waitFor();
    await denied.p.waitForFunction(()=>{
     return !document.querySelector('.qapp-entry')&&document.querySelector('[data-salta-questoes-app]').hidden;
    });
    await denied.c.close();
   }
   await c.close();
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' same Professor shell explicitly upgrades and reopens a real mixed private draft',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true});t.after(()=>stage.close());
  const number=cases.find(x=>x.kind==='numeric');
  for(const width of [1360,360]){
   const {c,p,errors}=await opened(browser,stage,'teacher-b',width);
   await activate(p);
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Avaliação com formatos ampliados');
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const code=await p.locator('#qapp-code').textContent();
   await show(p,'outra instituição','Equações de outra instituição');
   await b(p,'Adicionar ao rascunho').press('Enter');
   await show(p,'Interpretação de texto',extras[0].title);
   await p.getByText('Revisão disponível apenas para consulta.',{exact:true}).waitFor();
   assert.equal(await b(p,'Adicionar ao rascunho').count(),0);
   await show(p,'Numérica',number.title);
   assert(!((await p.locator('#qapp-detail').textContent()).includes('98125.33')));
   await b(p,'Adicionar ao rascunho').press('Enter');
   const point=p.getByLabel('Pontos da questão 2',{exact:true});
   assert(await point.evaluate(n=>n===document.activeElement));
   await point.fill('2,375');
   let confirmation;
   p.once('dialog',async d=>{confirmation=d.message();await d.dismiss();});
   await b(p,'Salvar rascunho').press('Enter');
   await p.waitForFunction(()=>document.querySelector('#qapp-draft-status').textContent.includes('Alterações não salvas.'));
   assert.match(confirmation,/deixará de abrir no modo anterior/u);
   const rows=async()=>Number((await stage.db.prepare('SELECT COUNT(*) AS n FROM qcp_commits WHERE id=?').bind(code).first()).n);
   assert.equal(await rows(),1);
   p.once('dialog',async d=>d.accept());
   let lost=false;
   stage.hold(async ({u,result})=>{
    if(u.pathname.endsWith('/draft-v2/save')&&!lost){lost=true;assert.equal(result.status,200);throw Error('synthetic response loss');}
   });
   await b(p,'Salvar rascunho').press('Enter');
   await draft(p,'Gravação não confirmada. Confirme a mesma operação.');
   stage.hold(null);await b(p,'Confirmar a mesma gravação').press('Enter');
   await draft(p,'Salvo · versão 2');assert.equal(await rows(),2);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   assert(await p.locator('#qapp-composer').evaluate(n=>n===document.activeElement));
   if(output)await capture(p,join(output,engine+'-'+width+'-formatos-ampliados.png'));
   await p.goto(stage.pageUrl);await activate(p);
   await p.getByLabel('Código do rascunho',{exact:true}).fill(code);
   await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Versão 2 reaberta.');
   assert.equal(await p.getByLabel('Pontos da questão 2',{exact:true}).inputValue(),'2,375');
   assert(await p.locator('#qapp-slots').textContent().then(x=>x.includes(number.id)));
   stage.composerEnable(false);
   await p.goto(stage.pageUrl);await activate(p);
   await p.getByLabel('Código do rascunho',{exact:true}).fill(code);
   await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Este rascunho requer o acesso aos formatos ampliados.');
   await show(p,'Numérica',number.title);
   await p.getByText('Revisão disponível apenas para consulta.',{exact:true}).waitFor();
   assert.equal(await b(p,'Adicionar ao rascunho').count(),0);
   stage.composerEnable(true);
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await p.locator('#qapp-code').textContent(),'');
   assert.equal(await p.evaluate(()=>localStorage.getItem('salta-questoes')),null);
   assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' authentic draft library, stable input, recovery and conflict',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,draftRecovery:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors,requests}=await opened(browser,stage,'teacher-b',width);
   const field=await activate(p),library=p.getByRole('region',{name:'Minhas avaliações'});
   const title=p.getByLabel('Título do rascunho',{exact:true});
   const createTitle='Álgebra do Professor '+width;
   await library.waitFor();await p.getByLabel('Título do novo rascunho',{exact:true}).fill(createTitle);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const code=await p.locator('#qapp-code').textContent();
   const list=async q=>{await p.getByLabel('Filtrar por título',{exact:true}).fill(q);await b(p,'Atualizar lista').press('Enter');};
   await list('algebra do professor '+width);await b(library,createTitle).waitFor();
   assert.deepEqual(await styles(p,b(library,createTitle)),['rgb(255, 255, 255)','rgb(23, 50, 77)','rgb(129, 149, 168)']);
   await show(p,'outra instituição','Equações de outra instituição');
   await b(p,'Adicionar ao rascunho').press('Enter');await draft(p,'Salvo · versão 2');
   const autos=()=>stage.calls().filter(r=>r.method==='POST'&&r.path.endsWith('/autosave')).length;
   const point=p.getByLabel('Pontos da questão 1',{exact:true});
   const n=autos();await point.fill('2,');
   await draft(p,'Alterações não salvas.');
   assert.equal(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false);
   await draft(p,'Informe de 0,001 a 1.000 pontos, com até três casas decimais.');
   assert.equal(autos(),n);assert.equal(await point.inputValue(),'2,');
   let reached,release;
   const entered=new Promise(r=>{reached=r;}),held=new Promise(r=>{release=r;});
   let seen=0;
   stage.hold(async ({u,result})=>{
    if(u.pathname.endsWith('/autosave')&&seen++===0){assert.equal(result.status,200);reached();await held;}
   });
   try{
    await point.fill('2,375');await entered;await draft(p,'Salvando…');
    await title.fill(createTitle+' revisada');
    assert(await title.evaluate(x=>x===document.activeElement));
    assert.equal(autos(),n+1);
   }finally{release();stage.hold(null);}
   try{await draft(p,'Salvo · versão 4');}catch(error){
     const current=await stage.db.prepare('SELECT MAX(version) AS version FROM qcp_commits WHERE id=?').bind(code).first();
     throw new Error('Queued autosave status: '+(await p.locator('#qapp-draft-status').textContent())+'; DB version '+current?.version+'; application autosave requests '+autos(),{cause:error});
   }
   assert.equal(await title.inputValue(),createTitle+' revisada');
   assert(await title.evaluate(x=>x===document.activeElement));
   const record=async()=>await stage.db.prepare('SELECT title,version,request_id,slots FROM qcp_commits WHERE id=? ORDER BY version DESC LIMIT 1').bind(code).first();
   assert.equal(await record().then(x=>x.title),createTitle+' revisada');
   assert.equal(await record().then(x=>JSON.parse(x.slots)[0].pointsMills),2375);

   let fail=true;
   stage.hold(async ({u,result})=>{
    if(u.pathname.endsWith('/autosave')&&fail){fail=false;assert.equal(result.status,200);throw Error('synthetic receipt loss after append');}
   });
   await title.fill(createTitle+' confirmada');await draft(p,'Gravação não confirmada. Confirme a mesma operação.');
   const committed=await record();
   stage.hold(null);await b(p,'Confirmar a mesma gravação').press('Enter');await draft(p,'Salvo · versão 5');
   assert.deepEqual(await record(),committed);

   await p.goto(stage.pageUrl);await activate(p);
   await list('algebra do professor '+width);
   await b(library,createTitle+' confirmada').press('Enter');await draft(p,'Versão 5 reaberta.');
   assert.equal(await point.inputValue(),'2,375');assert(await p.locator('#qapp-composer').evaluate(n=>n===document.activeElement));
   if(output)await capture(p,join(output,engine+'-'+width+'-minhas-avaliacoes.png'));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   const alt='__Host-salta_session='+await stage.token('teacher-b');
   const idScope={institutionId:'inst-sul',classId:'turma-comum',periodId:'periodo-um'};
   const conflict=await stage.nativeComposer(1,'save',alt,idScope,{id:code,requestId:crypto.randomUUID(),expectedVersion:5,
      title:'Versão de outra aba',slots:JSON.parse(committed.slots)});
   assert.equal(conflict.status,200,await conflict.text());
   await title.fill('Minha edição em conflito');
   await draft(p,'Conflito de versão. Versão 6 no servidor. Suas alterações foram mantidas.');
   assert.equal(await title.inputValue(),'Minha edição em conflito');
   assert.equal(await record().then(x=>x.version),6);
   p.once('dialog',async d=>d.accept());await b(p,'Recuperar versão salva').press('Enter');
   await draft(p,'Versão 6 reaberta.');assert.equal(await title.inputValue(),'Versão de outra aba');

   await show(p,'Numérica',cases.find(x=>x.kind==='numeric').title);
   await b(p,'Adicionar ao rascunho').press('Enter');
   await draft(p,'Confirme no botão Salvar rascunho para usar formatos ampliados.');
   assert.equal(await record().then(x=>x.version),6);
   p.once('dialog',async d=>d.dismiss());await b(p,'Salvar rascunho').press('Enter');
   assert.equal(await record().then(x=>x.version),6);
   p.once('dialog',async d=>d.accept());await b(p,'Recuperar versão salva').press('Enter');await draft(p,'Versão 6 reaberta.');
   await p.getByLabel('Ordenar avaliações',{exact:true}).selectOption('title');
   let sent,closeRace;
   const sentSignal=new Promise(r=>{sent=r;}),keepOpen=new Promise(r=>{closeRace=r;});
   stage.hold(async({u,result})=>{if(u.pathname.endsWith('/autosave')){assert.equal(result.status,200);sent();await keepOpen;}});
   try{
     await title.fill('Primeira edição já enviada');await sentSignal;
     await title.fill('Edição não enviada no escopo antigo');
     const beforeScope=autos(),beforeRequests=requests.length;p.once('dialog',async d=>d.accept());
     await p.getByLabel('Instituição, turma e período',{exact:true}).selectOption({label:another});
     await p.getByText('Nenhum rascunho encontrado.',{exact:true}).waitFor();
     closeRace();
     assert.equal(await p.getByLabel('Filtrar por título',{exact:true}).inputValue(),'');
     assert.equal(await p.getByLabel('Ordenar avaliações',{exact:true}).inputValue(),'recent');
     const scopeRequests=requests.slice(beforeRequests).map(raw=>new URL(raw)).filter(u=>u.pathname.endsWith('/drafts')&&u.searchParams.get('classId')==='turma-dois');
     assert(scopeRequests.length>0);assert(scopeRequests.every(u=>!u.searchParams.has('q')&&u.searchParams.get('sort')==='recent'));
     assert.equal(await p.locator('#qapp-code').textContent(),'');
     assert.equal(autos(),beforeScope);assert.equal(await record().then(x=>x.title),'Primeira edição já enviada');
   }finally{closeRace();stage.hold(null);}
   stage.recoveryEnable(false);
   await p.goto(stage.pageUrl);await activate(p);assert.equal(await library.count(),0);
   stage.recoveryEnable(true);
   await library.waitFor();await p.getByLabel('Filtrar por título',{exact:true}).fill('Nunca enviar após sair');
   const filterSent=p.waitForRequest(r=>new URL(r.url()).searchParams.get('q')==='Nunca enviar após sair');
   await p.getByLabel('Ordenar avaliações',{exact:true}).selectOption('title');await filterSent;
   await p.getByText('Nenhum rascunho encontrado.',{exact:true}).waitFor();
   const beforeLogout=requests.length;
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await p.locator('#qapp-code').textContent(),'');assert.equal(await p.locator('#qapp-draft-list li').count(),0);
   assert.equal(await p.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(s=>/Álgebra do Professor|Minha edição em conflito/u.test(s))),false);
   assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' private exact favorites and collections open in the existing catalog and respect composer compatibility',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,teacherReferences:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors,requests}=await opened(browser,stage,'teacher-b',width);const selectScope=await activate(p);
   const panel=p.getByRole('region',{name:'Favoritos e coleções'}),refStatus=p.locator('#qapp-ref-status');
   const exact='q-009 · revisão 1',rich=direct.id+' · revisão 1',title='Funções para revisar no período '+width;
   const readStatus=s=>refStatus.getByText(s,{exact:true}).waitFor();
   await panel.waitFor();await readStatus('Nenhuma referência guardada.');
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Rascunho com referências '+width);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const code=await p.locator('#qapp-code').textContent();
   await show(p,'outra instituição','Equações de outra instituição');
   assert.deepEqual(await styles(p,b(p,'Favoritar revisão')),['rgb(255, 255, 255)','rgb(23, 50, 77)','rgb(129, 149, 168)']);
   let lost=false;
   stage.hold(async({u,result})=>{if(u.pathname.endsWith('/references/change')&&!lost){lost=true;assert.equal(result.status,200);throw Error('discard exact just-committed receipt');}});
   await b(p,'Favoritar revisão').press('Enter');await readStatus('Mudança não confirmada. Confirme a mesma operação.');
   stage.hold(null);await b(panel,'Confirmar a mesma mudança').press('Enter');await readStatus('Referência guardada.');
   await b(panel,'Abrir referência '+exact).waitFor();
   assert.equal(await b(panel,'Abrir referência '+exact).count(),1);
   await p.getByLabel('Nova coleção',{exact:true}).fill(title);
   await b(panel,'Criar coleção').press('Enter');await readStatus('Coleção criada.');
   await p.getByText('Em uso: '+title,{exact:true}).waitFor();
   await p.getByLabel('Nome da coleção selecionada',{exact:true}).fill(title+' revisadas');
   await b(panel,'Renomear coleção').press('Enter');await readStatus('Coleção atualizada.');
   await b(p,'Adicionar à coleção selecionada').press('Enter');await readStatus('Referência guardada.');
   await b(panel,'Abrir referência '+exact).press('Enter');
   await p.locator('#qapp-detail').getByRole('heading',{name:'Equações de outra instituição',exact:true}).waitFor();
   assert(await p.locator('#qapp-item').evaluate(n=>n===document.activeElement));
   await b(p,'Adicionar ao rascunho').press('Enter');await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 2');
   assert.equal(await p.locator('#qapp-code').textContent(),code);
   await show(p,'figura direta',direct.title);
   assert(await p.locator('#qapp-detail').getByRole('img',{name:direct.alt,exact:true}).count());
   await b(p,'Adicionar à coleção selecionada').press('Enter');await readStatus('Referência guardada.');
   await b(panel,'Abrir referência '+rich).press('Enter');
   await p.getByText('Revisão disponível apenas para consulta.',{exact:true}).waitFor();
   assert.equal(await b(p,'Adicionar ao rascunho').count(),0);
   if(output)await capture(p,join(output,engine+'-'+width+'-favoritos-colecoes.png'));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   await b(panel,'Remover referência '+rich).press('Enter');await readStatus('Referência removida.');
   await b(panel,'Abrir referência '+rich).waitFor({state:'detached'});
   await p.getByLabel('Referências guardadas',{exact:true}).selectOption('favorites');
   await p.getByText('Em uso: Favoritos',{exact:true}).waitFor();
   await b(panel,'Abrir referência '+exact).waitFor();
   await b(panel,'Remover referência '+exact).press('Enter');await readStatus('Referência removida.');
   await b(panel,'Abrir referência '+exact).waitFor({state:'detached'});
   await p.getByLabel('Nova coleção',{exact:true}).fill('Nome restrito ao escopo antigo');
   const start=requests.length;await selectScope.selectOption({label:another});
   await readStatus('Nenhuma referência guardada.');
   assert.equal(await p.getByLabel('Nova coleção',{exact:true}).inputValue(),'');
   assert.equal(await p.getByLabel('Referências guardadas',{exact:true}).inputValue(),'favorites');
   assert.equal(await p.getByText('Em uso: '+title+' revisadas',{exact:true}).count(),0);
   assert(!requests.slice(start).some(raw=>/restrito|revisadas/u.test(decodeURIComponent(raw))));
   stage.referencesEnable(false);
   await panel.waitFor({state:'hidden'});
   stage.referencesEnable(true);
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await p.locator('#qapp-ref-list li').count(),0);
   assert.equal(await p.locator('#qapp-ref-new').inputValue(),'');
   assert.equal(await p.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(s=>/Funções para revisar/u.test(s))),false);
   assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' automatic official Math preview is read-only, selection accepted and reopened in the same Professor draft',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,automaticAssembly:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors}=await opened(browser,stage,'teacher-b',width);await activate(p);
   const panel=p.getByRole('region',{name:'Montagem automática',exact:true}),status=p.locator('#qapp-auto-status');
   const wait=s=>status.getByText(s,{exact:true}).waitFor();
   const row=panel.getByRole('group',{name:'Critério 1',exact:true});
   const apply=b(panel,'Aplicar seleção ao rascunho'),run=b(panel,'Gerar prévia');
   await panel.waitFor();
   assert.equal(await run.isDisabled(),true);
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Seleção matemática '+width);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const id=await p.locator('#qapp-code').textContent(),title=p.getByLabel('Título do rascunho',{exact:true});
   const current=()=>stage.db.prepare('SELECT version,slots FROM qcp_commits WHERE id=? ORDER BY version DESC LIMIT 1').bind(id).first();
   await title.fill('Alteração manual não salva');
   assert.equal(await run.isDisabled(),true);
   await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 2');
   const count=row.getByLabel('Quantidade',{exact:true});
   await row.getByLabel('Conteúdo (identificador do catálogo)',{exact:true}).fill('equacoes');
   await count.fill('24');await run.press('Enter');
   await wait('Seleção incompleta. Ajuste os critérios ou continue no montador manual.');
   assert.equal(await apply.count(),0);assert.equal((await current()).version,2);
   await count.fill('3');await panel.getByLabel('Pontos por questão selecionada',{exact:true}).fill('1,750');
   await run.press('Enter');await wait('Prévia pronta. Revise antes de aplicar.');
   assert(await p.locator('#qapp-auto-result-heading').evaluate(n=>n===document.activeElement));
   assert.deepEqual((await styles(p,apply)).slice(0,2),['rgb(22, 106, 166)','rgb(255, 255, 255)']);
   assert.equal((await current()).version,2);
   if(output)await capture(p,join(output,engine+'-'+width+'-montagem-automatica.png'));
   p.once('dialog',async d=>d.dismiss());await apply.press('Enter');assert.equal((await current()).version,2);
   let lost=false,applied;
   stage.hold(async({u,result})=>{
    if(u.pathname.endsWith('/assembly/apply')&&!lost){lost=true;assert.equal(result.status,200);throw Error('fixture: committed response lost');}
   });
   p.once('dialog',async d=>d.accept());await apply.press('Enter');
   await wait('Aplicação não confirmada. Confirme o mesmo pedido.');applied=await current();
   assert.equal(applied.version,3);assert.equal(JSON.parse(applied.slots).length,3);
   assert(JSON.parse(applied.slots).every(s=>s.pointsMills===1750));
   stage.hold(null);await b(panel,'Confirmar a mesma aplicação').press('Enter');
   await wait('Seleção aplicada. Rascunho na versão 3.');await draft(p,'Salvo · versão 3');
   assert.deepEqual(await current(),applied);
   await p.goto(stage.pageUrl);await activate(p);
   await p.getByLabel('Código do rascunho',{exact:true}).fill(id);
   await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Versão 3 reaberta.');
   assert.equal(await p.getByLabel('Pontos da questão 3',{exact:true}).inputValue(),'1,75');
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   let editArrival,editResume;
   const onEdit=new Promise(r=>{editArrival=r;}),heldEdit=new Promise(r=>{editResume=r;});
   stage.hold(async({u,result})=>{if(u.pathname.endsWith('/assembly/preview')){assert.equal(result.status,200);editArrival();await heldEdit;}});
   try{
     await run.press('Enter');await onEdit;
     await title.fill('Edição manual enquanto calculava');
     await wait('Ajuste os critérios e gere uma nova prévia.');
     editResume();
     assert.equal(await apply.count(),0);
     p.once('dialog',async d=>d.accept());
     await b(p,'Recuperar versão salva').press('Enter');await draft(p,'Versão 3 reaberta.');
     assert.equal(await p.locator('#qapp-auto-items li').count(),0);
   }finally{editResume();stage.hold(null);}
   let arrived,resume;
   const started=new Promise(r=>{arrived=r;}),release=new Promise(r=>{resume=r;});
   stage.hold(async({u,result})=>{if(u.pathname.endsWith('/assembly/preview')){assert.equal(result.status,200);arrived();await release;}});
   try{
     await run.press('Enter');await started;
     await p.getByLabel('Instituição, turma e período',{exact:true}).selectOption({label:another});
     resume();await p.getByText('Nenhuma prévia gerada.',{exact:true}).waitFor();
     assert.equal(await apply.count(),0);assert.equal(await p.locator('#qapp-auto-items li').count(),0);
   }finally{resume();stage.hold(null);}
   stage.assemblyEnable(false);await panel.waitFor({state:'hidden'});stage.assemblyEnable(true);
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await p.locator('#qapp-auto-items li').count(),0);assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' authenticated private authoring keeps exact versions in the existing draft and never replays saved correctness',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,privateAuthoring:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors}=await opened(browser,stage,'teacher-b',width);await activate(p);
   const panel=p.getByRole('region',{name:'Questões autorais deste rascunho'}),field=label=>panel.getByLabel(label,{exact:true});
   const form=panel.getByRole('form',{name:'Editar questão autoral'}),wait=text=>panel.getByRole('status').getByText(text,{exact:true}).waitFor();
   assert.equal(await panel.count(),0);
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Autoria dentro da avaliação '+width);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const id=await p.locator('#qapp-code').textContent();
   const row=()=>stage.db.prepare('SELECT slots,version FROM qcp_commits WHERE id=? ORDER BY version DESC LIMIT 1').bind(id).first();
   await b(panel,'Nova questão autoral').press('Enter');
   await field('Título da questão autoral').fill('Equação autoral '+width);
   const authoredTitle='Equação autoral '+width;
   await field('Enunciado autoral').fill('Calcule a expressão indicada.');
   await field('Expressão matemática simples').fill('20% e x<y>0');
   for(const [i,k]of ['A','B','C','D'].entries())await field('Alternativa '+k).fill('Valor '+(i+1));
   const key=field('Alternativa correta (obrigatória a cada revisão)');
   await key.selectOption('1');
   assert.equal(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false);
   p.once('dialog',async d=>d.dismiss());await b(p,'Voltar às ferramentas').press('Enter');
   assert.equal(await field('Título da questão autoral').inputValue(),authoredTitle);await panel.waitFor();
   let lost=false;stage.hold(async({u,result})=>{
    if(u.pathname.endsWith('/authoring/create')&&!lost){lost=true;assert.equal(result.status,200);throw Error('synthetic authored receipt lost');}
   });
   await b(form,'Salvar questão autoral').press('Enter');await wait('Autoria não confirmada. Confirme a mesma gravação.');
   assert.equal(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false);
   p.once('dialog',async d=>d.dismiss());await b(p,'Voltar às ferramentas').press('Enter');
   await b(panel,'Confirmar a mesma autoria').waitFor();
   stage.hold(null);await b(panel,'Confirmar a mesma autoria').press('Enter');await wait('Questão autoral salva · revisão 1.');
   assert.deepEqual(JSON.parse((await row()).slots),[]);
   assert.equal(await key.inputValue(),'');
   await b(panel,'Anexar revisão autoral').press('Enter');
   p.once('dialog',async d=>d.accept());await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 2');
   assert.equal(JSON.parse((await row()).slots)[0].sourceKind,'authored');
   await b(panel,'Abrir revisão autoral').press('Enter');
   await wait('Revisão aberta. Informe novamente a chave ou os critérios para salvar outra revisão.');
   assert.equal(await key.inputValue(),'');assert.match(await field('Expressão matemática simples').inputValue(),/x < y > 0/u);
   await b(form,'Salvar questão autoral').press('Enter');await wait('Informe novamente a alternativa correta.');
   await key.selectOption('2');await field('Título da questão autoral').fill(authoredTitle+' revisada');
   await b(form,'Salvar questão autoral').press('Enter');await wait('Questão autoral salva · revisão 2.');
   assert.equal(JSON.parse((await row()).slots)[0].revision,1);
   await panel.getByText('No rascunho: revisão 1. Editar aqui não troca a revisão anexada.',{exact:true}).waitFor();
   p.once('dialog',async d=>d.accept());await b(panel,'Trocar para revisão 2').press('Enter');
   await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 3');
   assert.equal(JSON.parse((await row()).slots)[0].revision,2);

   await b(panel,'Nova questão autoral').press('Enter');await field('Tipo da questão autoral').selectOption('discursive');
   await field('Título da questão autoral').fill('Discursiva privada '+width);
   await field('Enunciado autoral').fill('Explique os passos da solução.');
   await field('Novos critérios, um por linha').fill('RUBRICA PRIVADA DA FIXTURE');
   await field('Espaço de resposta').selectOption('lines');await field('Quantidade de linhas ou quadros').fill('5');
   await b(form,'Salvar questão autoral').press('Enter');await wait('Questão autoral salva · revisão 1.');
   await b(panel,'Abrir revisão autoral').press('Enter');
   await wait('Revisão aberta. Informe novamente a chave ou os critérios para salvar outra revisão.');
   assert.equal(await field('Novos critérios, um por linha').inputValue(),'');
   assert.equal(await field('Quantidade de linhas ou quadros').inputValue(),'5');
   await b(panel,'Anexar revisão autoral').press('Enter');await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 4');
   await field('Pontos comuns às questões do rascunho').fill('2,375');
   await b(panel,'Aplicar pontos a todas as questões').press('Enter');await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 5');
   assert(JSON.parse((await row()).slots).every(s=>s.pointsMills===2375));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(output)await capture(p,join(output,engine+'-'+width+'-autoria-privada.png'));
   await p.goto(stage.pageUrl);await activate(p);
   await p.getByLabel('Código do rascunho',{exact:true}).fill(id);
   await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Versão 5 reaberta.');
   await p.locator('#qapp-slots').getByText(/Equação autoral .*revisada.*revisão 2/u).waitFor();
   assert.equal(await p.getByLabel('Pontos da questão 2',{exact:true}).inputValue(),'2,375');
   stage.authoringEnable(false);await panel.waitFor({state:'hidden'});
   assert.equal(await p.locator('#qapp-slots li').count(),0);stage.authoringEnable(true);
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await p.locator('#qapp-author-field-title').inputValue(),'');
   assert.equal(await p.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(s=>/RUBRICA PRIVADA|Equação autoral/u.test(s))),false);
   assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' opens exact private history and confirms a lost clone only once',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,draftRecovery:true,privateAuthoring:true,draftHistory:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors}=await opened(browser,stage,'teacher-b',width);await activate(p);
   const panel=p.getByRole('region',{name:'Histórico deste rascunho'});
   assert.equal(await panel.count(),0);
   const source='Avaliação original '+width;
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill(source);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const sourceId=await p.locator('#qapp-code').textContent();
   await show(p,'outra instituição','Equações de outra instituição');
   await b(p,'Adicionar ao rascunho').press('Enter');
   await draft(p,'Salvo · versão 2');
   await b(panel,'Ver versões salvas').press('Enter');await b(panel,'Versão 2').press('Enter');
   await panel.getByText('Não é possível duplicar: há referências cuja procedência não foi comprovada.',{exact:true}).waitFor();
   assert.equal(await b(panel,'Duplicar versão 2').count(),0);
   await b(panel,'Ver versões salvas').press('Enter');await b(panel,'Versão 1').press('Enter');
   await panel.getByText('O rascunho aberto não foi alterado.',{exact:true}).waitFor();
   assert.equal(await p.locator('#qapp-code').textContent(),sourceId);
   await panel.getByLabel('Título da cópia').fill('Nova avaliação '+width);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(output)await capture(p,join(output,engine+'-'+width+'-historico-privado.png'));
   let dropped=false;
   stage.hold(async({u,result})=>{
    if(u.pathname.endsWith('/history/clone')&&!dropped){dropped=true;assert.equal(result.status,200);throw Error('synthetic clone receipt lost');}
   });
   p.once('dialog',async d=>d.accept());await b(panel,'Duplicar versão 1').press('Enter');
   await b(panel,'Confirmar a mesma duplicação').waitFor();
   assert.equal(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false);
   stage.hold(null);await b(panel,'Confirmar a mesma duplicação').press('Enter');
   await draft(p,'Cópia confirmada na versão 1.');
   assert.notEqual(await p.locator('#qapp-code').textContent(),sourceId);
   assert.equal((await stage.db.prepare('SELECT COUNT(*) AS n FROM qcp_commits WHERE title=?').bind('Nova avaliação '+width).first()).n,1);
   assert.equal((await stage.db.prepare('SELECT title FROM qcp_commits WHERE id=?').bind(sourceId).first()).title,source);
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await panel.count(),0);assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' logical A/B/C uses the same committed draft and never applies a variant',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,versionPreview:true,privateAuthoring:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors,requests}=await opened(browser,stage,'teacher-b',width);await activate(p);
   const panel=p.getByRole('region',{name:'Versões A, B e C'});
   assert.equal(await panel.count(),0);
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Prévia da avaliação '+width);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const id=await p.locator('#qapp-code').textContent();
   const choice=cases[0];
   await show(p,'Múltipla escolha',choice.title);
   await b(p,'Adicionar ao rascunho').press('Enter');await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 2');
   const initial=await stage.db.prepare('SELECT slots FROM qcp_commits WHERE id=? AND version=2').bind(id).first();
   await b(panel,'Configurar prévia').press('Enter');
   await panel.getByLabel('Semente do embaralhamento',{exact:true}).fill('matemática '+width);
   const firstStrategy=panel.getByLabel('Estratégia da versão A',{exact:true});
   for(const l of ['A','B','C'])assert.equal(await panel.getByLabel('Estratégia da versão '+l,{exact:true}).inputValue(),'');
   await b(panel,'Gerar prévias lógicas').press('Enter');
   await panel.getByText('Informe a estratégia da versão A.',{exact:true}).waitFor();
   assert.equal(await firstStrategy.evaluate(n=>n===document.activeElement),true);
   assert.equal(requests.some(url=>new URL(url).pathname.endsWith('/versions/preview')),false);
   await firstStrategy.selectOption('original');
   await panel.getByLabel('Estratégia da versão B',{exact:true}).selectOption('alternatives');
   await panel.getByLabel('Estratégia da versão C',{exact:true}).selectOption('both');
   await panel.getByText('Travar posições e alternativas',{exact:true}).click();
   await panel.getByLabel('Manter alternativa a',{exact:true}).check();
   let arrived,resume;const held=new Promise(r=>{arrived=r;}),release=new Promise(r=>{resume=r;});
   stage.hold(async({u,result})=>{if(u.pathname.endsWith('/versions/preview')){assert.equal(result.status,200);arrived();await release;}});
   try{
    await b(panel,'Gerar prévias lógicas').press('Enter');await held;
    const search=p.getByLabel('Buscar por palavras',{exact:true});await search.focus();resume();
    await panel.getByRole('heading',{name:'Escolha qual versão visualizar'}).waitFor();
    assert.equal(await search.evaluate(n=>n===document.activeElement),true);
   }finally{resume();stage.hold(null);}
   assert.equal(await panel.getByRole('heading',{name:'Prévia da versão A'}).count(),0);
   await b(panel,'Ver versão A').press('Enter');await panel.getByRole('heading',{name:'Prévia da versão A'}).waitFor();
   await b(panel,'Ver versão B').press('Enter');await panel.getByRole('heading',{name:'Prévia da versão B'}).waitFor();
   assert.match(await panel.locator('[data-version-display] li').first().textContent(),/Questão sintética de Múltipla escolha/u);
   assert.match(await panel.locator('[data-version-display] .qapp-versions-options li').first().textContent(),/a\) Dois/u);
   await b(panel,'Ver versão C').press('Enter');
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(output)await capture(p,join(output,engine+'-'+width+'-versoes-logicas.png'));
   await panel.getByLabel('Semente do embaralhamento',{exact:true}).fill('nova entrada');
   assert.equal(await b(panel,'Ver versão C').count(),0);
   const row=await stage.db.prepare('SELECT version,slots FROM qcp_commits WHERE id=? ORDER BY version DESC LIMIT 1').bind(id).first();
   assert.deepEqual(row,{version:2,slots:initial.slots});
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await panel.count(),0);assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' explicitly saves and compares immutable logical recipes across draft revisions',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,versionPreview:true,versionRecipes:true,privateAuthoring:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
   const {c,p,errors}=await opened(browser,stage,'teacher-b',width);await activate(p);
   const panel=p.getByRole('region',{name:'Versões A, B e C'}),seed=panel.getByLabel('Semente do embaralhamento',{exact:true});
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill('Receitas de matemática '+width);
   await b(p,'Criar rascunho').press('Enter');await draft(p,'Salvo · versão 1');
   const id=await p.locator('#qapp-code').textContent();
   await show(p,'Múltipla escolha',cases[0].title);
   await b(p,'Adicionar ao rascunho').press('Enter');await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 2');
   async function prepare(name){
    await b(panel,'Configurar prévia').press('Enter');await seed.fill(name);
    for(const [i,l] of ['A','B','C'].entries())await panel.getByLabel('Estratégia da versão '+l,{exact:true}).selectOption(['original','alternatives','both'][i]);
    await panel.getByText('Travar posições e alternativas',{exact:true}).click();
    const lock=panel.getByLabel('Manter alternativa a',{exact:true});
    const geometry=await lock.evaluate(n=>({checkbox:n.getBoundingClientRect().width,label:n.closest('label').getBoundingClientRect().height}));
    assert(geometry.checkbox>0&&geometry.checkbox<28&&geometry.label>=44,JSON.stringify(geometry));
    await lock.check();await b(panel,'Gerar prévias lógicas').press('Enter');
    await b(panel,'Salvar configurações A/B/C').waitFor();
   }
   const count=async()=> (await stage.db.prepare('SELECT COUNT(*) AS n FROM qvp_recipes WHERE draft_id=?').bind(id).first()).n;
   await prepare('conjunto inicial '+width);assert.equal(await count(),0);
   p.once('dialog',async d=>d.dismiss());await b(panel,'Salvar configurações A/B/C').press('Enter');assert.equal(await count(),0);
   let loss=false;stage.hold(async({u,result})=>{if(u.pathname.endsWith('/versions/save-recipe')&&!loss){loss=true;assert.equal(result.status,200);throw Error('synthetic receipt lost');}});
   p.once('dialog',async d=>d.accept());await b(panel,'Salvar configurações A/B/C').press('Enter');
   await b(panel,'Confirmar a mesma gravação').waitFor();assert.equal(await count(),1);
   assert.equal(await p.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false);
   stage.hold(null);await b(panel,'Confirmar a mesma gravação').press('Enter');
   await panel.getByText('Salvo · configuração A/B/C.',{exact:true}).waitFor();assert.equal(await count(),1);
   const title=p.locator('#qapp-title');await title.fill('Receitas para próxima aula '+width);
   await b(p,'Salvar rascunho').press('Enter');await draft(p,'Salvo · versão 3');
   await prepare('conjunto posterior '+width);
   p.once('dialog',async d=>d.accept());await b(panel,'Salvar configurações A/B/C').press('Enter');
   await panel.getByText('Salvo · configuração A/B/C.',{exact:true}).waitFor();assert.equal(await count(),2);
   await panel.getByRole('button',{name:/Abrir configuração · versão 2 ·/u}).press('Enter');
   await panel.getByRole('heading',{name:'Configuração salva',exact:true}).waitFor();
   await panel.getByRole('button',{name:/Abrir configuração · versão 3 ·/u}).press('Enter');
   await panel.getByRole('heading',{name:'Comparar configurações salvas',exact:true}).waitFor();
   assert.equal(await panel.locator('.qapp-recipe-columns section').count(),2);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(output)await capture(p,join(output,engine+'-'+width+'-receitas-logicas.png'));
   if(width===360){
    let fail=true;
    stage.hold(async({u})=>{if(fail&&u.pathname.endsWith('/capability')){fail=false;throw Error('synthetic same-scope heartbeat interruption');}});
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await panel.waitFor({state:'hidden'});
    assert.equal(await p.locator('.qapp-recipe-columns section').count(),0);
    await stage.db.prepare("UPDATE qac_live SET state='withdrawn' WHERE institution_id=? AND class_id=? AND period_id=? AND id=?")
      .bind(...Object.values(scopeB),cases[0].id).run();
    stage.hold(null);await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await panel.waitFor();assert.equal(await p.locator('.qapp-recipe-columns section').count(),0);
    await b(panel,'Ver configurações salvas').press('Enter');
    await panel.getByRole('button',{name:/Abrir configuração · versão 2 ·/u}).press('Enter');
    await panel.getByText('Configuração indisponível. As referências não serão substituídas.',{exact:true}).waitFor();
    assert.equal(await panel.locator('.qapp-recipe-columns li').count(),0);
   }
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await panel.count(),0);assert.deepEqual(errors,[]);await c.close();
  }
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' measures the saved B recipe in actual A4 on screen with no printable release',{skip:process.env.SALTA_QUEST_P1_ONLY==='1'?'Outside QUEST-P1-01: A4 technical feature not imported':false},async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  const stage=await startApp({enabled:true,optIn:true,composerV2:true,versionPreview:true,versionRecipes:true,technicalA4:true,
   populatedA4:true,privateAuthoring:true});t.after(()=>stage.close());
  const fixture=await stage.seedA4Recipe();
  for(const width of [1360,360]){
   const {c,p,errors,requests}=await opened(browser,stage,'teacher-b',width);await activate(p);
   await p.getByLabel('Código do rascunho',{exact:true}).fill(fixture.draftId);
   await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Versão 2 reaberta.');
   const panel=p.getByRole('region',{name:'Versões A, B e C'});
   await b(panel,'Ver configurações salvas').press('Enter');
   await panel.getByRole('button',{name:/Abrir configuração · versão 2 ·/u}).press('Enter');
   const open=b(panel,'Prévia A4 técnica da versão B');
   await p.evaluate(()=>{
    window.qaA4Provisional=[];
    const observed=new MutationObserver(records=>{for(const rec of records)for(const node of rec.addedNodes)
     if(node instanceof HTMLElement&&node.matches('.qapp-a4-paper'))window.qaA4Provisional.push({
      hidden:getComputedStyle(node).visibility==='hidden', inert:node.inert, aria:node.getAttribute('aria-hidden')
     });});
    observed.observe(document.querySelector('.qapp-a4-output'),{childList:true});
   });
   await open.press('Enter');
   const preview=p.getByRole('region',{name:'Prévia A4 técnica · versão B'});
   const output=preview.getByRole('region',{name:'Folhas técnicas A4 na tela'});
   const terminal=preview;
   await p.waitForFunction(()=>['ready','rejected'].includes(document.querySelector('.qapp-a4')?.dataset.state),null,{timeout:12000});
   assert.equal(await terminal.getAttribute('data-state'),'ready',await terminal.getByRole('status').textContent());
   await output.locator('.qapp-a4-paper').first().waitFor();
   await preview.getByText('2 folhas medidas. Não é prova de impressão.',{exact:true}).waitFor();
   assert.deepEqual(await p.evaluate(()=>window.qaA4Provisional),[{hidden:true,inert:true,aria:'true'},{hidden:true,inert:true,aria:'true'}]);
   const measured=await output.evaluate(n=>{
    const all=[...n.querySelectorAll('.qapp-a4-paper')],one=all[0],blocks=[...n.querySelectorAll('.qapp-a4-block')];
    const size=one.getBoundingClientRect(),sample=blocks[0],style=getComputedStyle(sample),marker=sample.querySelector('li strong');
    return {pages:all.length,cols:all.map(p=>p.querySelectorAll('.qapp-a4-column').length),footers:all.map(p=>p.querySelector('footer').textContent),
     waterfront:all.map(p=>p.querySelector('.qapp-a4-watermark').textContent),w:size.width,h:size.height,
     first:one.querySelector('.card-header')?.parentElement.textContent,secondHeader:!!all[1].querySelector('.card-header'),
     rounded:parseFloat(style.borderTopLeftRadius),font:style.fontFamily,fontsize:style.fontSize,weight:getComputedStyle(marker).fontWeight,
     headerText:[...one.querySelectorAll('svg.qapp-a4-header text')].map(n=>({
       text:n.textContent,stroke:getComputedStyle(n).stroke,fill:getComputedStyle(n).fill,size:n.getBoundingClientRect().height
      })),
     headerShapes:[...one.querySelectorAll('svg.qapp-a4-header :is(rect,line)[stroke]')].map(n=>[n.getAttribute('stroke'),getComputedStyle(n).stroke]),
     option:marker.textContent,options:marker.parentElement.textContent,order:blocks.map(p=>p.dataset.slot),
     lines:blocks.filter(p=>p.querySelector('.qapp-a4-response')).map(p=>p.querySelectorAll('.qapp-a4-rule').length)};
   });
   assert.equal(measured.pages,2);assert.deepEqual(measured.cols,[2,2]);assert.deepEqual(measured.footers,['1','2']);
   assert(measured.waterfront.every(x=>x==='Prova técnica — fonte de ensaio; não imprimir'));
   assert(Math.abs(measured.w-210*96/25.4)<1&&Math.abs(measured.h-297*96/25.4)<1);
   assert.match(measured.first,/NOME:/u);assert.equal(measured.secondHeader,false);assert(measured.rounded>=5);
   assert(measured.headerText.some(x=>x.text==='Avaliação técnica SALTA'));
   assert(measured.headerText.some(x=>x.text==='NOME:'));
   assert(measured.headerText.every(x=>x.stroke==='none'&&x.fill!=='none'&&x.size>=6),JSON.stringify(measured.headerText));
   assert(measured.headerShapes.some(([attr,computed])=>attr!=='none'&&computed!=='none'),JSON.stringify(measured.headerShapes));
   async function anchorSheet(){
    await preview.getByRole('heading',{name:'Prévia A4 técnica · versão B',exact:true})
      .evaluate(n=>{n.scrollIntoView({block:'start',behavior:'instant'});window.scrollBy({top:-85,behavior:'instant'});});
    await p.waitForFunction(()=>{
      const node=document.querySelector('.qapp-a4-paper'),head=document.querySelector('#qapp-a4-heading');
      const r=node?.getBoundingClientRect(),h=head?.getBoundingClientRect();
      return !!r&&!!h&&h.top>=35&&h.top<250&&r.top>h.top&&r.top<Math.min(460,innerHeight/2);
    },null,{timeout:6000});
   }
   if(width===1360){
    await anchorSheet();
    const actual=output.locator('svg.qapp-a4-header text').filter({hasText:/^Avaliação técnica SALTA$/u});
    const viewportFrame=()=>actual.evaluate(n=>({bounds:n.getBoundingClientRect().toJSON(),
     scrollX,scrollY,width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
    const frame=await viewportFrame(),{bounds}=frame;
    assert(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=900,JSON.stringify(bounds));
    const captured=await p.screenshot();
    assert.deepEqual(await viewportFrame(),frame,'Native viewport and SVG text coordinates remain stable across screenshot');
    const ink=await p.evaluate(async ({url,box})=>{
     const picture=new Image();picture.src=url;await picture.decode();
     const scaleX=picture.width/innerWidth,scaleY=picture.height/innerHeight;
     const x=Math.floor(box.x*scaleX),y=Math.floor(box.y*scaleY);
     const w=Math.ceil((box.x+box.width)*scaleX)-x,h=Math.ceil((box.y+box.height)*scaleY)-y;
     const c=document.createElement('canvas');c.width=w;c.height=h;
     const ctx=c.getContext('2d');ctx.drawImage(picture,x,y,w,h,0,0,w,h);
     const pixels=ctx.getImageData(0,0,c.width,c.height).data;let dark=0,total=0;const columns=new Set();
     for(let i=0;i<pixels.length;i+=4){total++;if(pixels[i]<115&&pixels[i+1]<115&&pixels[i+2]<115){dark++;columns.add((i/4)%c.width);}}
     return {part:dark/total,columns:columns.size,width:c.width,height:c.height};
    },{url:'data:image/png;base64,'+captured.toString('base64'),box:bounds});
    const readable=ink.width>100&&ink.height>=8&&ink.part>.03&&ink.part<.66&&ink.columns<ink.width;
    if(!readable&&process.env.SALTA_A4_FAILURE_CAPTURES){
     const folder=process.env.SALTA_A4_FAILURE_CAPTURES,stem=engine+'-'+width+'-a4-header-failure';
     const evidence=await actual.evaluate(async (title,url)=>{
      const paper=title.closest('.qapp-a4-paper'),header=title.closest('svg'),name=[...header.querySelectorAll('text')].find(n=>n.textContent==='NOME:');
      const info=n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);
       return {x:r.x,y:r.y,width:r.width,height:r.height,fill:s.fill,stroke:s.stroke,opacity:s.opacity,visibility:s.visibility};};
      const titleBox=info(title),paperBox=info(paper),pic=new Image();pic.src=url;await pic.decode();
      const canvas=document.createElement('canvas');canvas.width=pic.width;canvas.height=pic.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(pic,0,0);
      const sx=pic.width/innerWidth,sy=pic.height/innerHeight,area=(x,y,w,h)=>{
       const left=Math.max(0,Math.floor(x*sx)),top=Math.max(0,Math.floor(y*sy));
       const wpx=Math.min(canvas.width-left,Math.ceil(w*sx)),hpx=Math.min(canvas.height-top,Math.ceil(h*sy));
       const raw=ctx.getImageData(left,top,wpx,hpx).data;let count=0;
       for(let i=0;i<raw.length;i+=4)if(raw[i]<115&&raw[i+1]<115&&raw[i+2]<115)count++;
       return {left,top,wpx,hpx,count};
      };
      return {viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scrollX,scrollY},frame:{width:pic.width,height:pic.height},
       title:titleBox,name:name&&info(name),header:info(header),paper:paperBox,
       adjacent:area(titleBox.x-8,titleBox.y-28,titleBox.width+16,titleBox.height+56)};
     },'data:image/png;base64,'+captured.toString('base64'));
     await mkdir(folder,{recursive:true});
     await writeFile(join(folder,stem+'.png'),captured);
     await writeFile(join(folder,stem+'.json'),JSON.stringify({ink,bounds,...evidence},null,2));
    }
    assert(readable,JSON.stringify(ink));
   }
   assert.equal(measured.fontsize,'12px');assert.match(measured.font,/Liberation Serif/u);assert.equal(measured.weight,'700');
   assert.equal(measured.option,'a)');assert.equal(measured.options,'a) Dois');assert.deepEqual(measured.lines,[30,30,30]);
   assert.deepEqual(measured.order,fixture.ordered.map(x=>x.slotId));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.equal(await output.getByRole('button',{name:/imprimir|baixar|emitir/iu}).count(),0);
   assert.equal(requests.some(url=>/a4\/(?:download|print|emit)/u.test(new URL(url).pathname)),false);
   if(width===360)await preview.getByText('Role a folha para o lado para ver a segunda coluna.',{exact:true}).waitFor();
   await p.emulateMedia({media:'print'});await output.waitFor({state:'hidden'});
   await p.emulateMedia({media:'screen'});await output.waitFor();
   const pan=await output.evaluate(n=>[n.clientWidth,n.scrollWidth,n.getAttribute('tabindex')]);
   assert.equal(pan[2],'0');
   if(width===1360)assert(pan[0]>=measured.w-1&&pan[1]<=pan[0]+1,JSON.stringify(pan));
   else assert(pan[1]>pan[0]+60,JSON.stringify(pan));
   if(process.env.SALTA_QUESTOES_STAGE_CAPTURES){
    const folder=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
    await capture(p,join(folder,engine+'-'+width+'-a4-tecnica.png'));
    await anchorSheet();
    if(width===360){
      assert(await preview.getByText('Role a folha para o lado para ver a segunda coluna.',{exact:true}).evaluate(n=>{
       const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<innerHeight;
      }));
    }
    await p.screenshot({path:join(folder,engine+'-'+width+'-a4-tecnica-viewport.png')});
   }
   if(width===360){
    const forced=await p.addStyleTag({content:'.qapp-a4-paper .qapp-a4-block{padding-bottom:22mm!important}'});
    await open.press('Enter');
    await preview.getByText('A segunda medição encontrou corte ou sobreposição. A prévia não foi exibida.',{exact:true}).waitFor();
    assert.equal(await output.locator('.qapp-a4-paper').count(),0);
    assert((await p.evaluate(()=>window.qaA4Provisional)).every(x=>x.hidden&&x.inert&&x.aria==='true'));
    await forced.evaluate(n=>n.remove());
   }
   await p.locator('#sair').click();await p.locator('#loginScreen').waitFor();
   assert.equal(await output.count(),0);assert.deepEqual(errors,[]);await c.close();
  }
 });
}

// QUEST-P1-01: browser-side filters must use the real authenticated v2 catalog.
for(const engine of enginesForQuestP1()){
 test(engine+' combined filters, viewport and accessibility in integrated catalog',async t=>{
   const browser=await browsers[engine].launch();t.after(()=>browser.close());
   const stage=await startApp({enabled:true,optIn:true});t.after(()=>stage.close());
   const {c,p,errors}=await opened(browser,stage,'teacher-b',390);t.after(()=>c.close());
   await activate(p);
   await p.locator('#qapp-filters summary').click();
   await p.locator('#qapp-query').fill('Equações');
   await p.locator('#qapp-filter-id').fill('q-009');
   await p.locator('#qapp-filter-stage').selectOption('ef');
   await p.locator('#qapp-filter-topic').fill('equacoes');
   await p.locator('#qapp-filter-difficulty').selectOption('facil');
   await p.locator('#qapp-filter-bncc').fill('ef08ma07');
   await b(p,'Pesquisar').click();
   await b(p,'Equações de outra instituição').waitFor();
   assert.equal(await p.locator('#qapp-results li').count(),1);
   await p.locator('#qapp-filter-difficulty').selectOption('media');
   assert.equal(await p.locator('#qapp-results li').count(),0);
   await b(p,'Pesquisar').click();
   await p.waitForFunction(()=>!document.querySelector('#qapp-search-status').textContent.includes('Pesquisando'));
   assert.equal(await p.locator('#qapp-results li').count(),0);
   for(const width of [320,390,768,1440,1920]){
     await p.setViewportSize({width,height:900});
     const layout=await p.locator('#qapp-root').evaluate(n=>({width:n.clientWidth,scroll:n.scrollWidth,viewport:innerWidth,document:document.documentElement.scrollWidth}));
     assert(layout.scroll<=layout.width+1,JSON.stringify(layout));
     assert(layout.document<=layout.viewport+1,JSON.stringify(layout));
     if(output){await mkdir(output,{recursive:true});await p.screenshot({path:join(output,engine+'-catalog-filters-'+width+'.png'),animations:'disabled'});}
   }
   await p.addScriptTag({path:requireAxeForQuestP1()});
   const violations=await p.evaluate(async()=>{const r=await window.axe.run(document.querySelector('#qapp-root'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.map(x=>({id:x.id,impact:x.impact,nodes:x.nodes.map(n=>n.target)}));});
   assert.deepEqual(violations,[]);
   await p.getByLabel('Instituição, turma e período',{exact:true}).selectOption({label:another});
   assert.equal(await p.locator('#qapp-filter-id').inputValue(),'');
   assert.equal(await p.locator('#qapp-query').inputValue(),'');
   assert.equal(await p.locator('#qapp-results li').count(),0);
   assert.deepEqual(errors,[]);
 });
}
function enginesForQuestP1(){return (process.env.SALTA_BROWSERS??'chromium,webkit,firefox').split(',');}
function requireAxeForQuestP1(){return createRequire(import.meta.url).resolve('axe-core/axe.min.js');}

for(const engine of enginesForQuestP1()){
 test(engine+' default Professor visual regression against exact main',async t=>{
  const browser=await browsers[engine].launch();t.after(()=>browser.close());
  for(const width of [390,1440]){
   const shots=[];
   for(const baseline of [true,false]){
    const stage=await startApp({baseline,optIn:false});t.after(()=>stage.close());
    const {c,p}=await opened(browser,stage,'teacher-b',width);
    await p.locator('#appShell').waitFor();
    const grid=p.locator('#appShell .modules-grid');await grid.waitFor();
    await p.evaluate(()=>document.fonts.ready);
    shots.push(await grid.screenshot({animations:'disabled',caret:'hide'}));
    if(output){await mkdir(output,{recursive:true});await writeFile(join(output,engine+'-legacy-'+width+'-'+(baseline?'base':'candidate')+'.png'),shots.at(-1));}
    await c.close();
   }
   assert(shots[0].equals(shots[1]),'existing Professor tool grid pixels changed at '+width);
  }
 });
}
