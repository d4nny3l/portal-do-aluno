import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {startA4Loopback} from './fixtures/q4-a4-loopback.mjs';
import {A4_LAYOUT_PROFILE as p} from '../../plataforma/salta-questoes/core/a4-layout.mjs';
const require=createRequire(import.meta.url), browsers=require('playwright');
const widthPx=um=>um/1000*96/25.4;
const approx=(received,expected)=>assert(Math.abs(received-expected)<=1,received+' vs '+expected);
const notRemote=(requests,origin)=>assert(requests.every(url=>url.startsWith(origin+'/')),requests.join(','));
async function runBrowser(engine,t){
 const b=await browsers[engine].launch({headless:true});t.after(()=>b.close());return b;
}
function watch(page){
 const requests=[],errors=[];
 page.on('request',r=>requests.push(r.url()));
 page.on('pageerror',e=>errors.push(e.message));
 return {requests,errors};
}
async function technical(page,f){
 await page.goto(f.url);
 const button=page.getByRole('button',{name:'Medir com fonte de teste'});
 await button.waitFor();
 assert.match(await page.locator('#local-font').textContent(),/não puderam ser verificadas/);
 assert.equal(await page.locator('.q4-paper').count(),0);
 await button.click();return button;
}
async function gather(page){
 return page.locator('.q4-paper').evaluateAll(els=>els.map(p=>{
   const paper=p.getBoundingClientRect(),footer=p.querySelector('.q4-footer'),foot=footer.getBoundingClientRect();
   const cols=[...p.querySelectorAll('.q4-col')].map(c=>{
     const b=c.getBoundingClientRect();
     const rows=[...c.querySelectorAll('.q4-item')].map(q=>{
       const r=q.getBoundingClientRect(), s=getComputedStyle(q), stem=q.querySelector('.q4-stem'), mark=stem.querySelector('strong'), opt=q.querySelector('.q4-option');
       const optStrong=opt?.querySelector('strong');
       return {slot:q.dataset.slot,x:r.left-paper.left,y:r.top-paper.top,h:r.height,w:r.width,
        noHClip:q.scrollWidth<=q.clientWidth+1,noVClip:q.scrollHeight<=q.clientHeight+1,pointPx:s.fontSize,
        marker:mark.textContent,inline:mark.parentElement===stem&&getComputedStyle(mark).display==='inline',
        markerWeight:getComputedStyle(mark).fontWeight,optionOwn:!!opt&&getComputedStyle(opt).display==='list-item',
        alternativeMark:optStrong?.textContent,altWeight:optStrong?getComputedStyle(optStrong).fontWeight:null,
        normalWeight:opt?getComputedStyle(opt).fontWeight:null,nowrap:getComputedStyle(mark).whiteSpace==='nowrap',
        rounded:parseFloat(s.borderTopLeftRadius)>0,stimuli:[...q.querySelectorAll('[data-stimulus]')].map(x=>x.dataset.stimulus)};
     });
     return {x:b.left-paper.left,top:b.top-paper.top,bottom:b.bottom-paper.top,w:b.width,rows};
   });
   const h=p.querySelector('.q4-card-header'), native=h?.querySelector('.omr-name-frame');
   return {w:paper.width,h:paper.height,footer:footer.textContent,footY:foot.top-paper.top,footBottom:foot.bottom-paper.top,
     rounded:parseFloat(getComputedStyle(p).borderTopLeftRadius)>0,hasHeader:!!h,
     name:h?.textContent.includes('NOME:')??false,headerBottom:native?native.getBoundingClientRect().bottom-paper.top:0,
     optical:!!h?.querySelector('.omr-answer-bubble,.omr-fiducial,.omr-card-border'),cols};
 }));
}
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' measures native A4 and verifies desktop/mobile second-pass; no Verdana claim',async t=>{
  const browser=await runBrowser(engine,t),f=await startA4Loopback({fixtureKind:'long',forceMissingVerdana:true});t.after(()=>f.close());
  for(const width of [1360,360]){
    const page=await browser.newPage({viewport:{width,height:850}});const events=watch(page);
    const button=await technical(page,f);
    await page.locator('[data-verified=two-pass]').waitFor();
    assert.match(await page.locator('#result').textContent(),/Não é Verdana nem prova de impressão/);
    const shots=await gather(page), all=[];
    assert(shots.length>1);
    for(const [j,x] of shots.entries()){
      approx(x.w,widthPx(p.widthUm));approx(x.h,widthPx(p.heightUm));assert(x.rounded);
      assert.equal(x.footer,String(j+1));approx(x.footY,widthPx(p.footerYUm));assert(x.footBottom<x.h);
      assert.equal(x.hasHeader,j===0);assert.equal(x.name,j===0);assert.equal(x.optical,false);
      assert.equal(x.cols.length,2);
      for(const [index,c] of x.cols.entries()){
        let last=c.top;approx(c.x,widthPx(p.columnXUm[index]));approx(c.w,widthPx(p.columnWidthUm));
        if(j===0)assert(c.top>x.headerBottom);
        for(const q of c.rows){
          approx(q.x,c.x);approx(q.w,c.w);assert(q.y>=last-1&&q.y+q.h<=c.bottom+1&&q.y+q.h<x.footY);
          assert(q.rounded&&q.noHClip&&q.noVClip&&q.nowrap&&q.inline);assert.equal(q.pointPx,'12px');assert.equal(q.markerWeight,'700');
          if(q.slot!=='slot-20'){assert(q.optionOwn);assert.equal(q.alternativeMark,'a)');assert.equal(q.altWeight,'700');assert.equal(q.normalWeight,'400');}
          last=q.y+q.h;all.push(q);
        }
      }
    }
    assert.deepEqual(all.map(r=>r.slot),Array.from({length:20},(_,i)=>'slot-'+(i+1)));
    assert.deepEqual(all.flatMap(r=>r.stimuli),['texto-comum@1']);
    assert.deepEqual(all.map(r=>r.marker),Array.from({length:20},(_,i)=>String(i+1).padStart(2,'0')+'.'));
    assert.equal(await page.locator('.q4-answer-line').count(),5);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(width===360)assert(await page.locator('#preview').evaluate(n=>n.scrollWidth>n.clientWidth));
    await button.click();await page.locator('[data-verified=two-pass]').waitFor();
    assert.deepEqual(await gather(page),shots);
    assert.deepEqual(events.errors,[]);notRemote(events.requests,f.origin);
    if(process.env.SALTA_Q4_SCREENSHOTS)await page.screenshot({path:join(process.env.SALTA_Q4_SCREENSHOTS,engine+'-'+width+'-synthetic.png')});
    await page.close();
  }
 });
 test(engine+' fails closed for oversized measured block and reports real font probe honestly',async t=>{
  const browser=await runBrowser(engine,t),f=await startA4Loopback({fixtureKind:'overflow',forceMissingVerdana:true});t.after(()=>f.close());
  const page=await browser.newPage();await technical(page,f);
  await page.getByText(/não divide nem reduz o texto/).waitFor();
  assert.equal(await page.locator('.q4-paper').count(),0);
  assert.equal(await page.locator('[data-verified]').count(),0);
  const actual=await startA4Loopback();t.after(()=>actual.close());
  await page.goto(actual.url);await page.getByRole('button',{name:'Medir com fonte de teste'}).waitFor();
  const loading=await page.locator('#local-font').textContent();
  if(loading.includes('disponíveis neste navegador')){
    await page.locator('[data-font-mode=local-verdana]').waitFor();
    assert.match(await page.locator('#result').textContent(),/Prévia local, sem prova de impressão/);
  }else{
    assert.match(loading,/não puderam ser verificadas/);
    assert.equal(await page.locator('.q4-paper').count(),0);
  }
  await page.close();
 });
}
