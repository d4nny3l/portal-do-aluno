import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startApp} from './shell-loopback.mjs';
const engines=createRequire(import.meta.url)('playwright');

for(const engine of (process.env.SALTA_BROWSERS??'chromium,firefox,webkit').split(',')){
 test(engine+' Professor login, question search, reload and logout on isolated HTTPS',async t=>{
  const stage=await startApp({nativeLogin:true,optIn:true,enabled:true});
  t.after(()=>stage.close());
  const browser=await engines[engine].launch();
  t.after(()=>browser.close());
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844},serviceWorkers:'block'});
  const page=await ctx.newPage(),paths=[],errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===stage.origin){paths.push(u.pathname);return route.continue();}
   if(u.href==='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
    return route.fulfill({contentType:'application/javascript',body:
     'let widget;window.turnstile={render:(_,w)=>{widget=w;return 1},reset:()=>{},execute:()=>widget.callback('+JSON.stringify(stage.account.challenge)+')}'});
   return route.abort();
  });
  const entry=page.locator('.qapp-entry');
  await Promise.all([page.waitForResponse(stage.origin+'/auth/session'),page.goto(stage.pageUrl)]);
  await page.locator('#loginForm').waitFor();
  assert.equal(await entry.count(),0);
  assert.equal(stage.calls().length,0);
  assert(await page.locator('[data-salta-questoes-app]').isHidden());
  assert.equal(await page.locator('#qapp-scope option').count(),0);
  assert.equal(await page.locator('#qapp-code').textContent(),'');
  await page.fill('#usuario',stage.account.user);
  await page.fill('#senha',stage.account.password);
  await page.click('#loginForm button');
  await entry.click();
  await page.locator('#qapp-scope').selectOption({label:'inst-sul · turma-comum · periodo-um'});
  await page.getByRole('button',{name:'Pesquisar',exact:true}).click();
  await page.getByRole('button',{name:'Equações de outra instituição',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.cookie.includes('__Host-salta_session')),false);
  await page.reload();
  await page.getByRole('heading',{name:'Questões',exact:true}).waitFor();
  assert.equal(await entry.count(),1);
  assert.equal(paths.filter(x=>x==='/auth/login').length,1);
  assert(!paths.some(x=>x.startsWith('/__fixture/')));
  assert(stage.calls().every(x=>x.method==='GET'));
  await Promise.all([page.waitForEvent('load'),page.locator('#sair').click()]);
  await page.locator('#loginForm').waitFor();
  assert.equal(await entry.count(),0);
  assert.equal(paths.filter(x=>x==='/auth/logout').length,1);
  assert.equal(await page.evaluate(async()=> (await fetch('/salta-questoes/api/capability')).status),401);
  assert.deepEqual(errors,[]);
 });
}

