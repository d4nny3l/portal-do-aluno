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
