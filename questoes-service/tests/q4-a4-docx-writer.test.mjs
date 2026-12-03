import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {deflateSync} from 'node:zlib';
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

const frameDpi=1200, frameScale=frameDpi/25.4, pixel=mm=>Math.round(mm*frameScale);
const toMM=x=>Math.round(x/frameScale*10000)/10000;
const darkness=144,edgeWindowMm=.75,nominalStrokeMm=7920/36000,oldPixelMm=25.4/600;
const coverage=gray=>Math.max(0,Math.min(1,(255-gray)/(255-51)));
function gray(pdf,page,file){
 run('mutool',['draw','-q','-r',String(frameDpi),'-F','pgm','-c','gray','-o',file,pdf,String(page)]);
 const data=readFileSync(file);
 const m=data.subarray(0,200).toString('latin1').match(/^P5\s+(?:#[^\n]*\n\s*)?(\d+)\s+(\d+)\s+255(?:\r\n|[\n ])/u);
 assert(m,'Independent MuPDF grayscale PGM unavailable.');
 const w=Number(m[1]),h=Number(m[2]),offset=m[0].length;
 assert(Math.abs(w-pixel(210))<=2&&Math.abs(h-pixel(297))<=2&&data.length===offset+w*h,'MuPDF raster could not be registered to A4 at '+frameDpi+' dpi.');
 rmSync(file);
 return {w,h,g:(x,y)=>x<0||x>=w||y<0||y>=h?255:data[offset+y*w+x]};
}
function writeManualControls(file,boxes){
 const pt=m=>+(m*72/25.4).toFixed(6), point=(x,y)=>pt(x)+' '+pt(297-y), pdf=[];
 const cmds=['0.2 G',pt(nominalStrokeMm)+' w','1 J 1 j'];
 for(const {shape,x,y,w,h,r} of boxes){
   if(shape==='missing')continue;
   if(shape==='square'){
     cmds.push(point(x,y+h)+' '+pt(w)+' '+pt(h)+' re S');continue;
   }
   const k=.552284749831;
   const v=(...pairs)=>pairs.map(([x,y])=>point(x,y)).join(' ');
   cmds.push(v([x+r,y])+' m',v([x+w-r,y])+' l',
     shape==='bevel'?v([x+w,y+r])+' l':v([x+w-r+k*r,y],[x+w,y+r-k*r],[x+w,y+r])+' c',
     v([x+w,y+h-r])+' l',
     shape==='bevel'?v([x+w-r,y+h])+' l':v([x+w,y+h-r+k*r],[x+w-r+k*r,y+h],[x+w-r,y+h])+' c',
     v([x+r,y+h])+' l',
     shape==='bevel'?v([x,y+h-r])+' l':v([x+r-k*r,y+h],[x,y+h-r+k*r],[x,y+h-r])+' c',
     v([x,y+r])+' l',
     shape==='bevel'?v([x+r,y])+' l':v([x,y+r-k*r],[x+r-k*r,y],[x+r,y])+' c','h S');
 }
 const stream=cmds.join('\n')+'\n';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pt(210)+' '+pt(297)+'] /Resources << >> /Contents 4 0 R >>',
  '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream'];
 pdf.push('%PDF-1.4\n');let length=pdf[0].length;const starts=[];
 for(const [i,value]of objects.entries()){
   starts.push(length);const entry=(i+1)+' 0 obj\n'+value+'\nendobj\n';pdf.push(entry);length+=Buffer.byteLength(entry);
 }
 pdf.push('xref\n0 5\n0000000000 65535 f \n'+starts.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+length+'\n%%EOF\n');
 writeFileSync(file,pdf.join(''));
}
function register(g,at,lo,hi,swap){
 const search=pixel(edgeWindowMm),profile=[];
 for(let k=at-search;k<=at+search;k++){
   let hard=0,mass=0;
   for(let j=lo;j<hi;j++){
     const value=swap?g(k,j):g(j,k);
     if(value<darkness)hard++;
     mass+=coverage(value);
   }
   profile.push({k,s:hard/(hi-lo),ink:mass/(hi-lo)});
 }
 let strongest=0;for(const [i,x]of profile.entries())if(x.s>profile[strongest].s)strongest=i;
 const best=profile[strongest].s;
 if(best<.82)return {qualified:false,support:best};
 let l=strongest,r=strongest;
 while(l>0&&profile[l-1].s>=.70)l--;
 while(r+1<profile.length&&profile[r+1].s>=.70)r++;
 if(l===0||r+1===profile.length)return {qualified:false,support:best,reason:'edge straddled registration window'};
 // Add only contiguous antialias edge samples to the luminance centroid.
 while(l>0&&profile[l-1].ink>.035)l--;
 while(r+1<profile.length&&profile[r+1].ink>.035)r++;
 const support=profile.slice(l,r+1),mass=support.reduce((sum,p)=>sum+p.ink,0);
 if(l===0||r+1===profile.length||mass<=0)return {qualified:false,support:best,reason:'stroke centroid unavailable'};
 return {qualified:true,at:support.reduce((sum,p)=>sum+p.k*p.ink,0)/mass,thickness:mass,support:best};
}
function bilinear(g,x,y){
 const a=Math.floor(x),b=Math.floor(y),fx=x-a,fy=y-b;
 return (1-fy)*((1-fx)*g(a,b)+fx*g(a+1,b))+fy*((1-fx)*g(a,b+1)+fx*g(a+1,b+1));
}
function probeCorner(g,c,dx,dy,expectedMm,half){
 const expected=expectedMm*frameScale;
 const local=(x,y)=>g(Math.round(c.x+dx*x),Math.round(c.y+dy*y))<darkness;
 const pad=Math.ceil(half+pixel(.13)),max=Math.ceil(expected*1.65+pad),len=max+pad+1;
 const dark=new Uint8Array(len*len),seen=new Uint8Array(len*len);
 const id=(x,y)=>(y+pad)*len+x+pad,xy=i=>[i%len-pad,Math.floor(i/len)-pad];
 for(let y=-pad;y<=max;y++)for(let x=-pad;x<=max;x++)dark[id(x,y)]=Number(local(x,y));
 const inner=Math.max(pixel(.084),Math.floor(expected*.16));
 let nominalInk=0;
 for(let y=-inner;y<=inner;y++)for(let x=-inner;x<=inner;x++){
   if(x*x+y*y<=inner*inner&&local(x,y))nominalInk++;
 }
 const start=Math.round(expected*1.52),stack=[];
 for(let y=-pad+1;y<=pad-1;y++){const i=id(start,y);if(dark[i]){stack.push(i);seen[i]=1;}}
 let meets=false;
 for(let z=0;z<stack.length;z++){
   const [x,y]=xy(stack[z]);
   if(y===start&&Math.abs(x)<pad)meets=true;
   for(let by=-1;by<=1;by++)for(let bx=-1;bx<=1;bx++){
     const xx=x+bx,yy=y+by;if(xx< -pad||xx>max||yy< -pad||yy>max)continue;
     const j=id(xx,yy);if(dark[j]&&!seen[j]){seen[j]=1;stack.push(j);}
   }
 }
 // At each fractional abscissa, integrate the full physical stroke rather than
 // quantizing its outer edge or adding a global half-stroke to diagonal slopes.
 const xs=[.17,.29,.43,.58,.73,.95,1.15,1.33].map(x=>x*expected);
 function sample(u,swap){
   const layers=[];let peak=-1;
   for(let v=-pad;v<=Math.ceil(expected+pad);v++){
     const x=swap?v:u,y=swap?u:v;
     const ink=coverage(bilinear(g,c.x+dx*x,c.y+dy*y));
     if(peak<0||ink>layers[peak].ink)peak=layers.length;
     layers.push({v,ink});
   }
   if(layers[peak].ink<.55)return null;
   let l=peak,r=peak;while(l>0&&layers[l-1].ink>.035)l--;while(r+1<layers.length&&layers[r+1].ink>.035)r++;
   if(l===0||r+1===layers.length)return null;
   const ink=layers.slice(l,r+1),mass=ink.reduce((sum,x)=>sum+x.ink,0);
   return ink.reduce((sum,x)=>sum+x.ink*x.v,0)/mass;
 }
 const arms=[false,true].map(swap=>xs.map(u=>sample(u,swap)));
 const complete=arms.every(ys=>ys.every(Number.isFinite));
 // Same physical bend threshold as at 600 dpi; radius search is unchanged.
 // The registered true stroke center needs no former outer-edge/half-width allowance.
 const fitLimitMm=Math.max(2.2*oldPixelMm,.10*expectedMm),
   bendLimitMm=Math.max(1.1*oldPixelMm,.055*expectedMm),tangentLimitMm=fitLimitMm/2;
 let fit=null,bends=null,tangents=null;
 if(complete){
   for(let i=0;i<=248;i++){
     const rb=expected*(.69+i*.0025);
     const model=xs.map(x=>x>=rb?0:rb-Math.sqrt(rb*rb-(x-rb)**2));
     const residuals=arms.flatMap(ys=>model.map((y,j)=>Math.abs(y-ys[j])));
     const maxResidual=Math.max(...residuals);
     if(!fit||maxResidual<fit.maxResidual)fit={r:rb,maxResidual,mean:residuals.reduce((a,b)=>a+b,0)/residuals.length};
   }
   bends=arms.map(ys=>{
     const xa=xs[0],xb=xs[4],ya=ys[0],yb=ys[4];
     return Math.max(...xs.slice(1,4).map((x,i)=>ya+(yb-ya)*(x-xa)/(xb-xa)-ys[i+1]));
   });
   // Final sample lies past the allowed fitted radius, on both straight tangents.
   tangents=arms.map(ys=>Math.abs(ys.at(-1)));
 }
 const qualified=nominalInk===0&&meets&&!!fit&&fit.maxResidual/frameScale<=fitLimitMm&&
  bends.every(b=>b/frameScale>=bendLimitMm)&&tangents.every(t=>t/frameScale<=tangentLimitMm);
 return {qualified,nominalInk,connected:meets,componentPixels:stack.length,expectedRadiusMm:expectedMm,testedInsetMm:toMM(inner),
  curveFit:fit?{radiusMm:toMM(fit.r),maxResidualMm:toMM(fit.maxResidual),limitMm:fitLimitMm}:null,
  bendsMm:bends?.map(toMM)??null,bendLimitMm,tangentsMm:tangents?.map(toMM)??null,tangentLimitMm,
  centerSamplesMm:arms.map(ys=>ys.map(y=>y===null?null:toMM(y)))};
}
function inspectFrame(r,b,round){
 const target={x:pixel(b.x),y:pixel(b.y),r:pixel(b.x+b.w),b:pixel(b.y+b.h)};
 const centralX=[pixel(b.x+.19*b.w),pixel(b.x+.81*b.w)];
 const centralY=[pixel(b.y+.2*b.h),pixel(b.y+.8*b.h)];
 const g=r.g;
 const edges={top:register(g,target.y,...centralX,false),bottom:register(g,target.b,...centralX,false),
  left:register(g,target.x,...centralY,true),right:register(g,target.r,...centralY,true)};
 const registered=Object.values(edges).every(e=>e.qualified);
 const coords=[
  ['top-left',edges.left.at??target.x,edges.top.at??target.y,1,1],
  ['top-right',edges.right.at??target.r,edges.top.at??target.y,-1,1],
  ['bottom-left',edges.left.at??target.x,edges.bottom.at??target.b,1,-1],
  ['bottom-right',edges.right.at??target.r,edges.bottom.at??target.b,-1,-1]
 ];
 const corners=registered?Object.fromEntries(coords.map(([name,x,y,dx,dy])=>[
   name,probeCorner(g,{x,y},dx,dy,round,Math.max(1,Object.values(edges).reduce((s,e)=>s+e.thickness,0)/8))
 ])):{};
 return {qualified:registered&&Object.values(corners).every(x=>x.qualified),
  registered,edged:Object.fromEntries(Object.entries(edges).map(([key,e])=>[key,e.qualified?
    {qualified:true,atMm:toMM(e.at),support:Math.round(e.support*1000)/1000,thicknessMm:toMM(e.thickness)}:e])),
  corners,coords};
}
function crop(r,coords,path,round){
 const dim=pixel(Math.max(3.0,round*1.9)),tile=dim*2+1,gap=12,w=tile*2+gap,h=tile*2+gap,raw=Buffer.alloc((w+1)*h,255);
 for(let y=0;y<h;y++)raw[y*(w+1)]=0;
 for(const [i,[,cx,cy]]of coords.entries())for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
   const a=(i%2)*(tile+gap), b=Math.floor(i/2)*(tile+gap);
   raw[(y+b)*(w+1)+x+a+1]=r.g(Math.round(cx)+x-dim,Math.round(cy)+y-dim);
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;
 function chunk(name,body){
   const payload=Buffer.concat([Buffer.from(name),body]),out=Buffer.alloc(payload.length+8);
   let q=0xffffffff;
   for(const n of payload){q^=n;for(let i=0;i<8;i++)q=q&1?0xedb88320^(q>>>1):q>>>1;}
   out.writeUInt32BE(body.length);payload.copy(out,4);out.writeUInt32BE((q^0xffffffff)>>>0,out.length-4);return out;
 }
 writeFileSync(path,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
   chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
}
function frameDiagnostics(cases,tmp,engine){
 const shapes=['round','square','missing','bevel'],phases=[[.125,.625],[.375,.875],[.625,.125],[.875,.375]];
 const controls=shapes.flatMap((shape,j)=>phases.map(([dx,dy],i)=>({
  shape,phase:i,dx,dy,x:(pixel(14+46*i)+dx)/frameScale,y:(pixel(15+28*j)+dy)/frameScale,w:32,h:18,r:1.4
 })));
 const controlPath=join(tmp,'geometry-controls.pdf');writeManualControls(controlPath,controls);
 const samples=[], calibration=[], files=[], traces=[];
 let fault;
 try{
   const r=gray(controlPath,1,join(tmp,'control.pgm'));
   for(const c of controls){
     const measured=inspectFrame(r,c,c.r),{coords,...obs}=measured;
     calibration.push({shape:c.shape,phase:c.phase,subpixelPhase:[c.dx,c.dy],expected:c.shape==='round',...obs});
     const file=join(dir,engine+'-control-corner-'+c.shape+'-'+c.phase+'.png');
     crop(r,coords,file,c.r);files.push(file);
   }
   assert(calibration.every(c=>c.qualified===c.expected&&
     (c.shape==='missing'?!c.registered:c.registered)&&
     (c.shape!=='round'||Object.values(c.corners).every(x=>Math.abs(x.curveFit.radiusMm-1.4)<=.075))),
     'MuPDF translated physical controls failed: '+JSON.stringify(calibration.filter(c=>c.qualified!==c.expected||
       (c.shape==='missing'?c.registered:!c.registered)||(c.shape==='round'&&Object.values(c.corners).some(x=>Math.abs((x.curveFit?.radiusMm??0)-1.4)>.075)))
       .map(x=>[x.shape,x.phase,x.registered,x.qualified])));
   for(const [sample,pdf,proof] of cases)for(const page of proof.pages){
     const r=gray(pdf,page.number,join(tmp,sample+'-'+page.number+'.pgm'));
     const marks=page.columns.flat();
     try{
       const svg=join(tmp,sample+'-vector-'+page.number+'.svg');
       run('pdftocairo',['-f',String(page.number),'-l',String(page.number),'-svg',pdf,svg]);
       const v=readFileSync(svg,'utf8'), count=[...v.matchAll(/<path[^>]+>/gu)]
         .filter(x=>/fill\s*:\s*none/.test(x[0])&&/stroke-width/.test(x[0])&&/\bC\s*[-\d]/.test(x[0])).length;
       traces.push({sample,page:page.number,oldPopplerInlineCurveCount:count,notAGate:true});
     }catch(e){traces.push({sample,page:page.number,notice:'Optional old syntax diagnostic unavailable'});}
     for(const [i,item]of marks.entries()){
       const b=Object.fromEntries(Object.entries(item.box).map(([k,x])=>[k,x/1000]));
       const round=Math.min(Math.max(item.round/1000,.005*Math.min(b.w,b.h)),.15*Math.min(b.w,b.h));
       const {coords,...obs}=inspectFrame(r,b,round);
       samples.push({sample,page:page.number,column:item.column,question:item.number,boxMm:b,declaredRadiusMm:round,...obs});
       if(!obs.qualified||i===0||i===marks.length-1){
         const file=join(dir,engine+'-'+sample+'-corner-p'+page.number+'-q'+item.number+'.png');
         crop(r,coords,file,round);files.push(file);
       }
     }
   }
   const rejected=samples.filter(x=>!x.qualified);
   assert.equal(rejected.length,0,'Actual Writer physical rounded frames unproved: '+JSON.stringify(rejected.map(x=>[x.sample,x.page,x.question,x.registered])));
 }catch(e){fault=e;}
 const report={synthetic:true,engine,status:fault?'failed':'geometry-passed',dpi:frameDpi,darknessThreshold:darkness,nominalStrokeMm,
  registrationWindowMm:edgeWindowMm,straightCoverage:.82,controlProof:calibration,writerFrames:samples,oldSVGCounts:traces,
  cornerCropOrder:['top-left','top-right','bottom-left','bottom-right'],diagnostic:fault?.message??null};
 writeFileSync(join(dir,engine+'-geometry.json'),JSON.stringify(report,null,2)+'\n');
 if(!fault)for(const file of files)rmSync(file,{force:true});
 if(fault)throw fault;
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
   const shortPdf=render(shortDoc,tmp,profile);
   try{validateLayout(shortPdf,shortProof);}catch(e){shortFailure=e;console.error('Diagnóstico curto:',e.message);}
   const pdf=render(docx,tmp,profile);validateLayout(pdf,proof);
   if(shortFailure)throw shortFailure;
   frameDiagnostics([['short',shortPdf,shortProof],['near-fit',pdf,proof]],tmp,engine);
   console.log(engine+': every short and near-fit Writer frame passed the calibrated physical raster oracle');
   validateAnswerRaster(pdf,proof,tmp);
   console.log(engine+': Writer answer lines physically distinct');
   run('pdftoppm',['-png','-r','114',pdf,join(dir,engine+'-writer-raster')]);
   const edit=join(tmp,'edit.docx');run('python3',['-c',xpath,docx,edit,'edit']);
   const edited=render(edit,tmp,profile);
   assert.match(run('pdftotext',[edited,'-']),/Veja atentamente a questão descrita/u);
   validateLayout(edited,proof);
   console.log(engine+': edited native body reopened and retained layout');
   const over=join(tmp,'false-fit.docx');run('python3',['-c',xpath,docx,over,'over']);
   const tooTall=render(over,tmp,profile);
   assert.throws(()=>validateLayout(tooTall,proof),'Oversized edit must be rejected, not silently rendered as the same plan.');
   console.log(engine+': oversized native edit rejected as evidence of original layout');
 }finally{rmSync(tmp,{recursive:true,force:true});}
});
