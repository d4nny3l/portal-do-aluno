import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const dir=process.env.SALTA_Q4_PDF_PROOFS;
const run=(bin,args)=>execFileSync(bin,args,{encoding:'utf8',env:{...process.env,LC_ALL:'C.UTF-8'},maxBuffer:8*1024*1024});
const um=pt=>pt*25400/72;
const near=(a,b,d)=>Math.abs(a-b)<=d;
function words(page){
 return Array.from(page.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g),m=>
   ({x:um(+m[1]),y:um(+m[2]),right:um(+m[3]),bottom:um(+m[4]),text:m[5]}));
}
const inside=(w,box)=>w.x>=box.x-450&&w.right<=box.x+box.w+450&&w.y>=box.y-800&&w.bottom<=box.y+box.h+800;
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(',')){
 test(engine+' Poppler observes native header vector, A4, measured order/gaps and separately aligned correction',()=>{
   assert(dir,'Dedicated synthetic proof directory required.');
   const pdf=join(dir,engine+'-amostra-sintetica.pdf'), actual=readFileSync(pdf);
   const evidence=JSON.parse(readFileSync(join(dir,engine+'-internal.json'),'utf8'));
   assert.equal(createHash('sha256').update(actual).digest('hex'),evidence.hash);
   assert.match(evidence.header,/^[a-f0-9]{64}$/u);
   const info=run('pdfinfo',['-box',pdf]);
   assert.match(info,/Page size:\s+595\.27\d x 841\.89\d? pts/);
   assert.match(info,/MediaBox:\s+0\.00\s+0\.00\s+595\.28\s+841\.89/);
   assert.match(info,/CropBox:\s+0\.00\s+0\.00\s+595\.28\s+841\.89/);
   assert.equal(Number(info.match(/Pages:\s+(\d+)/)[1]),evidence.measurement.length);
   const fonts=run('pdffonts',[pdf]);
   assert.match(fonts,/Times-Roman/i);assert.match(fonts,/Times-Bold/i);assert.doesNotMatch(fonts,/Verdana/i);
   assert.equal(run('pdfimages',['-list',pdf]).trim().split('\n').length,2,'No rasterized page/header.');
   const bbox=run('pdftotext',['-bbox-layout',pdf,'-']),pages=Array.from(bbox.matchAll(/<page[^>]*>([\s\S]*?)<\/page>/g),m=>words(m[1]));
   assert.equal(pages.length,evidence.measurement.length);
   assert.doesNotMatch(bbox,/RUBRICA_PRIVADA|RESOLUCAO_PRIVADA|CÓDIGO DO ALUNO|Resposta esperada/i);
   const observed=[];
   for(const [i,ws] of pages.entries()){
     const p=evidence.measurement[i];
     assert(ws.some(w=>w.text==='AMOSTRA'&&w.bottom<9000));
     assert(ws.some(w=>w.text==='VERDANA'&&w.bottom<9000));
     assert.equal(ws.some(w=>w.text==='NOME:'),i===0);
     const number=ws.filter(w=>w.y>283000);assert.equal(number.length,1);assert.equal(number[0].text,p.number);
     assert(near(number[0].x,p.footer.x,1000)&&near(number[0].bottom,p.footer.baseline,2000));
     const outer=ws.filter(w=>w.y>75000&&w.bottom<282000);
     const prev=new Map();
     for(const item of p.items){
       const marker=String(item.number).padStart(2,'0')+'.';
       const boxes=ws.filter(w=>inside(w,item.box));
       const found=boxes.filter(x=>x.text===marker);assert.equal(found.length,1,marker+' actual ordinals');
       const expected=item.markers.find(x=>x.text===marker);
       assert(near(found[0].x,expected.x,1000)&&near(found[0].bottom,expected.baseline,1800),marker+' baseline/width');
       assert((prev.get(item.column)??0)<=item.box.y-2000||!prev.has(item.column),'Measured vertical gap missing.');
       prev.set(item.column,item.box.y+item.box.h);
       for(const alt of item.markers.filter(x=>/^[a-z]\)$/u.test(x.text))){
         assert(boxes.some(w=>w.text===alt.text&&near(w.x,alt.x,1000)&&near(w.bottom,alt.baseline,1800)));
       }
       assert(boxes.length>6);observed.push([item.slotId,item.number]);
     }
     assert(outer.length>0);
     for(const w of outer)assert(p.items.some(item=>inside(w,item.box)),'Actual body text fell outside every measured row.');
   }
   const typed=evidence.typed;
   assert.deepEqual(typed.map(x=>[x.slotId,x.position]),observed);
   assert.equal(typed.at(-1).response.kind,'discursive');
   assert(typed.slice(0,-1).every((x,j)=>x.response.selected[0].marker===
     evidence.measurement.flatMap(p=>p.items)[j].markers.find(m=>m.text==='b)')?.text));
   const svg=join(dir,engine+'-pagina1-vetor.svg');
   run('pdftocairo',['-svg','-f','1','-l','1',pdf,svg]);
   assert.match(readFileSync(svg,'utf8'),/<path[^>]+(?:stroke-width|fill:none)/u);
   const file=join(dir,engine+'-raster');
   run('pdftoppm',['-r','114','-png',pdf,file]);
   for(let i=1;i<=pages.length;i++){
      const png=readFileSync(file+'-'+i+'.png');
      assert.equal(png.readUInt32BE(12),0x49484452);
      assert(near(png.readUInt32BE(16),210*114/25.4,1)&&near(png.readUInt32BE(20),297*114/25.4,1));
   }
 });
}
