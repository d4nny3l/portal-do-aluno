import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {startApp,legacyOrigin} from '../authenticated-catalog/app/tests/shell-loopback.mjs';
const browsers=createRequire(import.meta.url)('playwright'),output=process.env.SALTA_AUTH_PDF_PROOF;
const b=(p,label)=>p.getByRole('button',{name:label,exact:true});
const shellScope='inst-sul · turma-comum · periodo-um';
const quest=p=>p.locator('.qapp-entry');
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

for(const engine of ['chromium','webkit'])test(engine+' actual authenticated saved B measures then produces the same PDF leaf/order',async t=>{
 const browser=await browsers[engine].launch();t.after(()=>browser.close());
 const stage=await startApp({enabled:true,optIn:true,composerV2:true,versionPreview:true,versionRecipes:true,technicalA4:true,
  privateAuthoring:true,pdfProof:true});t.after(()=>stage.close());
 const fixture=await stage.seedA4Recipe();
 const denied=await opened(browser,stage,'student',360);
 assert.equal(await denied.p.evaluate(()=>typeof window.saltaFixtureReadTechnicalPdf),'function');
 await assert.rejects(denied.p.evaluate(()=>window.saltaFixtureReadTechnicalPdf()),/No committed B measurement/);
 assert.equal(await quest(denied.p).count(),0);await denied.c.close();
 const normal=await startApp({optIn:true});t.after(()=>normal.close());
 const plain=await opened(browser,normal,'teacher-b',360);await plain.p.waitForLoadState('load');
 assert.equal(await plain.p.evaluate(()=>typeof window.saltaFixtureReadTechnicalPdf),'undefined');
 await plain.c.close();
 for(const width of [1360,360]){
  const {c,p,errors,requests}=await opened(browser,stage,'teacher-b',width);
  const scope=await activate(p);
  await p.getByLabel('Código do rascunho',{exact:true}).fill(fixture.draftId);
  await b(p,'Reabrir rascunho').press('Enter');await draft(p,'Versão 2 reaberta.');
  const panel=p.getByRole('region',{name:'Versões A, B e C'});
  await b(panel,'Ver configurações salvas').press('Enter');
  await panel.getByRole('button',{name:/Abrir configuração · versão 2 ·/u}).press('Enter');
  await assert.rejects(p.evaluate(()=>window.saltaFixtureReadTechnicalPdf()),/No committed B measurement/);
  await p.evaluate(()=>{
   window.qaA4Provisional=[];
   new MutationObserver(records=>{for(const rec of records)for(const node of rec.addedNodes)
    if(node instanceof HTMLElement&&node.matches('.qapp-a4-paper'))window.qaA4Provisional.push(
     node.inert&&node.getAttribute('aria-hidden')==='true'&&getComputedStyle(node).visibility==='hidden');
   }).observe(document.querySelector('.qapp-a4-output'),{childList:true});
  });
  await b(panel,'Prévia A4 técnica da versão B').press('Enter');
  await p.getByText('2 folhas medidas. Não é prova de impressão.',{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>window.qaA4Provisional),[true,true]);
  const {bytes,manifest}=await p.evaluate(()=>window.saltaFixtureReadTechnicalPdf());
  assert.equal(manifest.letter,'B');assert.equal(manifest.recipeId,fixture.recipeId);assert.equal(manifest.draftVersion,2);
  assert.deepEqual(manifest.order,fixture.ordered.map(x=>x.slotId));
  assert.notDeepEqual(manifest.order,fixture.slots.map(x=>x.slotId));
  assert.equal(manifest.order[0],fixture.slots[0].slotId);
  assert.match(await p.locator('.qapp-a4-block').first().locator('li').first().innerText(),/^a\) Alternativa vermelha/u);
  assert.equal(await p.getByRole('button',{name:/Baixar|Imprimir|Emitir/u}).count(),0);
  assert(!requests.some(url=>/a4\/(?:download|print|emit)/u.test(new URL(url).pathname)));
  const binary=Buffer.from(bytes);manifest.hash=createHash('sha256').update(binary).digest('hex');
  assert(!/RUBRICA A4|RESPOSTA A4/u.test(JSON.stringify(manifest)));
  await mkdir(output,{recursive:true});
  const name=engine+'-'+width+'-tecnico-b';
  await writeFile(join(output,name+'.pdf'),binary);
  await writeFile(join(output,name+'.json'),JSON.stringify(manifest));
  if(width===360){
   const native=(await c.cookies(stage.origin)).find(x=>x.name==='__Host-salta_session');
   await stage.legacyAuth('logout','__Host-salta_session='+native.value);
   await assert.rejects(p.evaluate(()=>window.saltaFixtureReadTechnicalPdf()));
  }
  if(width===1360){
   await scope.selectOption({label:'inst-norte · turma-dois · periodo-dois'});
   await assert.rejects(p.evaluate(()=>window.saltaFixtureReadTechnicalPdf()),/No committed B measurement|Measurement expired|não autorizada/);
  }
  assert.deepEqual(errors,[]);await c.close();
 }
});
