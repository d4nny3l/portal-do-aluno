import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const dir=process.env.SALTA_Q4_DOCX_PROOFS;
const run=(bin,args)=>execFileSync(bin,args,{encoding:'utf8',timeout:75000,maxBuffer:8*1024*1024,env:{...process.env,LC_ALL:'C.UTF-8'}});
const mm=pt=>pt*25.4/72;
const xpath=String.raw`
import zipfile,sys
source,target,how=sys.argv[1:]
with zipfile.ZipFile(source) as zin,zipfile.ZipFile(target,'w') as zout:
 for f in zin.infolist():
  x=zin.read(f)
  if f.filename=='word/document.xml':
   old='Leia atentamente a situação descrita.'.encode()
   assert old in x
   new='Veja atentamente a questão descrita.' if how=='edit' else ('Extra conteúdo causa quebra normal em um editor. ' * 290)
   x=x.replace(old,new.encode(),1)
  zout.writestr(f,x)
`;
function readPages(pdf){
 const raw=run('pdftotext',['-bbox-layout',pdf,'-']);
 return [...raw.matchAll(/<page[^>]*>([\s\S]*?)<\/page>/g)].map(page=>
  [...page[1].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map(x=>
   ({x:mm(+x[1]),y:mm(+x[2]),r:mm(+x[3]),b:mm(+x[4]),word:x[5]})));
}
function render(file,output,profile){
 const result=run('soffice',['-env:UserInstallation='+pathToFileURL(profile).href,'--headless','--convert-to','pdf:writer_pdf_Export','--outdir',output,file]);
 assert.match(result,/using filter.*writer_pdf_Export/);
 return join(output,file.split('/').at(-1).replace(/\.docx$/,'.pdf'));
}
function validateAnswerRaster(pdf,proof,tmp){
 const ppi=144, dot=mm=>Math.round(mm*ppi/25.4);
 for(const page of proof.pages){
  const item=page.columns.flat().find(x=>x.responseLines.length>0);
  if(!item)continue;
  const prefix=join(tmp,'answer-lines');
  run('pdftoppm',['-r',String(ppi),'-gray','-singlefile','-f',page.number,'-l',page.number,pdf,prefix]);
  const data=readFileSync(prefix+'.pgm'), m=data.subarray(0,80).toString('latin1').match(/^P5\s+(\d+)\s+(\d+)\s+255[\r\n]/u);
  assert(m,'Independent grayscale PGM raster unavailable.');
  const width=Number(m[1]),height=Number(m[2]),start=m[0].length, b=item.box;
  const x1=dot((b.x+4800)/1000),x2=dot((b.x+b.w-4800)/1000);
  const y1=dot((item.content.at(-1).y+2350)/1000),y2=dot((b.y+b.h-850)/1000);
  assert(y2<height&&x2<width&&data.length>=start+width*height);
  const peaks=[];
  let inLine=false;
  for(let y=y1;y<y2;y++){
    let hits=0;
    for(let x=x1;x<x2;x++)if(data[start+y*width+x]<205)hits++;
    const dark=hits>=(x2-x1)*.70;
    if(dark&&!inLine)peaks.push(y);inLine=dark;
  }
  assert.equal(peaks.length,item.responseLines.length,'Writer answer lines visibly distinct in independent raster: '+JSON.stringify(peaks));
  assert(peaks.every((value,i)=>!i||value-peaks[i-1]>=dot(3)),'Answer lines visually overlap.');
 }
}
function validateLayout(pdf,proof){
 const metrics=run('pdfinfo',['-box',pdf]), size=metrics.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/);
 assert(size&&Math.abs(mm(+size[1])-210)<=.025&&Math.abs(mm(+size[2])-297)<=.025,'Writer sheet differs from A4 beyond twip precision.');
 const pages=readPages(pdf);
 const expectedOrder=proof.pages.map(p=>p.columns.map(c=>c.map(x=>x.number)));
 const observed=pages.map(ws=>ws.filter(x=>/^\d{2}\.$/u.test(x.word)).map(x=>[x.word,Math.round(x.x*100)/100,Math.round(x.b*100)/100]));
 console.log('Writer page/column marker baselines [mm], expected boxes and available bottom:',JSON.stringify({expected:proof.pages.map(pg=>pg.columns.map(col=>col.map(x=>[x.number,x.box.y/1000,(x.box.y+x.box.h)/1000,x.content.find(line=>line.runs[0].text===String(x.number).padStart(2,'0')+'.')?.y/1000]))),observed,bodyBottom:proof.profile.bodyBottomUm/1000}));
 assert.equal(pages.length,proof.pages.length,'Writer repaginated the measured proof. Expected '+JSON.stringify(expectedOrder)+'; observed '+JSON.stringify(observed));
 const all=[];
 for(const [i,ws] of pages.entries()){
   const wanted=proof.pages[i];
   assert(ws.some(x=>x.word==='AMOSTRA'&&x.y<8)&&ws.some(x=>x.word==='VERDANA'&&x.y<8),'Margin test warning missing.');
   const leaf=ws.filter(x=>x.y>282);
   assert.equal(leaf.length,1);assert.equal(leaf[0].word,String(i+1));
   const seenOptions=new Set(), opticalMarkers=/^[a-c]\)$/u;
   const ordinals=ws.filter(x=>/^\d{2}\.$/u.test(x.word));
   assert.equal(ordinals.length,wanted.columns.flat().length,'Missing or doubled editable marker.');
   for(const item of wanted.columns.flat()){
     const marker=String(item.number).padStart(2,'0')+'.', word=ordinals.find(x=>x.word===marker);
     assert(word,marker+' not in expected Word page');
     const line=item.content.find(x=>x.runs.some(r=>r.text===marker));
     const rel=line.runs.find(r=>r.text===marker);
     const dx=Math.abs(word.x-rel.x/1000), dy=Math.abs(word.b-line.y/1000);
     assert(dx<=3&&dy<=3.8,marker+' moved in Writer '+dx.toFixed(2)+'mm / '+dy.toFixed(2)+'mm.');
     const b=item.box, inside=x=>x.x>=b.x/1000-2&&x.r<=(b.x+b.w)/1000+2&&x.y>=b.y/1000-2&&x.b<=(b.y+b.h)/1000+1.5;
     const lines=ws.filter(inside);
     if(item.responseLines.length===0){
       const expected=item.content.flatMap(line=>line.runs.flatMap((r,idx)=>!opticalMarkers.test(r.text)?[]:
         [{letter:r.text,x:r.x/1000,baseline:line.y/1000,textStart:line.runs[idx+1]?.text.split(/\s/u)[0]}]));
       assert.deepEqual(expected.map(x=>x.letter),['a)','b)','c)'],'Native expected option structure changed.');
       // Poppler traverses text blocks in logical extraction order, which can
       // differ from the physical order of baselines inside a single column.
       const actual=lines.filter(x=>opticalMarkers.test(x.word)).sort((a,b)=>a.b-b.b||a.x-b.x);
       const coordinates=JSON.stringify({slot:item.number,column:item.column,expected,
         actual:actual.map(x=>({letter:x.word,x:x.x,baselineBoxBottom:x.b}))});
       assert.equal(actual.length,expected.length,'Missing, extra or duplicate visual option: '+coordinates);
       for(const [j,m] of actual.entries()){
         const a=expected[j];
         assert(!seenOptions.has(m),'Option appears in multiple editable regions: '+coordinates);
         assert(m.word===a.letter&&Math.abs(m.x-a.x)<=2&&Math.abs(m.b-a.baseline)<=2,
           'Visual option left its expected order or line: '+coordinates);
         assert(j===0||actual[j-1].b+1<m.b,'Alternatives do not occupy three distinct physical lines: '+coordinates);
         const firstText=lines.filter(w=>w!==m&&w.x>=m.r-.2&&Math.abs(w.b-m.b)<1.2).sort((a,b)=>a.x-b.x)[0];
         assert(a.textStart&&firstText?.word===a.textStart,'Alternative label detached from its editable text: '+coordinates);
         seenOptions.add(m);
       }
     }
     assert(lines.length>6,'Expected editable text contained within measured row.');
     all.push(item.number);
   }
   for(const marker of ws.filter(x=>opticalMarkers.test(x.word)))assert(seenOptions.has(marker),'Unbound visual option marker.');
   for(const word of ws.filter(x=>x.y>Math.max(8,wanted.top/1000-2)&&x.b<282))
     assert(wanted.columns.flat().some(v=>word.x>=v.box.x/1000-2&&word.r<=(v.box.x+v.box.w)/1000+2&&
       word.y>=v.box.y/1000-2&&word.b<=(v.box.y+v.box.h)/1000+1.5),'Writer painted text outside every measured body box.');
 }
 assert.deepEqual(all,Array.from({length:proof.pages.flatMap(x=>x.columns.flat()).length},(_,i)=>i+1));
 const images=run('pdfimages',['-list',pdf]).split('\n').slice(2).filter(x=>/^\s*\d+\s+\d+\s+image\s/u.test(x));
 assert.equal(images.length,1,'One native header raster; no page images or repeated header.');
 assert.equal(Number(images[0].trim().split(/\s+/)[0]),1);
 const text=run('pdftotext',[pdf,'-']);
 assert.doesNotMatch(text,/RUBRICA_PRIVADA|RESOLUCAO_PRIVADA|CÓDIGO DO ALUNO/u);
 return pages;
}
for(const engine of (process.env.SALTA_BROWSERS??'chromium,webkit').split(','))test(engine+' DOCX renders in independent Writer, edited native body reopens, false fit rejects',()=>{
 assert(dir,'Use o diretório sintético do ensaio.');
 const tmp=join(dir,engine+'-private-writer'),profile=join(tmp,'profile');mkdirSync(tmp,{recursive:true});
 const docx=join(dir,engine+'-amostra-sintetica.docx'), {proof}=JSON.parse(readFileSync(join(dir,engine+'-internal.json'),'utf8'));
 try{
   const shortDoc=join(dir,engine+'-short.diagnostic.docx'),shortProof=JSON.parse(readFileSync(join(dir,engine+'-short-internal.json'),'utf8')).proof;
   assert.equal(shortProof.pages.length,1);assert(shortProof.pages[0].columns.every(col=>col.length>0));
   let shortFailure=null;
   try{validateLayout(render(shortDoc,tmp,profile),shortProof);}catch(e){shortFailure=e;console.error('Diagnóstico curto:',e.message);}
   const pdf=render(docx,tmp,profile), pages=validateLayout(pdf,proof);
   if(shortFailure)throw shortFailure;
   for(let i=1;i<=pages.length;i++){
     const svg=join(tmp,'page-'+i+'.svg');run('pdftocairo',['-f',String(i),'-l',String(i),'-svg',pdf,svg]);
     const s=readFileSync(svg,'utf8');
     const curve=[...s.matchAll(/<path[^>]+>/gu)].filter(x=>/fill\s*:\s*none/.test(x[0])&&/stroke-width/.test(x[0])&&/\bC\s*[-\d]/.test(x[0]));
     assert(curve.length>=proof.pages[i-1].columns.flat().length,'Writer did not render every rounded frame: page '+i+' curves '+curve.length);
   }
   validateAnswerRaster(pdf,proof,tmp);
   run('pdftoppm',['-png','-r','114',pdf,join(dir,engine+'-writer-raster')]);
   const edit=join(tmp,'edit.docx');run('python3',['-c',xpath,docx,edit,'edit']);
   const edited=render(edit,tmp,profile);
   assert.match(run('pdftotext',[edited,'-']),/Veja atentamente a questão descrita/u);
   validateLayout(edited,proof);
   const over=join(tmp,'false-fit.docx');run('python3',['-c',xpath,docx,over,'over']);
   const tooTall=render(over,tmp,profile);
   assert.throws(()=>validateLayout(tooTall,proof),'Oversized edit must be rejected, not silently rendered as the same plan.');
 }finally{rmSync(tmp,{recursive:true,force:true});}
});
