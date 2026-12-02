import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, extname, sep } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.SALTA_PLAYWRIGHT || 'playwright');
const root = resolve(new URL('../..',import.meta.url).pathname);
const types = {'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml'};
const server = createServer(async(req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  const path=resolve(root,'.'+(name.endsWith('/')?name+'index.html':name));
  if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{const file=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'}).end(file);}
  catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const scanner=origin+'/plataforma/salta-scan/';
const click = (page,id) => page.locator('#'+id).click();
async function visible(page,id){await page.locator('#'+id).waitFor({state:'visible',timeout:15000});}
async function hidden(page,id){await page.locator('#'+id).waitFor({state:'hidden',timeout:15000});}
async function open(page,id) {
  const result=page.context().waitForEvent('page',{timeout:15000});await click(page,id);
  const child=await result;
  await visible(child,'editor');
  assert.equal(await child.evaluate(()=>window.opener),null);
  assert.equal(new URL(child.url()).hash,'');
  return child;
}
const getPdf = async page => {
  const ready=page.waitForEvent('download');await click(page,'download');const file=await ready;
  assert.equal(file.suggestedFilename(),'TESTE-LOCAL.pdf');
  const chunks=[];for await(const p of await file.createReadStream())chunks.push(p);
  return Buffer.concat(chunks).toString('latin1');
};
const png = async (page, color) => Buffer.from((await page.evaluate(color=>{
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=450;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#faf8ef';ctx.fillRect(0,0,320,450);ctx.fillStyle=color;
  ctx.font='12px sans-serif';ctx.fillText('SALTA TESTE 01234',18,32);ctx.fillRect(78,92,145,38);
  return canvas.toDataURL('image/png').split(',')[1];
},color)), 'base64');
try{
for(const [kind,engine] of [['chromium',chromium],['webkit',webkit]]){
  if(process.env.SALTA_SCAN_BROWSER && process.env.SALTA_SCAN_BROWSER!==kind)continue;
  const browser=await engine.launch({headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:840},acceptDownloads:true,serviceWorkers:'block'});
    let verifiedTeacher=true, validStudent=true;
    const extraneous=[];
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{throw new DOMException('Fixture','NotAllowedError');},configurable:true});
    });
    await ctx.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'text/javascript',body:
        'window.turnstile={render(_,o){this.callback=o.callback;return 1},execute(){queueMicrotask(()=>this.callback("SYNTHETIC"))},reset(){}};'});
      if(url.hostname.endsWith('.workers.dev')){
        const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'};
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
        if(url.pathname==='/auth/session')return route.fulfill({json:{authenticated:verifiedTeacher},headers});
        if(url.pathname==='/auth/logout'){verifiedTeacher=false;return route.fulfill({json:{ok:true},headers});}
        if(url.pathname==='/public/student-lookup')return validStudent?
          route.fulfill({json:{nome:'Aluno Sintético',turma:'8A'},headers}):route.fulfill({status:404,json:{},headers});
        return route.fulfill({json:{announcements:[]},headers});
      }
      extraneous.push(url.hostname);return route.abort();
    });
    const direct=await ctx.newPage();await direct.goto(scanner);await hidden(direct,'editor');await direct.close();
    const teacher=await ctx.newPage();await teacher.goto(origin+'/plataforma/professor.html');
    const one=await open(teacher,'saltaTeacherScan');
    const requests=[];one.on('request',req=>requests.push(req.url()));
    const originalStorage=await one.evaluate(async()=>[Object.keys(localStorage).sort(),Object.keys(sessionStorage).sort(),await caches.keys()]);
    await click(one,'camera');await one.waitForFunction(()=>document.querySelector('#notice').textContent.includes('permissão'));
    const a=await png(one,'#603398'),b=await png(one,'#bd2b36');
    await one.locator('#files').setInputFiles([{name:'DOCUMENT-CANARY-123.png',mimeType:'image/png',buffer:a},{name:'blue.png',mimeType:'image/png',buffer:b}]);
    await one.locator('#pages li').nth(1).waitFor();
    await click(one,'previous');await click(one,'duplicate');await one.locator('#pages li').nth(2).waitFor();
    await click(one,'remove');await one.locator('#pages li').nth(2).waitFor({state:'detached'});
    await one.locator('#filter').selectOption('color');await click(one,'apply-all');
    await click(one,'rotate');await one.locator('#original').check();await one.locator('#original').uncheck();
    await one.locator('#name').fill('TESTE-LOCAL');await one.locator('#size').selectOption('carta');
    await click(one,'prepare');await visible(one,'download');
    const data=await getPdf(one);assert.match(data,/^%PDF-1\.4/);assert.equal(data.match(/\/Type \/Page\b/g).length,2);
    assert.match(data,/792\.000 612\.000|612\.000 792\.000/);
    assert.doesNotMatch(data,/CANARY|TESTE-LOCAL|\/CreationDate/);
    for(const f of ['jpeg','png']){
      await one.locator('#format').selectOption(f);await click(one,'prepare');await visible(one,'download');
      const begin=one.waitForEvent('download');await click(one,'download');const dl=await begin;
      assert.equal(dl.suggestedFilename(),'TESTE-LOCAL.'+(f==='jpeg'?'jpg':'png'));
      const stream=await dl.createReadStream();const chunks=[];for await(const p of stream)chunks.push(p);
      const photo=Buffer.concat(chunks);
      assert.equal(photo.subarray(0,f==='jpeg'?2:4).toString('hex'),f==='jpeg'?'ffd8':'89504e47');
    }
    assert.deepEqual(await one.evaluate(async()=>[Object.keys(localStorage).sort(),Object.keys(sessionStorage).sort(),await caches.keys()]),originalStorage);
    assert.ok(requests.every(u=>u.startsWith('blob:')||u.startsWith(scanner))&&!requests.some(u=>/CANARY|TESTE-LOCAL/.test(u)));
    await click(teacher,'sair');await hidden(one,'editor');assert.equal(await one.locator('#pages li').count(),0);await one.close();
    const student=await ctx.newPage();await student.goto(origin+'/index.html');
    await hidden(student,'saltaStudentScan');validStudent=false;
    await student.locator('#studentCode').fill('TESTE01');await click(student,'lookupButton');
    await student.waitForFunction(()=>document.querySelector('#lookupStatus').textContent.includes('Código não encontrado'));await hidden(student,'saltaStudentScan');
    validStudent=true;await click(student,'lookupButton');await visible(student,'saltaStudentScan');
    const two=await open(student,'saltaStudentScan');
    await two.locator('#files').setInputFiles({name:'two.png',mimeType:'image/png',buffer:a});
    await two.locator('#pages li').first().waitFor();await click(student,'clearStudentButton');await hidden(two,'editor');
    assert.equal(await two.locator('#pages li').count(),0);
    assert.ok(!extraneous.length,'unexpected external calls: '+extraneous);
    await ctx.close();
    console.log(kind+': portal gates, opener separation, denied camera fallback, import, multipage editing/export, data lifecycle and revocations passed (synthetic)');
  }finally{await browser.close();}
}
}finally{await new Promise(resolve=>server.close(resolve));}
