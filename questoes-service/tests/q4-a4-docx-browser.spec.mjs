import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createSyntheticEditableDocxPlan} from '../../plataforma/salta-questoes/core/a4-docx-plan.mjs';
import {buildSyntheticEditableDocx} from '../docx-proof.mjs';
import {startA4Loopback} from './fixtures/q4-a4-loopback.mjs';

const require=createRequire(import.meta.url), browsers=require('playwright');
const out=process.env.SALTA_Q4_DOCX_PROOFS, pxToUm=x=>Math.round(x*25.4/96*1000);
const exact='/__q4/docx-audit-plan.mjs';
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' builds native DOCX from verified A4 display without an interface action',async t=>{
   assert(out,'Use o diretório sintético do ensaio.');
   const b=await browsers[engine].launch({headless:true});t.after(()=>b.close());
   for(const short of [false,true]){
   const f=await startA4Loopback({fixtureKind:short?'regular':'long',forceMissingVerdana:true});t.after(()=>f.close());
   const page=await b.newPage({viewport:{width:1360,height:905},deviceScaleFactor:2});
   const requests=[],errors=[],downloads=[];
   page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));page.on('download',x=>downloads.push(x));
   await page.route(f.origin+exact,async route=>{
     const src=await readFile(new URL('../../plataforma/salta-questoes/core/a4-pdf-plan.mjs',import.meta.url));
     await route.fulfill({contentType:'text/javascript; charset=utf-8',body:src});
   });
   await page.route(f.origin+'/__q4/a4-preview-ui.css',async route=>{
      const s=await route.fetch();
      assert(s.ok());
      await route.fulfill({response:s,body:(await s.text())+' #preview :is(.q4-paper,.q4-measure){font-family:"Liberation Serif"}'+(short?' #preview .q4-item{min-height:90mm}':'')});
   });
   await page.goto(f.url);
   await page.getByRole('button',{name:'Medir com fonte de teste'}).click();
   await page.locator('[data-verified=two-pass]').waitFor();
   const r=await page.evaluate(async()=>{
     const {readSyntheticPDFSource}=await import('/__q4/a4-preview-ui.mjs');
     const {captureSyntheticA4ForPdf}=await import('/__q4/docx-audit-plan.mjs');
     const source=readSyntheticPDFSource(), cap=captureSyntheticA4ForPdf(source);
     const paper=source.root.querySelector('.q4-paper'), pb=paper.getBoundingClientRect();
     const svg=paper.querySelector('.q4-card-header'), rects=[...svg.querySelectorAll('.omr-header-frame,.omr-name-frame')];
     if(rects.length!==2)throw Error('Missing exact header crop.');
     const [a,c]=rects.map(x=>x.getBoundingClientRect());
     const l=Math.floor(Math.min(a.left,c.left)-1), top=Math.floor(a.top-1), right=Math.ceil(Math.max(a.right,c.right)+1), bottom=Math.ceil(c.bottom+1);
     return {layout:source.plan,capture:cap,clip:{x:l+scrollX,y:top+scrollY,width:right-l,height:bottom-top},relative:{x:l-pb.left,y:top-pb.top,w:right-l,h:bottom-top}};
   });
   assert((short?r.layout.pageCount===1:r.layout.pageCount>1)&&r.capture.pages.some(p=>p.items.some(x=>x.column===2)));
   const headerBox=Object.fromEntries(Object.entries(r.relative).map(([k,v])=>[k,pxToUm(v)]));
   const input={layout:r.layout,capture:r.capture,headerBox};
   const proof=createSyntheticEditableDocxPlan(input);
   const png=await page.screenshot({clip:r.clip});
   const docx=buildSyntheticEditableDocx(proof,{png,fragment:r.capture.header.fragment});
   assert.deepEqual(docx.subarray(0,4),Buffer.from([0x50,0x4b,0x03,0x04]));
   assert.throws(()=>buildSyntheticEditableDocx(proof,{png,fragment:r.capture.header.fragment+'alterado'}),/alterado/);
   const bad=structuredClone(input);
   bad.capture.pages[0].items[0].runs[0].text='RUBRICA_PRIVADA_FIXTURE';
   assert.throws(()=>createSyntheticEditableDocxPlan(bad),/Trecho não representável/);
   bad.capture.pages[0].items[0].runs[0].text='Primeiro trecho sintético';
   bad.capture.pages[0].items[0].box.h=400000;
   assert.throws(()=>createSyntheticEditableDocxPlan(bad),/Caixa não corresponde/);
   await writeFile(join(out,engine+(short?'-short.diagnostic.docx':'-amostra-sintetica.docx')),docx);
   const evidence={hash:createHash('sha256').update(docx).digest('hex'),headerHash:createHash('sha256').update(png).digest('hex'),proof};
   await writeFile(join(out,engine+(short?'-short-internal.json':'-internal.json')),JSON.stringify(evidence));
   assert.equal(downloads.length,0);assert.deepEqual(errors,[]);assert(requests.every(x=>x.startsWith(f.origin+'/')));
   await page.close();
   }
 });
}
