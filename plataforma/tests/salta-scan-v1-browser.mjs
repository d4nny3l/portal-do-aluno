import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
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
// Playwright waitForFunction uses in-page eval. Keep the real scanner CSP enabled.
async function poll(page, predicate, timeout=15000){
  const end=Date.now()+timeout;do {
    if(await page.evaluate(predicate))return;
    await new Promise(resolve=>setTimeout(resolve,70));
  }while(Date.now()<end);
  throw new Error('Browser condition did not become true: '+predicate);
}
const idle=page=>poll(page,()=>!document.querySelector('#editor').hasAttribute('aria-busy'));
async function visible(page,id){await page.locator('#'+id).waitFor({state:'visible',timeout:id==='lease'?28000:15000});}
async function hidden(page,id){await page.locator('#'+id).waitFor({state:'hidden',timeout:id==='lease'?28000:15000});}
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
  return Buffer.concat(chunks);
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
    let verifiedTeacher=true, validStudent=true, uncertainTeacher=false, delayTeacher=false;
    const extraneous=[];
    await ctx.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'text/javascript',body:
        'window.turnstile={render(_,o){this.callback=o.callback;return 1},execute(){queueMicrotask(()=>this.callback("SYNTHETIC"))},reset(){}};'});
      if(url.hostname.endsWith('.workers.dev')){
        const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'};
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
        if(url.pathname==='/auth/session'){
          if(delayTeacher)await new Promise(resolve=>setTimeout(resolve,4400));
          return route.fulfill({status:uncertainTeacher?503:200,json:{authenticated:verifiedTeacher},headers});
        }
        if(url.pathname==='/auth/logout'){verifiedTeacher=false;return route.fulfill({json:{ok:true},headers});}
        if(url.pathname==='/public/student-lookup')return validStudent?
          route.fulfill({json:{nome:'Aluno Sintético',turma:'8A'},headers}):route.fulfill({status:404,json:{},headers});
        return route.fulfill({json:{announcements:[]},headers});
      }
      extraneous.push(url.hostname);return route.abort();
    });
    const direct=await ctx.newPage();await direct.goto(scanner);await hidden(direct,'editor');await direct.close();
    const teacher=await ctx.newPage();await teacher.goto(origin+'/plataforma/professor.html');
    await visible(teacher,'saltaTeacherScan');delayTeacher=true;
    const one=await open(teacher,'saltaTeacherScan');delayTeacher=false;
    await one.evaluate(() => {
      const getUserMedia=async()=>{
        if(!window.__scanCamera)throw new DOMException('Fixture','NotAllowedError');
        if(window.__scanHoldPermission)await new Promise(resolve=>{window.__scanReleasePermission=resolve;});
        const canvas=document.createElement('canvas');canvas.width=320;canvas.height=440;
        const g=canvas.getContext('2d'),paint=()=>{
          g.fillStyle='#323039';g.fillRect(0,0,320,440);
          g.fillStyle='#f8f6ef';g.fillRect(35,35,250,370);
          g.fillStyle='#37333c';
          for(let y=65;y<=360;y+=18){
            for(let x=51;x<=255;x+=23)g.fillRect(x,y,11,4);
            g.fillText('SALTA 01234',58,y+10);
          }
        };
        paint(); const stream=canvas.captureStream(24),track=stream.getVideoTracks()[0],timer=setInterval(paint,35);
        window.__scanTrack=track;
        const stop=track.stop.bind(track);track.stop=()=>{clearInterval(timer);stop();};
        return stream;
      };
      Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia},configurable:true});
      if(navigator.mediaDevices.getUserMedia!==getUserMedia)throw Error('Synthetic camera fixture was not installed');
      const post=Worker.prototype.postMessage;
      Worker.prototype.postMessage=function(...args){
        if(window.__scanHold && args[0]?.task==='inspect'){
          window.__scanHold=false;
          window.__scanResume=()=>{
            window.__scanResume=null;
            this.dispatchEvent(new MessageEvent('message',{data:{id:args[0].id,result:{
              corners:[[.20,.17],[.81,.18],[.82,.85],[.21,.84]],confidence:.92,brightness:.92,shadow:.02,sharpness:.13
            }}}));
          };
          return;
        }
        return post.apply(this,args);
      };
    });
    console.log(kind+': authenticated scanner/slow handoff and synthetic camera fixture confirmed.');
    const requests=[];one.on('request',req=>requests.push({url:req.url(),method:req.method(),body:req.postData()}));
    const storage=page=>page.evaluate(async()=>{
      const snapshot=s=>Object.keys(s).sort().map(k=>[k,s.getItem(k)]);
      const cacheState=[];
      for(const name of await caches.keys()){
        const cache=await caches.open(name);
        cacheState.push([name,(await cache.keys()).map(req=>req.url).sort()]);
      }
      const databases=typeof indexedDB.databases==='function'?await indexedDB.databases():[];
      return [snapshot(localStorage),snapshot(sessionStorage),cacheState,databases,document.cookie];
    });
    const originalStorage=await storage(one);
    await click(one,'camera');await poll(one,()=>document.querySelector('#notice').textContent.includes('permissão'));
    await one.evaluate(()=>{window.__scanCamera=true;window.__scanHoldPermission=true;});
    await click(one,'camera');
    await poll(one,()=>typeof window.__scanReleasePermission==='function');
    await one.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      window.__scanHoldPermission=false;window.__scanReleasePermission();
    });
    await poll(one,()=>window.__scanTrack?.readyState==='ended'&&document.querySelector('video').srcObject===null);
    await one.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
    await hidden(one,'camera-view');
    console.log(kind+': late camera permission cleanup confirmed.');
    await click(one,'camera');await poll(one,()=>document.querySelector('video').readyState>=2,12000);
    await click(one,'capture');await one.locator('#pages li').first().waitFor();await idle(one);
    await click(one,'camera');await poll(one,()=>window.__scanTrack.readyState==='ended');
    await click(one,'remove');
    await click(one,'camera');await poll(one,()=>document.querySelector('video').readyState>=2);
    await one.locator('#automatic').check();
    await one.locator('#pages li').first().waitFor({timeout:18000});await idle(one);
    await one.waitForTimeout(1900);assert.equal(await one.locator('#pages li').count(),1,'automatic shutter must not duplicate a stationary sheet');
    await one.locator('#automatic').uncheck();await click(one,'camera');await click(one,'remove');
    console.log(kind+': manual and automatic synthetic shutter, repeat suppression confirmed.');
    const a=await png(one,'#603398'),b=await png(one,'#bd2b36');
    await one.locator('#files').setInputFiles([{name:'DOCUMENT-CANARY-123.png',mimeType:'image/png',buffer:a},{name:'blue.png',mimeType:'image/png',buffer:b}]);
    await one.locator('#pages li').nth(1).waitFor();await idle(one);
    const thumb=()=>one.locator('#pages li canvas').nth(1).evaluate(c=>c.toDataURL());
    const prior=await thumb();
    await click(one,'replace');
    await one.evaluate(()=>window.__scanHold=true);
    await one.locator('#files').setInputFiles({name:'cancel-canary.png',mimeType:'image/png',buffer:a});
    await poll(one,()=>typeof window.__scanResume==='function');
    await click(one,'cancel-replace');await one.evaluate(()=>window.__scanResume());
    await idle(one);
    await poll(one,()=>document.querySelector('#notice').textContent.includes('Substituição cancelada'));
    assert.equal(await thumb(),prior);
    await one.locator('#crop summary').click();
    await one.evaluate(()=>window.__scanHold=true);
    await click(one,'detect');
    await poll(one,()=>typeof window.__scanResume==='function');
    await one.locator('#pages li button').first().click();
    const corners=()=>one.locator('#corners input').evaluateAll(inputs=>inputs.map(input=>input.value));
    const before=await corners();
    await one.evaluate(()=>window.__scanResume());
    await idle(one);
    assert.deepEqual(await corners(),before);
    assert.equal(await thumb(),prior);
    await one.locator('#crop summary').click();
    await one.locator('#pages li button').nth(1).click();
    await click(one,'previous');await click(one,'duplicate');await one.locator('#pages li').nth(2).waitFor();
    await click(one,'remove');await one.locator('#pages li').nth(2).waitFor({state:'detached'});
    await one.locator('#filter').selectOption('color');await click(one,'apply-all');
    await click(one,'rotate');await one.locator('#original').check();await one.locator('#original').uncheck();
    await one.locator('#name').fill('TESTE-LOCAL');await one.locator('#size').selectOption('carta');
    await click(one,'prepare');await visible(one,'download');await idle(one);
    await visible(one,'export-proof');assert.equal(await one.locator('#export-pages li').count(),2);
    const payload=await getPdf(one),data=payload.toString('latin1');
    assert.match(data,/^%PDF-1\.4/);assert.equal(data.match(/\/Type \/Page\b/g).length,2);
    assert.match(data,/792\.000 612\.000|612\.000 792\.000/);
    assert.doesNotMatch(data,/CANARY|TESTE-LOCAL|\/CreationDate/);
    const report=execFileSync('pdfinfo',['-'],{input:payload,encoding:'utf8'});
    assert.match(report,/Pages:\s+2/);
    const pageTones=[];
    for(let n=1;n<=2;n++){
      const bytes=execFileSync('pdftoppm',['-png','-singlefile','-f',String(n),'-l',String(n),'-r','35','-'],{input:payload});
      assert.equal(bytes.subarray(0,4).toString('hex'),'89504e47');
      pageTones.push(await one.evaluate(url=>new Promise((resolve,reject)=>{
        const image=new Image(),object=URL.createObjectURL(new Blob([Uint8Array.from(atob(url),s=>s.charCodeAt(0))],{type:'image/png'}));
        image.onload=()=>{
          const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;
          const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
          const {data}=ctx.getImageData(0,0,c.width,c.height);let red=0,purple=0;
          for(let i=0;i<data.length;i+=4){if(data[i]-data[i+2]>38&&data[i]-data[i+1]>50)red++;
             if(data[i+2]-data[i]>25&&data[i]-data[i+1]>20)purple++;}
          URL.revokeObjectURL(object);resolve(red>purple?'red':purple>red?'purple':null);
        };image.onerror=reject;image.src=object;
      }),bytes.toString('base64')));
    }
    assert.deepEqual(pageTones,['red','purple']);
    for(const f of ['jpeg','png']){
      await one.locator('#format').selectOption(f);await click(one,'prepare');await visible(one,'download');
      const begin=one.waitForEvent('download');await click(one,'download');const dl=await begin;
      assert.equal(dl.suggestedFilename(),'TESTE-LOCAL.'+(f==='jpeg'?'jpg':'png'));
      const stream=await dl.createReadStream();const chunks=[];for await(const p of stream)chunks.push(p);
      const photo=Buffer.concat(chunks);
      assert.equal(photo.subarray(0,f==='jpeg'?2:4).toString('hex'),f==='jpeg'?'ffd8':'89504e47');
    }
    assert.deepEqual(await storage(one),originalStorage);
    const allow=new Set(['image-worker.mjs','image-core.mjs','geometry.mjs'].map(p=>scanner+p));
    assert.ok(requests.every(({url,method,body})=>method==='GET'&&!body&&(url.startsWith('blob:')||allow.has(url)))&&
      !requests.some(({url})=>/CANARY|TESTE-LOCAL/.test(url)),JSON.stringify(requests));
    uncertainTeacher=true;
    await visible(one,'lease');assert.equal(await one.locator('#pages li').count(),2);
    uncertainTeacher=false;
    await hidden(one,'lease');
    await click(teacher,'sair');await hidden(one,'editor');assert.equal(await one.locator('#pages li').count(),0);await one.close();
    const student=await ctx.newPage();await student.goto(origin+'/index.html');
    await hidden(student,'saltaStudentScan');validStudent=false;
    await student.locator('#studentCode').fill('TESTE01');await click(student,'lookupButton');
    await poll(student,()=>document.querySelector('#lookupStatus').textContent.includes('Código não encontrado'));await hidden(student,'saltaStudentScan');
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
