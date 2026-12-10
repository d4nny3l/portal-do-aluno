import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startSyntheticCatalogStage} from './loopback.mjs';

const require=createRequire(import.meta.url), browsers=require('playwright');
const ready=/Acesso confirmado/, north='inst-norte · turma-comum · periodo-um', second='inst-norte · turma-dois · periodo-dois';
const output=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
const regexStatus=(page,data)=>page.locator('#stage-status').getByText(data).waitFor();
function signals(page){
 const calls=[],errors=[];page.on('request',r=>calls.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 return {calls,errors};
}
async function open(browser,stage,user,width=1360){
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:890}});
 if(user)await context.addCookies([{name:'__Host-salta_session',value:await stage.newSession(user),url:stage.origin+'/',
   httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(), evidence=signals(page);
 await page.goto(stage.origin+'/stage/');
 return {context,page,evidence};
}
async function catalog(page){
 await regexStatus(page,ready);
 await page.getByRole('link',{name:'Questões',exact:true}).click();
 assert.match(page.url(),/\/stage\/questoes$/u);
 await page.getByRole('heading',{name:'Questões',exact:true}).waitFor();
 return page.getByLabel('Instituição, turma e período');
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});
async function request(page,path){
 return page.evaluate(async name=>{
  const r=await fetch('/stage/api/'+name,{cache:'no-store'});
  return {status:r.status,body:await r.json(),cache:r.headers.get('Cache-Control'),external:r.headers.has('Access-Control-Allow-Origin')};
 },path);
}
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' authenticated SALTA staging journey, desktop and 360px, native current detail and logout',async t=>{
  const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
  const stage=await startSyntheticCatalogStage({enabled:true});t.after(()=>stage.close());
  for(const width of [1360,360]){
    const {context,page,evidence}=await open(browser,stage,'teacher-a',width);
    const scopes=await catalog(page);
    assert.deepEqual(await scopes.locator('option').allTextContents(),['Selecione o escopo',north,second]);
    await scopes.selectOption({label:north});
    const caption=page.getByText('Escopo em uso: '+north,{exact:true});
    await caption.waitFor();
    assert(await caption.evaluate(n=>{
      const range=document.createRange();range.selectNodeContents(n);
      const box=n.getBoundingClientRect(), lines=[...range.getClientRects()];
      return lines.length>0&&lines.every(r=>r.left>=Math.max(0,box.left)-1&&r.right<=Math.min(innerWidth,box.right)+1);
    }));
    await page.getByLabel('Buscar por palavras').fill('equações');
    await page.getByLabel('Etapa',{exact:true}).selectOption('ef');
    await page.getByLabel('Tópico',{exact:true}).fill('equacoes');
    await page.getByLabel('Dificuldade',{exact:true}).selectOption('facil');
    await page.getByLabel('Código BNCC',{exact:true}).fill('EF08MA07');
    const cta=button(page,'Pesquisar');
    const approved=await cta.evaluate(n=>getComputedStyle(n).backgroundColor);
    assert.equal(approved,'rgb(22, 106, 166)');
    await cta.click();
    await button(page,'Equações equivalentes').focus();await page.keyboard.press('Enter');
    await page.getByRole('heading',{name:'Equações equivalentes'}).waitFor();
    assert(await page.locator('#item-heading').evaluate(n=>document.activeElement===n));
    if(width===360)assert(await page.locator('#item-heading').evaluate(n=>{
      const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1;
    }));
    assert.equal(await page.locator('#item-detail').getByText('x^2 + 4',{exact:true}).count(),1);
    assert.match(await page.locator('#item-detail').textContent(),/q-001 · revisão 2/u);
    assert.doesNotMatch(await page.locator('#item-detail').textContent(),/gabarito|rubrica|resolução|data:image/u);
    assert.equal(await page.getByText('Equações em preparação').count(),0);
    assert.equal(await page.getByText('Equações retiradas').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(output)await page.screenshot({path:join(output,engine+'-'+width+'-catalogo.png'),fullPage:true});
    await button(page,'Próxima página').focus();await page.keyboard.press('Enter');
    await button(page,'Equações com incógnita').waitFor();
    assert(await page.locator('#list-heading').evaluate(n=>document.activeElement===n));
    assert.equal(await page.locator('#item-detail').innerText(),'');
    await button(page,'Primeira página').click();
    await button(page,'Equações equivalentes').waitFor();
    await button(page,'Sair').click();
    await regexStatus(page,'Sessão encerrada.');
    assert.equal(await request(page,'session').then(x=>x.status),401);
    assert.equal((await context.cookies()).some(c=>c.name==='__Host-salta_session'),false);
    assert.equal(await page.getByRole('link',{name:'Questões',exact:true}).count(),0);
    assert.equal(await page.locator('#results li').count(),0);
    assert.equal(await page.locator('#selected-scope').textContent(),'');
    assert(evidence.calls.every(url=>url.startsWith(stage.origin+'/')),evidence.calls.join(','));
    assert.deepEqual(evidence.errors,[]);
    await context.close();
  }
  assert(stage.counts().catalog>0&&stage.counts().logout===2);
 });
 test(engine+' default disabled, no entitlement and kill already-open page; stale real scope/detail cannot redisplay',async t=>{
   const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticCatalogStage();t.after(()=>stage.close());
   const {page,evidence}=await open(browser,stage,'teacher-a');
   await regexStatus(page,'O catálogo de Questões está indisponível.');
   assert.equal(await page.getByRole('link',{name:'Questões',exact:true}).count(),0);
   assert.equal(stage.counts().catalog,0);
   stage.setEnabled(true);await page.reload();const scopes=await catalog(page);
   let seen, release;
   const entered=new Promise(r=>{seen=r;}),delay=new Promise(r=>{release=r;});
   try{
     stage.holdCatalog(async (url,status)=>{
       if(url.pathname.endsWith('/catalog/search')&&url.searchParams.get('classId')==='turma-comum'){
         assert.equal(status,200);seen();await delay;
       }
     });
     await scopes.selectOption({label:north});
     await button(page,'Pesquisar').click();
     await entered;
     await scopes.selectOption({label:second});
     await page.getByText('Escopo em uso: '+second,{exact:true}).waitFor();
     assert.equal(await page.getByText('Escopo em uso: '+north,{exact:true}).count(),0);
     await button(page,'Pesquisar').click();
     await button(page,'Equações de outro período').waitFor();
   }finally{stage.holdCatalog(null);release();}
   assert.equal(await page.getByText('Equações equivalentes',{exact:true}).count(),0);
   await scopes.selectOption({label:north});
   await button(page,'Pesquisar').click();
   await button(page,'Equações equivalentes').waitFor();
   async function slowWithFocus(otherRequest,activate,done){
     let signal,resume;
     const hit=new Promise(r=>{signal=r;}), held=new Promise(r=>{resume=r;});
     stage.holdCatalog(async (u,status)=>{
       if(otherRequest(u)){assert.equal(status,200);signal();await held;}
     });
     try{
       await activate();await hit;
       await page.getByLabel('Buscar por palavras').focus();
       resume();await done();
       assert(await page.getByLabel('Buscar por palavras').evaluate(n=>document.activeElement===n));
     }finally{stage.holdCatalog(null);resume();}
   }
   await slowWithFocus(u=>u.pathname.endsWith('/catalog/item'),async()=>{
     await button(page,'Equações equivalentes').focus();await page.keyboard.press('Enter');
   },()=>page.getByRole('heading',{name:'Equações equivalentes'}).waitFor());
   await slowWithFocus(u=>u.pathname.endsWith('/catalog/search')&&u.searchParams.has('cursor'),async()=>{
     await button(page,'Próxima página').focus();await page.keyboard.press('Enter');
   },()=>button(page,'Equações com incógnita').waitFor());
   await button(page,'Primeira página').click();await button(page,'Equações equivalentes').waitFor();
   await stage.withdrawSyntheticRevision();
   await button(page,'Equações equivalentes').click();
   await page.getByText('Esta revisão não está mais ativa. Pesquise novamente.').waitFor();
   assert.equal(await page.locator('#item-detail').innerText(),'');
   await button(page,'Pesquisar').click();
   await button(page,'Equações com incógnita').waitFor();
   await button(page,'Equações com incógnita').click();
   await page.getByRole('heading',{name:'Equações com incógnita'}).waitFor();
   stage.setEnabled(false);
   const pre=stage.counts().catalog, disabled=await request(page,'catalog/search?institutionId=inst-norte&classId=turma-comum&periodId=periodo-um');
   assert.deepEqual(disabled.body,{error:'catalog_disabled'});assert.equal(disabled.status,503);assert.match(disabled.cache,/no-store/);assert.equal(disabled.external,false);
   assert.equal(stage.counts().catalog,pre);
   await regexStatus(page,'O catálogo de Questões está indisponível.');
   assert.equal(await page.locator('#item-detail').innerText(),'');
   assert.equal(await page.locator('#results li').count(),0);
   assert.equal(await page.getByRole('link',{name:'Questões',exact:true}).count(),0);
   stage.setEnabled(true);
   for(const who of ['no-entitlement','student',null]){
     const denied=await open(browser,stage,who,360);
     await regexStatus(denied.page,/Não há escopo autorizado|Seu acesso a Questões não está autorizado|Sessão encerrada/);
     assert.equal(await denied.page.getByRole('link',{name:'Questões',exact:true}).count(),0);
     await denied.page.goto(stage.origin+'/stage/questoes');
     await regexStatus(denied.page,/Não há escopo autorizado|Seu acesso a Questões não está autorizado|Sessão encerrada/);
     assert.equal(await denied.page.getByRole('region',{name:'Catálogo de Questões'}).count(),0);
     assert.equal(await button(denied.page,'Pesquisar').count(),0);
     assert.equal(await denied.page.locator('#results li').count(),0);
     await denied.context.close();
   }
   assert(evidence.calls.every(url=>url.startsWith(stage.origin+'/')));assert.deepEqual(evidence.errors,[]);
 });
}