for(const engine of (process.env.SALTA_BROWSERS??'chromium,firefox,webkit').split(',')){
 test(engine+' DEC80-B | three Professor logins, private drafts and loss of access on loopback',{timeout:120000},async t=>{
  const stage=await startApp({nativeLogin:true,optIn:true,enabled:true,composerV2:true,draftRecovery:true});
  t.after(()=>stage.close());
  const browser=await engines[engine].launch();
  t.after(()=>browser.close());
  const errors=[];
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  async function signIn(index,width){
   const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:900},serviceWorkers:'block'});
   const p=await ctx.newPage(),account=stage.accounts[index];
   p.on('pageerror',e=>errors.push(e.name));
   await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===stage.origin&&!u.pathname.startsWith('/__fixture/'))return route.continue();
    if(u.href==='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
     return route.fulfill({contentType:'application/javascript',body:
      'let widget;window.turnstile={render:(_,w)=>{widget=w;return 1},reset:()=>{},execute:()=>widget.callback('+JSON.stringify(account.challenge)+')}'});
    return route.abort();
   });
   await Promise.all([p.waitForResponse(stage.origin+'/auth/session'),p.goto(stage.pageUrl)]);
   await p.fill('#usuario',account.user);
   await p.fill('#senha',account.password);
   const [cap]=await Promise.all([p.waitForResponse(stage.origin+'/salta-questoes/api/capability'),p.click('#loginForm button')]);
   assert.equal(cap.status(),index===2?403:200);
   await p.locator('#appShell').waitFor();
   return p;
  }
  const teachers=[];
  for(const [i,width] of [390,1440].entries()){
   const p=await signIn(i,width),title='Avaliação sintética '+width;
   await p.locator('.qapp-entry').click();
   await p.locator('#qapp-scope').selectOption({label:'inst-norte · turma-dois · periodo-dois'});
   await p.getByLabel('Título do novo rascunho',{exact:true}).fill(title);
   await button(p,'Criar rascunho').press('Enter');
   await p.locator('#qapp-draft-status').getByText('Salvo · versão 1').waitFor();
   teachers.push({p,title,width});
  }
  for(const [i,{p,title,width}] of teachers.entries()){
   const library=p.getByRole('region',{name:'Minhas avaliações'});
   await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname==='/salta-questoes/api/drafts'),button(p,'Atualizar lista').press('Enter')]);
   await button(library,title).waitFor();
   assert.equal(await button(library,teachers[1-i].title).count(),0);
   const dir=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
   if(dir)await p.screenshot({path:dir+'/'+engine+'-private-'+width+'.png',fullPage:true,animations:'disabled'});
  }
  const denied=await signIn(2,390);
  await denied.goto(stage.pageUrl+'#questoes');
  assert.equal(await denied.evaluate(async()=> (await fetch('/salta-questoes/api/capability')).status),403);
  assert.equal(await denied.locator('.qapp-entry').count(),0);
  assert(await denied.locator('[data-salta-questoes-app]').isHidden());
  const [{p},other]=teachers;
  // Simulate the visibility event while an old successful capability is in flight.
  const visible=hidden=>p.evaluate(value=>{
   Object.defineProperty(document,'hidden',{configurable:true,value});
   document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  const app=p.locator('[data-salta-questoes-app]');
  const pending=Promise.withResolvers(),release=Promise.withResolvers();
  stage.hold(async ({u,result})=>{
   if(u.pathname.endsWith('/capability')&&result.ok){pending.resolve();await release.promise;}
  });
  try{
   await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await pending.promise;
   await visible(true);
   assert(await app.isHidden());
   await p.route('**/salta-questoes/api/capability',route=>route.abort());
   await visible(false);
   assert(await app.isHidden());
  }finally{stage.hold(null);release.resolve();}
  await p.getByText('Acesso não confirmado. Tentando reconectar sem exibir dados privados.',{exact:true}).waitFor();
  assert(await app.isHidden());
  await stage.db.prepare("UPDATE qac_grants SET enabled=0,epoch=epoch+1 WHERE principal_id='fixture-teacher-a'").run();
  await p.unroute('**/salta-questoes/api/capability');
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await p.locator('.qapp-entry').waitFor({state:'detached'});
  assert(await p.locator('[data-salta-questoes-app]').isHidden());
  assert.equal(await p.locator('#qapp-code').textContent(),'');
  assert.equal(await p.locator('#qapp-scope option').count(),0);
  assert(await other.p.getByRole('region',{name:'Minhas avaliações'}).getByText(other.title,{exact:true}).first().isVisible());
  assert.deepEqual(errors,[]);
 });
}

import {readFileSync} from 'node:fs';
// Presentation only. Use the published URL layout with all network intercepted.
for(const engine of (process.env.SALTA_BROWSERS??'chromium,firefox,webkit').split(',')){
 test(engine+' DEC83 | restricted Professor panel, original brand and native module paths',{timeout:90000},async t=>{
  const browser=await engines[engine].launch();
  t.after(()=>browser.close());
  const origin='https://d4nny3l.github.io',base=origin+'/portal-do-aluno/';
  const stats='https://salta-stats.dannyel-moises.workers.dev';
  for(const width of [390,1440])for(const allowed of [true,false]){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const p=await ctx.newPage(),errors=[];
   p.setDefaultTimeout(8000);
   p.on('pageerror',e=>errors.push(e.message));
   let calls=0;
   await ctx.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'};
    if(u.href===stats+'/auth/session'&&req.headers().accept==='application/vnd.salta.professor+json, application/json')
     return route.fulfill({headers,json:{ok:true,authenticated:true,questPilot:true,questAllowed:allowed}});
    if(u.href===stats+'/salta-questoes/api/capability'){
     calls++;
     if(!allowed)return route.fulfill({headers,status:403,json:{error:'scope_denied'}});
     return route.fulfill({headers,json:{enabled:true,contract:'salta-questions-app-v1',scopes:[{institutionId:'inst-norte',classId:'turma-dois',periodId:'periodo-dois'}],continuity:'a'.repeat(64),draftRecovery:true}});
    }
    const type={html:'text/html; charset=utf-8',css:'text/css',mjs:'application/javascript',woff2:'font/woff2',svg:'image/svg+xml',png:'image/png'}[u.pathname.split('.').pop()];
    if(type&&u.href.startsWith(base)&&/^[a-zA-Z0-9._/-]+$/.test(u.pathname)){
     try{return route.fulfill({contentType:type,body:readFileSync(new URL('../../../../'+u.pathname.slice('/portal-do-aluno/'.length),import.meta.url))});}catch{}
    }
    return route.abort();
   });
   await p.goto(base+'plataforma/professor.html');
   await p.locator('#appShell').waitFor();
   await p.locator('.teacher-shell-topbar').waitFor();
   assert(await p.locator('.teacher-shell-sidebar').isHidden());
   assert(await p.locator('#sair').isVisible());
   assert.equal(await p.locator('.modules-grid .module-card:not(.qapp-entry)').count(),0);
   assert.equal(await p.locator('#inicio').evaluate(el=>getComputedStyle(el).marginLeft),'0px');
   if(allowed)await p.locator('.qapp-entry').waitFor();
   else{
    assert.equal(await p.locator('.qapp-entry').count(),0);
    assert.match(await p.locator('#modulesTitle').textContent(),/Sem acesso/);
   }
   if(!allowed){
    await p.getByText('Sem acesso ao Banco de Questões · permissão negada pelo serviço',{exact:true}).waitFor();
    assert.equal(calls,1);
    assert(await p.locator('[data-salta-questoes-app]').isHidden());
   }else assert(calls>0);
   const dir=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
   if(dir)await p.screenshot({path:dir+'/'+engine+'-pilot-'+width+'-'+allowed+'.png',fullPage:true,animations:'disabled'});
   if(allowed){
    await p.locator('.qapp-entry').click();
    await p.getByRole('heading',{name:'Questões',exact:true}).waitFor();
    if(dir)await p.screenshot({path:dir+'/'+engine+'-bank-'+width+'.png',fullPage:true,animations:'disabled'});
   }
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 });
}

