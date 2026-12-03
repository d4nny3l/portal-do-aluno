import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.env.SALTA_AUTH_PDF_PROOF;
const run=(name,args)=>execFileSync(name,args,{encoding:'utf8'});
const um=x=>x*25400/72,near=(a,b,d)=>Math.abs(a-b)<=d;
const words=s=>Array.from(s.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g),m=>({x:um(+m[1]),y:um(+m[2]),right:um(+m[3]),bottom:um(+m[4]),text:m[5]}));
const inside=(w,b)=>w.x>=b.x-450&&w.right<=b.x+b.w+450&&w.y>=b.y-800&&w.bottom<=b.y+b.h+800;
function raster(file){
 const raw=readFileSync(file),prefix=raw.subarray(0,48).toString('ascii'),m=prefix.match(/^P5\s+(\d+)\s+(\d+)\s+255\n/u);
 assert(m,'Poppler grayscale raster');const width=+m[1],height=+m[2],begin=m[0].length;
 assert.equal(raw.length-begin,width*height);assert(near(width,210*288/25.4,1)&&near(height,297*288/25.4,1));
 return (x,y)=>{
  const px=Math.round(x/25400*288),py=Math.round(y/25400*288);
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if(raw[begin+(py+dy)*width+px+dx]<130)return true;
  return false;
 };
}
for(const engine of ['chromium','webkit'])for(const width of [1360,360])test(engine+' '+width+' exact synthetic B PDF passes Poppler physical geometry check',()=>{
 assert(dir,'Synthetic proof directory required');
 const stem=join(dir,engine+'-'+width+'-tecnico-b'),pdf=stem+'.pdf';
 const m=JSON.parse(readFileSync(stem+'.json','utf8'));assert.equal(m.letter,'B');
 assert.match(m.header,/^[a-f0-9]{64}$/u);assert.equal(createHash('sha256').update(readFileSync(pdf)).digest('hex'),m.hash);
 const info=run('pdfinfo',['-box',pdf]);assert.match(info,/Pages:\s+2/u);
 assert.match(info,/MediaBox:\s+0\.00\s+0\.00\s+595\.28\s+841\.89/u);
 assert.match(info,/CropBox:\s+0\.00\s+0\.00\s+595\.28\s+841\.89/u);
 assert.match(run('pdffonts',[pdf]),/Times-Roman[\s\S]*Times-Bold|Times-Bold[\s\S]*Times-Roman/u);
 assert.equal(run('pdfimages',['-list',pdf]).trim().split('\n').length,2);
 const bbox=run('pdftotext',['-bbox-layout',pdf,'-']);
 const extracted=run('pdftotext',['-layout',pdf,'-']).replace(/\s+/gu,' ');
 assert.doesNotMatch(extracted,/RUBRICA A4|RESPOSTA A4|Resposta esperada|GABARITO|CÓDIGO DO ALUNO/iu);
 assert.equal(extracted.match(/Avaliação técnica SALTA/gu)?.length,1);
 assert.equal(extracted.match(/Escola de demonstração/gu)?.length,1);
 const pages=Array.from(bbox.matchAll(/<page[^>]*>([\s\S]*?)<\/page>/g),p=>words(p[1]));
 assert.equal(pages.length,2);assert.equal(m.measurement.length,2);
 run('pdftoppm',['-r','288','-gray',pdf,stem+'-raster']);
 const observed=[];
 for(const [i,ws] of pages.entries()){
  const p=m.measurement[i],dark=raster(stem+'-raster-'+(i+1)+'.pgm');
  assert.equal(ws.filter(w=>w.text==='NOME:').length,i===0?1:0);assert.equal(p.header,i===0);
  for(const mark of ['AMOSTRA','SINTÉTICA','VERDANA'])assert.equal(ws.filter(w=>w.y<9000&&w.text===mark).length,1);
  assert.deepEqual(ws.filter(w=>w.y>283000).map(w=>w.text),[String(i+1)]);
  const prior=new Map();
  for(const item of p.items){
   const b=item.box,ordinal=String(item.number).padStart(2,'0')+'.',within=ws.filter(w=>inside(w,b));
   assert.equal(within.filter(w=>w.text===ordinal).length,1);
   for(const mark of item.markers)assert(within.some(w=>w.text===mark.text&&near(w.x,mark.x,1000)&&near(w.bottom,mark.baseline,1800)));
   if(prior.has(item.column))assert(prior.get(item.column)+2000<b.y);prior.set(item.column,b.y+b.h);
   assert(dark(b.x+b.w/2,b.y)&&dark(b.x+b.w/2,b.y+b.h),'Frame horizontal edges');
   assert(dark(b.x,b.y+b.h/2)&&dark(b.x+b.w,b.y+b.h/2),'Frame vertical edges');
   assert(!dark(b.x,b.y)&&!dark(b.x+b.w,b.y),'Actual rounded corners, not square');
   for(const line of item.lines)assert(dark(line.x+line.w/2,line.y),'Answer rule is actually rendered');
   observed.push(item.slotId);
  }
  const svg=stem+'-vector-'+(i+1)+'.svg';run('pdftocairo',['-svg','-f',String(i+1),'-l',String(i+1),pdf,svg]);
  const vectors=readFileSync(svg,'utf8');assert.match(vectors,/<path[^>]+stroke-width/u);
  assert.doesNotMatch(vectors,/<image[\s>]/u);
 }
 assert.deepEqual(observed,m.order);
 assert.equal(m.measurement.flatMap(p=>p.items).reduce((n,x)=>n+x.lines.length,0),90);
});
