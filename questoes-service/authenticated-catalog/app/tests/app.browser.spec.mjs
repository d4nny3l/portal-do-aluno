import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startApp,legacyOrigin} from './shell-loopback.mjs';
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
 await p.evaluate(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));
 await p.waitForFunction(()=>scrollY===0);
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