// Two ordinary Professor tabs sharing one browser context. A successful but
// stale capability must never restore a draft after another tab changes login.
for(const engine of (process.env.SALTA_BROWSERS??'chromium,firefox,webkit').split(',')){
 test(engine+' DEC83 | cross-tab invalidation precedes network completion',{timeout:90000},async t=>{
  const stage=await startApp({nativeLogin:true,optIn:true,enabled:true,draftRecovery:true});
  t.after(()=>stage.close());
  const browser=await engines[engine].launch();
  t.after(()=>browser.close());
  for(const change of ['login','logout','reload']){
   const ctx=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'});
   const first=await ctx.newPage(),second=await ctx.newPage();
   ctx.setDefaultTimeout(10000);
   await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===stage.origin)return route.continue();
    if(u.href==='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
     return route.fulfill({contentType:'application/javascript',body:
      'let widget;window.turnstile={render:(_,w)=>{widget=w;return 1},reset:()=>{},execute:()=>widget.callback('+JSON.stringify(stage.account.challenge)+')}'});
    return route.abort();
   });
   const prepare=async(p,i)=>{
    await p.goto(stage.pageUrl);
    await p.fill('#usuario',stage.accounts[i].user);
    await p.fill('#senha',stage.accounts[i].password);
   };
   if(change!=='logout')await prepare(second,2);
   await prepare(first,0);
   await first.click('#loginForm button');
   await first.click('.qapp-entry');
   await first.selectOption('#qapp-scope',{label:'inst-norte · turma-dois · periodo-dois'});
   await first.getByLabel('Título do novo rascunho',{exact:true}).fill('DEC83 '+change);
   await first.getByRole('button',{name:'Criar rascunho'}).click();
   await first.getByText('Salvo · versão 1',{exact:true}).waitFor();
   if(change==='logout'){
    await second.goto(stage.pageUrl);
    await second.locator('#sair').waitFor();
   }
   const held=Promise.withResolvers(),release=Promise.withResolvers();
   stage.hold(async({u,result})=>{
    if(u.pathname.endsWith('/capability')&&result.ok){held.resolve();await release.promise;}
   });
   const post=Promise.withResolvers(),finish=Promise.withResolvers();
   try{
    await first.bringToFront();
    await first.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await held.promise;
    if(change==='reload'){
     await second.route('**/auth/login',async route=>{
      post.resolve();await finish.promise;await route.continue();
     });
    }else await second.route('**/auth/'+change,route=>route.abort());
    await second.click(change==='logout'?'#sair':'#loginForm button');
    await first.getByText(/Sessão alterada em outra aba/).waitFor();
    assert(await first.locator('#appShell').isHidden());
    assert.equal(await first.locator('#qapp-code').textContent(),'');
    if(change==='reload'){
     await post.promise;
     await first.reload({waitUntil:'domcontentloaded'});
     await first.getByText(/Sessão alterada em outra aba/).waitFor();
     assert(await first.locator('#appShell').isHidden());
     const denied=second.waitForResponse(stage.origin+'/salta-questoes/api/capability');
     finish.resolve();
     assert.equal((await denied).status(),403);
    }
   }finally{stage.hold(null);release.resolve();finish.resolve();}
   await first.bringToFront();
   await first.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await first.getByText(/Sessão alterada em outra aba/).waitFor();
   assert(await first.locator('[data-salta-questoes-app]').isHidden());
   assert.equal(await first.locator('.qapp-entry').count(),0);
   await ctx.close();
  }
 });
}
