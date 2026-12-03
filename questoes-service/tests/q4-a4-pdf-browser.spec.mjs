import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {startA4Loopback} from './fixtures/q4-a4-loopback.mjs';

const require=createRequire(import.meta.url), engines=require('playwright');
const output=process.env.SALTA_Q4_PDF_PROOFS;
const originPath='/__q4/pdf/';
const paths=new Set([
 'plataforma/salta-questoes/a4-pdf-proof.mjs','plataforma/salta-questoes/core/a4-pdf-plan.mjs',
 'plataforma/vendor/pdf/jspdf.umd.min.js','plataforma/vendor/pdf/svg2pdf.umd.min.js',
 ...['pdf-download','export','print-economy','render','render-v1','template','layout','layout-v1','layout-v2','artwork','assessment']
  .map(name=>'corretor/v2/omr/'+name+'.mjs')
]);
const read=path=>readFile(new URL('../../'+path,import.meta.url));
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' emits real technical PDF from the verified live A4 display; no UI download',async t=>{
  assert(output,'Dedicated synthetic proof directory required.');
  const browser=await engines[engine].launch({headless:true});t.after(()=>browser.close());
  const f=await startA4Loopback({fixtureKind:'long',forceMissingVerdana:true});t.after(()=>f.close());
  const page=await browser.newPage({viewport:{width:1360,height:850}}), requests=[], errors=[],downloads=[];
  page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
  await page.route('**'+originPath+'**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname.slice(originPath.length);
    if(url.origin!==f.origin||route.request().method()!=='GET'||!paths.has(path))return route.abort();
    await route.fulfill({contentType:'text/javascript; charset=utf-8',body:await read(path),headers:{'Cache-Control':'no-store'}});
  });
  // Pin the already-installed CI test face BEFORE any real A2 measurement. No font download or source bytes.
  await page.route('**/__q4/a4-preview-ui.css',async route=>{
    if(new URL(route.request().url()).origin!==f.origin)return route.abort();
    const original=await route.fetch();
    assert(original.ok());
    await route.fulfill({response:original,body:(await original.text())+
      '\n#preview :is(.q4-paper,.q4-measure){font-family:"Liberation Serif"}\n'});
  });
  await page.goto(f.url);
  const no=await page.evaluate(async()=>{
    const m=await import('/__q4/a4-preview-ui.mjs');
    try{m.readSyntheticPDFSource();return false;}catch{return true;}
  });
  assert(no);
  await page.getByRole('button',{name:'Medir com fonte de teste'}).click();
  await page.locator('[data-verified=two-pass]').waitFor();
  assert.match(await page.locator('#result').textContent(),/Não é Verdana nem prova de impressão/);
  const evidence=await page.evaluate(async()=>{
    const {readSyntheticPDFSource}=await import('/__q4/a4-preview-ui.mjs');
    const {captureSyntheticA4ForPdf}=await import('/__q4/pdf/plataforma/salta-questoes/core/a4-pdf-plan.mjs');
    const {renderSyntheticA4PdfProof}=await import('/__q4/pdf/plataforma/salta-questoes/a4-pdf-proof.mjs');
    const actual=captureSyntheticA4ForPdf(readSyntheticPDFSource());
    let cloneRejected=false;
    try{await renderSyntheticA4PdfProof(structuredClone(actual));}catch{cloneRejected=true;}
    // Closed rerender seam: capture remains immutable across rendering.
    const before=JSON.stringify(actual),pdf=await renderSyntheticA4PdfProof(actual);
    const header=actual.header.fragmentSha256;
    const measurement=actual.pages.map(p=>({number:p.number,header:p.header,footer:p.footer,items:p.items.map(i=>({
       slotId:i.slotId,number:i.number,column:i.column,box:i.box,round:i.round,markers:i.runs.filter(r=>/^(\d{2}\.|[a-z]\))$/u.test(r.text))
    }))}));
    return {unchanged:before===JSON.stringify(actual)&&Object.isFrozen(actual),cloneRejected,header,measurement,pdf:Array.from(pdf),letter:actual.letter};
   });
   assert(evidence.unchanged&&evidence.cloneRejected);
   assert.equal(evidence.letter,'A');assert(evidence.measurement.length>1);
   assert.deepEqual(evidence.measurement.flatMap(x=>x.items.map(y=>y.slotId)),Array.from({length:20},(_,i)=>'slot-'+(i+1)));
   assert.equal(evidence.measurement.flatMap(x=>x.items).filter(y=>y.column===2).length>0,true);
   const pdf=Buffer.from(evidence.pdf), hash=createHash('sha256').update(pdf).digest('hex');
   assert(pdf.subarray(0,5).equals(Buffer.from('%PDF-'))&&pdf.length>1000);
   await writeFile(join(output,engine+'-amostra-sintetica.pdf'),pdf);
   // Known synthetic fixture answer oracle only. Never added to the PDF or uploaded with the CI capture.
   const typed=evidence.measurement.flatMap(p=>p.items.map(r=>r.slotId==='slot-20'?
       {slotId:r.slotId,position:r.number,response:{kind:'discursive',requiresManual:true,space:{kind:'lines',amount:5}}}:
       {slotId:r.slotId,position:r.number,response:{kind:'multiple_choice',requiresManual:false,selected:[{id:'two',marker:'b)'}]}}));
   await writeFile(join(output,engine+'-internal.json'),JSON.stringify({hash,letter:evidence.letter,header:evidence.header,measurement:evidence.measurement,typed}));
   assert.deepEqual(downloads,[]);assert.deepEqual(errors,[]);
   assert(requests.every(s=>s.startsWith(f.origin+'/')));
   assert(requests.some(s=>s.endsWith('/jspdf.umd.min.js'))&&requests.some(s=>s.endsWith('/svg2pdf.umd.min.js')));
   await page.close();
 });
}
