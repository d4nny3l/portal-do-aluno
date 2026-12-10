import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startSyntheticFormatsStage} from './loopback.mjs';
import {cases,extras} from './synthetic.mjs';
const browsers=createRequire(import.meta.url)('playwright'),output=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
const south='inst-sul · turma-comum · periodo-um', alternate='inst-norte · turma-dois · periodo-dois';
const button=(page,title)=>page.getByRole('button',{name:title,exact:true});
const line=(page,s)=>page.locator('#stage-status').getByText(s).waitFor();
async function open(browser,stage,user,width=1360){
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:875}});
 if(user)await context.addCookies([{name:'__Host-salta_session',value:await stage.newSession(user),
   url:stage.origin+'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 await page.goto(stage.origin+'/stage/');
 return {context,page,requests,errors};
}
async function admitted(page,scope=south){
 await line(page,/Acesso confirmado/);await page.getByRole('link',{name:'Questões',exact:true}).click();
 await page.getByRole('heading',{name:'Questões',exact:true}).waitFor();
 const picker=page.getByLabel('Instituição, turma e período',{exact:true});await picker.selectOption({label:scope});return picker;
}
async function search(page,e){
 await page.getByLabel('ID da questão',{exact:true}).fill(e.id);
 await button(page,'Pesquisar').click();
 return button(page,e.title);
}
async function show(page,e){
 const b=await search(page,e);await b.press('Enter');
 const detail=page.locator('#item-detail');
 await detail.getByRole('heading',{name:e.title,exact:true}).waitFor();return detail;
}
const noPrivate=/RESOLUÇÃO PRIVADA|CRITÉRIO PRIVADO|TEXTO PRIVADO|LACUNA PRIVADA|RESPOSTA PRIVADA|98125|0.19|Testemunho privado|origem|evidencia/i;
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' native v2 catalog renders 11 primitives and three wrappers at desktop and 360px',async t=>{
   const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticFormatsStage({enabled:true});t.after(()=>stage.close());
   for(const width of [1360,360]){
     const {context,page,requests,errors}=await open(browser,stage,'teacher-b',width);await admitted(page);
     const cap=page.getByText('Escopo em uso: '+south,{exact:true});await cap.waitFor();
     assert(await cap.evaluate(n=>{
       const rg=document.createRange();rg.selectNodeContents(n);return [...rg.getClientRects()].every(r=>r.left>=0&&r.right<=innerWidth+1);
     }));
     await page.getByLabel('Buscar por palavras',{exact:true}).fill('questão');
     await button(page,'Pesquisar').click();await button(page,cases[0].title).waitFor();
     await button(page,'Próxima página').press('Enter');
     await button(page,cases[1].title).waitFor();
     assert(await page.locator('#list-heading').evaluate(n=>document.activeElement===n));
     await page.getByLabel('Buscar por palavras',{exact:true}).fill('');
     for(const item of cases){
       const detail=await show(page,item);
       assert.equal(await detail.getByRole('heading',{name:item.label,exact:true}).count(),1);
       assert.equal(await detail.getByText('x + 2 ≤ 7',{exact:true}).count(),1);
       assert.equal(await detail.locator('input,button,textarea,select,a').count(),0);
       const rendered=await detail.innerText();assert.doesNotMatch(rendered,noPrivate);
       if(item.kind==='right_wrong')assert.deepEqual(await detail.locator('li').allTextContents(),['Certo','Errado']);
       if(item.kind==='true_false')assert.deepEqual(await detail.locator('li').allTextContents(),['Verdadeiro','Falso']);
       if(item.kind==='numeric')assert.match(rendered,/Unidade: cm/u);
       if(item.kind==='text_production')assert.match(rendered,/Espaço de resposta: Linhas · 7/u);
       if(item.kind==='blanks')assert.match(rendered,/Primeira lacuna[\s\S]+ID: lac-1/u);
       if(item.kind==='ordering')assert.deepEqual(await detail.locator('li > p').allTextContents(),['Centena','Unidade','Dezena']);
       if(item.kind==='matching'){
         assert.deepEqual(await detail.locator('h5').allTextContents(),['Lista da esquerda','Lista da direita']);
         assert.deepEqual(await detail.locator('li > p').allTextContents(),['Expressão alfa','Expressão beta','Termo em segundo lugar','Termo em primeiro lugar']);
       }
     }
     let detail=await show(page,extras[0]);
     assert.equal(await detail.getByText('Texto-base sintético de interpretação.',{exact:true}).count(),1);
     detail=await show(page,extras[1]);
     assert.deepEqual(await detail.locator('h4').allTextContents(),['Subitem 1','Subitem 2']);
     assert.deepEqual(await detail.getByText(/^ID: sub-/u).allTextContents(),['ID: sub-b','ID: sub-a']);
     detail=await show(page,extras[2]);
     assert(await page.locator('#item-heading').evaluate(n=>document.activeElement===n));
     assert.deepEqual(await detail.locator('.format-tag').allTextContents(),['Interpretação de texto','Subitens','Estímulo compartilhado']);
     assert.deepEqual(await detail.locator('[data-kind=stimulus] .stage-math').allTextContents(),['3x ≤ 27','a + b = 12']);
     assert.match(await detail.innerText(),/ID: grupo-b[\s\S]+ID: grupo-a[\s\S]+Espaço de resposta: Caixa · 6/u);
     assert.doesNotMatch(await detail.innerText(),noPrivate);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
     assert(await detail.locator('.format-pairs').evaluate(n=>{
       const wrap=n.getBoundingClientRect();return [...n.children].every(c=>{
         const r=c.getBoundingClientRect();return r.left>=wrap.left-1&&r.right<=Math.min(wrap.right+1,innerWidth+1);
       });
     }));
     const primary=button(page,'Pesquisar');await page.mouse.move(0,0);
     assert.equal(await primary.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(22, 106, 166)');
     if(output)await page.screenshot({path:join(output,engine+'-'+width+'-estrutura.png'),fullPage:true});
     assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
     assert(requests.every(url=>url.startsWith(stage.origin+'/')),requests.join(','));
     assert.deepEqual(errors,[]);
     await context.close();
   }
 });
 test(engine+' native denial, empty and retired states; delayed other-scope detail never reappears',async t=>{
   const browser=await browsers[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticFormatsStage();t.after(()=>stage.close());
   const {context,page}=await open(browser,stage,'teacher-b',360);
   await line(page,'O catálogo de Questões está indisponível.');
   assert.equal(stage.counts().catalog,0);
   assert.equal(await page.getByRole('link',{name:'Questões',exact:true}).count(),0);
   stage.setEnabled(true);await page.reload();const picker=await admitted(page);
   const old=await search(page,extras[2]);let known,release;
   const entered=new Promise(r=>{known=r;}),wait=new Promise(r=>{release=r;});
   stage.holdCatalog(async (u,status)=>{
     if(u.pathname.endsWith('/catalog/item')&&u.searchParams.get('id')===extras[2].id){assert.equal(status,200);known();await wait;}
   });
   try{
     await old.press('Enter');await entered;
     await picker.selectOption({label:alternate});
     const next=await show(page,{id:'q-007',title:'Equações de outro período'});
     release();assert.match(await next.innerText(),/q-007 · revisão 1/u);
   }finally{release();stage.holdCatalog(null);}
   assert.equal(await page.getByText('Estímulo principal: use a relação matemática dada.',{exact:true}).count(),0);
   await picker.selectOption({label:south});
   await show(page,extras[2]);
   await stage.withdrawCombinedStimulus();
   await page.getByText('Esta revisão não está mais ativa. Pesquise novamente.',{exact:true}).waitFor();
   assert.equal(await page.locator('#item-detail').innerText(),'');
   await button(page,'Pesquisar').click();
   await page.getByText('Nenhuma questão ativa nos filtros escolhidos.',{exact:true}).waitFor();
   assert.equal(await page.locator('#results li').count(),0);
   const [editor,stimulus]=await page.evaluate(async()=>Promise.all([
     fetch('/stage/api/editor/create',{method:'POST'}).then(r=>r.status),
     fetch('/stage/api/stimulus/withdraw',{method:'POST'}).then(r=>r.status)
   ]));assert.deepEqual([editor,stimulus],[404,404]);
   await show(page,cases[0]);await button(page,'Sair').click();await line(page,'Sessão encerrada.');
   assert.equal(await page.locator('#item-detail').innerText(),'');
   assert.equal((await context.cookies()).some(c=>c.name==='__Host-salta_session'),false);
   for(const who of ['student','no-entitlement',null]){
     const denied=await open(browser,stage,who,360);
     await line(denied.page,/não está autorizado|Não há escopo autorizado|Sessão encerrada/u);
     await denied.page.goto(stage.origin+'/stage/questoes');
     await line(denied.page,/não está autorizado|Não há escopo autorizado|Sessão encerrada/u);
     assert.equal(await denied.page.getByRole('region',{name:'Catálogo de Questões'}).count(),0);
     await denied.context.close();
   }
 });
}
