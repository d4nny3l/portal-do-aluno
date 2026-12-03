import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startSyntheticMediaStage} from './loopback.mjs';
import {direct,shared} from './fixture.mjs';
const play=createRequire(import.meta.url)('playwright'),out=process.env.SALTA_QUESTOES_STAGE_CAPTURES;
const south='inst-sul · turma-comum · periodo-um', other='inst-norte · turma-dois · periodo-dois';
const button=(page,e)=>page.getByRole('button',{name:e,exact:true});
const area=(page,text)=>page.locator('#stage-status').getByText(text).waitFor();
async function open(browser,stage,user,width){
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:900}});
 if(user)await context.addCookies([{name:'__Host-salta_session',value:await stage.newSession(user),url:stage.origin+'/',httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
   const open=URL.createObjectURL,revoke=URL.revokeObjectURL,live=new Set();
   Object.defineProperty(window,'fixtureBlobCount',{get:()=>live.size});
   URL.createObjectURL=x=>{const u=open.call(URL,x);live.add(u);return u;};
   URL.revokeObjectURL=u=>{live.delete(u);revoke.call(URL,u);};
 });
 await page.goto(stage.origin+'/stage/');
 return {context,page,requests,errors};
}
async function inScope(page,scope=south){
 await area(page,/Acesso confirmado/);await page.getByRole('link',{name:'Questões',exact:true}).click();
 await page.getByRole('heading',{name:'Questões',exact:true}).waitFor();
 const field=page.getByLabel('Instituição, turma e período',{exact:true});await field.selectOption({label:scope});return field;
}
async function find(page,item){
 await page.getByLabel('ID da questão',{exact:true}).fill(item.id);
 await button(page,'Pesquisar').click();
 return button(page,item.title);
}
async function show(page,item){
 const result=await find(page,item);await result.press('Enter');
 const image=page.locator('#item-detail').getByRole('img',{name:item.alt,exact:true});await image.waitFor();return image;
}
async function contents(page,img){
 assert(await img.evaluate(n=>{
   const r=n.getBoundingClientRect(),parent=n.closest('figure').getBoundingClientRect();
   return n.src.startsWith('blob:')&&n.naturalWidth===48&&n.naturalHeight===32&&Math.abs(r.width/r.height-1.5)<.03&&
    r.left>=parent.left&&r.right<=Math.min(innerWidth,parent.right)&&r.width>n.naturalWidth;
 }));
 assert(await img.evaluate(n=>{
   const canvas=document.createElement('canvas');canvas.width=n.naturalWidth;canvas.height=n.naturalHeight;
   const cx=canvas.getContext('2d');cx.drawImage(n,0,0);
   const d=cx.getImageData(0,0,canvas.width,canvas.height).data;
   const intensity=new Set();for(let i=0;i<d.length;i+=4){
     if(d[i]!==d[i+1]||d[i+1]!==d[i+2]||d[i+3]!==255)return false;
     intensity.add(d[i]);
   }return intensity.size>=3;
 }));
 assert.equal(await page.getByText(/PNG cinza verificado/).count(),1);
 assert.equal(await page.evaluate(()=>window.fixtureBlobCount),1);
}
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' actual direct and pinned-stimulus derivatives at desktop and 360px, keyboard and approved shell',async t=>{
   const browser=await play[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticMediaStage({enabled:true});t.after(()=>stage.close());
   for(const width of [1360,360]){
     const {page,context,requests,errors}=await open(browser,stage,'teacher-b',width);
     await inScope(page);
     const directImg=await show(page,direct);await contents(page,directImg);
     assert(await page.locator('#item-heading').evaluate(n=>n===document.activeElement));
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
     assert.doesNotMatch(await page.locator('#item-detail').innerText(),/FIGURA RESERVADA|RESOLUÇÃO PRIVADA|Licença sintética/iu);
     if(out)await page.screenshot({path:join(out,engine+'-'+width+'-figura-direta.png'),fullPage:true});
     const stimulusImg=await show(page,shared);await contents(page,stimulusImg);
     assert.equal(await page.getByText(/qs-00000021.+revisão 1/u).count(),1);
     assert.equal(await page.locator('#item-detail').getByRole('img',{name:direct.alt,exact:true}).count(),0);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
     if(out)await page.screenshot({path:join(out,engine+'-'+width+'-figura-estimulo.png'),fullPage:true});
     await button(page,'Sair').click();await area(page,'Sessão encerrada.');
     assert.equal(await page.locator('#item-detail img').count(),0);
     assert.equal(await page.evaluate(()=>window.fixtureBlobCount),0);
     assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
     assert.equal((await context.cookies()).some(c=>c.name==='__Host-salta_session'),false);
     assert(requests.every(u=>u.startsWith(stage.origin+'/')||u.startsWith('blob:'+stage.origin+'/')),requests.join(','));
     assert(requests.filter(u=>u.includes('/stage/api/catalog/media?')).length>=2);
     assert(!requests.some(u=>/original\/|derivative\/|solucao-reservada/i.test(u)));
     assert.deepEqual(errors,[]);
     await context.close();
   }
   assert(stage.counts().media>=4);
 });
 test(engine+' actual late derivative, loss, quarantine, withdrawal and deny clear every retained figure',async t=>{
   const browser=await play[engine].launch({headless:true});t.after(()=>browser.close());
   const stage=await startSyntheticMediaStage();t.after(()=>stage.close());
   const {page}=await open(browser,stage,'teacher-b',360);
   await area(page,'O catálogo de Questões está indisponível.');
   assert.equal(stage.counts().media,0);
   stage.setEnabled(true);await page.reload();const scopes=await inScope(page);
   let arrive,release;
   const known=new Promise(r=>{arrive=r;}),held=new Promise(r=>{release=r;});
   stage.holdMedia(async (u,status)=>{
     if(u.searchParams.get('id')===direct.id){assert.equal(status,200);arrive();await held;}
   });
   try{
     const first=await find(page,direct);await first.press('Enter');await known;
     await scopes.selectOption({label:other});
     const next=await find(page,{id:'q-007',title:'Equações de outro período'});await next.press('Enter');
     await page.locator('#item-detail').getByRole('heading',{name:'Equações de outro período',exact:true}).waitFor();
   }finally{release();stage.holdMedia(null);}
   assert.equal(await page.locator('#item-detail img').count(),0);
   assert.equal(await page.evaluate(()=>window.fixtureBlobCount),0);
   await scopes.selectOption({label:south});await show(page,direct);
   await stage.loseDirect();
   await page.getByText('Esta revisão não está mais ativa. Pesquise novamente.',{exact:true}).waitFor();
   assert.equal(await page.locator('#item-detail img').count(),0);assert.equal(await page.evaluate(()=>window.fixtureBlobCount),0);
   await stage.quarantineDirect();await button(page,'Pesquisar').click();
   await page.getByText('Nenhuma questão ativa nos filtros escolhidos.',{exact:true}).waitFor();
   await show(page,shared);await stage.withdrawStimulus();
   await page.getByText('Esta revisão não está mais ativa. Pesquise novamente.',{exact:true}).waitFor();
   assert.equal(await page.locator('#item-detail img').count(),0);assert.equal(await page.evaluate(()=>window.fixtureBlobCount),0);
   for(const user of ['student','no-entitlement',null]){
     const guest=await open(browser,stage,user,360);
     await area(guest.page,/não está autorizado|Não há escopo autorizado|Sessão encerrada/u);
     await guest.page.goto(stage.origin+'/stage/questoes');
     await area(guest.page,/não está autorizado|Não há escopo autorizado|Sessão encerrada/u);
     assert.equal(await guest.page.getByRole('region',{name:'Catálogo de Questões'}).count(),0);
     assert.equal(await guest.page.evaluate(()=>window.fixtureBlobCount),0);
     await guest.context.close();
   }
 });
}
