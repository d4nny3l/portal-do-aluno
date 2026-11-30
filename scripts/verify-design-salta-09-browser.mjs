import {chromium,webkit} from 'playwright';
import {inflateSync} from 'node:zlib';
import {readFileSync,writeFileSync,mkdirSync,statSync,realpathSync} from 'node:fs';import {resolve,extname,relative,sep} from 'node:path';import {createRequire} from 'node:module';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
import {CASES,modelFor} from '../corretor/v2/scan-safe/validation/optical-corpus.mjs';
const out='design-salta-09-evidence';mkdirSync(out,{recursive:true});const roots={before:resolve(process.env.SALTA_BASE_DIR),after:process.cwd()},mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8'),sha=x=>createHash('sha256').update(x).digest('hex');
// Serve only archived/versioned files from the exact E1 baseline and candidate.
const tracked=ref=>new Set(execFileSync('git',['ls-tree','-r','--name-only','-z',ref],{encoding:'utf8'}).split('\0').filter(Boolean));
const allowed={before:tracked('92c812cf0ee5b1836674da80e12e05ab1253c818'),after:tracked('HEAD')};
const canonicalRoots=Object.fromEntries(Object.entries(roots).map(([v,root])=>[v,realpathSync(root)]));
const staticResponse=(u,method)=>{
 if(method!=='GET'&&method!=='HEAD')throw Error('unexpected static method '+method);
 const [,v,...parts]=decodeURIComponent(u.pathname).split('/');
 if(!Object.hasOwn(canonicalRoots,v))return {status:404,body:'not found'};
 if(parts.some(p=>p==='..'||p==='.'||p.includes('\\')||p.includes('\0')))throw Error('invalid static path');
 const root=canonicalRoots[v];let p=resolve(root,parts.join('/'));
 if(p!==root&&!p.startsWith(root+sep))throw Error('static path outside variant root');
 try{if(statSync(p).isDirectory())p=resolve(p,'index.html');}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return {status:404,body:'not found'};throw e;}
 const name=relative(root,p).split(sep).join('/');
 if(!allowed[v].has(name))return {status:404,body:'not found'};
 const real=realpathSync(p);
 if(!real.startsWith(root+sep)||real!==p||!statSync(real).isFile())throw Error('invalid static file '+name);
 const body=readFileSync(real);
 return {status:200,contentType:mime[extname(real)]||'application/octet-stream',...(method==='HEAD'?{headers:{'content-length':String(body.length)},body:''}:{body})};
};
// A reserved synthetic HTTPS origin reproduces production-mode initialization.
// localhost deliberately activates the legacy assessment-bank homologation flow.
const origin='https://salta-e1.test';
const report={head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),synthetic:true,productionRequests:0,blockedExternalRequests:0,cases:[],comparisons:[],failures:[],limitations:['No real login, student data or physical camera. Existing OMR workflow independently tests 100 Chromium cycles and complete WebKit. Camera geometry snapshots use test-only presentation states; no fake capture or grade accepted as optical success.','Library empty/no-grants fixture; persistence/authorized selection covered by existing embedded library workflow. Existing batch/economy/mobile PDF workflows retained.','WebKit cannot generate page.pdf; print style and exported native PDF are compared. Axe inconclusives and unchanged pre-existing findings are reported, not full WCAG certification.']};
const sizes=[[320,568],[390,844],[768,1024],[1280,800],[1440,900],[1920,1080]].flatMap(([w,h])=>[[w,h],[h,w]]);const model=modelFor(CASES.find(c=>c.id==='moderate-A'));
const props=['display','position','boxSizing','width','height','minWidth','minHeight','maxWidth','maxHeight','aspectRatio','objectFit','objectPosition','transform','left','right','top','bottom','padding','borderWidth','borderRadius','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','color','backgroundColor','backgroundImage','boxShadow','zIndex','pointerEvents','visibility','overflow','opacity','stroke','fill'];
// Keep every original raw bounding rectangle and computed style. ClientRects
// distinguish nonexistent CSS boxes from real boxes whose area happens to be zero.
const geometry=async p=>p.evaluate(properties=>{const stage=document.querySelector('#cameraStage'),sr=stage.getBoundingClientRect();const els=[stage,...stage.querySelectorAll('*')];const relativeRect=r=>[r.x-sr.x,r.y-sr.y,r.width,r.height].map(x=>Math.round(x*1000)/1000);return els.map(e=>{const cs=getComputedStyle(e),r=e.getBoundingClientRect(),clientRects=Array.from(e.getClientRects(),relativeRect);return {id:e.id||e.tagName,hidden:e.hidden??null,rect:relativeRect(r),rawRect:[r.x,r.y,r.width,r.height],clientRects,styles:Object.fromEntries(properties.map(k=>[k,cs[k]]))}})},props);
const comparableGeometry=rows=>rows.map(({rawRect,rect,clientRects,...state})=>({...state,clientRects,rect:clientRects.length?rect:[null,null,rect[2],rect[3]]}));
// Counterexamples: absent-box origin is undefined, but zero-size real boxes,
// visibility, hidden/display, dimensions and every original style remain exact.
const geometryCounterexamples=()=>{
 const row={id:'test',hidden:false,rect:[1,2,0,0],rawRect:[1,2,0,0],clientRects:[],styles:{display:'none',visibility:'visible',color:'rgb(0, 0, 0)'}};
 const compare=(a,b)=>assert.deepEqual(comparableGeometry([a]),comparableGeometry([b]));
 compare(row,{...row,rect:[8,9,0,0],rawRect:[8,9,0,0]});
 for(const other of [{...row,hidden:true},{...row,styles:{...row.styles,visibility:'hidden'}},{...row,styles:{...row.styles,display:'block'}},{...row,styles:{...row.styles,color:'red'}},{...row,rect:[1,2,1,0]},{...row,clientRects:[[1,2,0,0]]}])assert.throws(()=>compare(row,other));
 const zero={...row,clientRects:[[1,2,0,0]]};assert.throws(()=>compare(zero,{...zero,rect:[1,3,0,0],clientRects:[[1,3,0,0]]}));
 const visible={...row,rect:[1,2,30,40],clientRects:[[1,2,30,40]],styles:{...row.styles,display:'block'}};
 for(const changed of [[2,2,30,40],[1,2,31,40],[1,2,30,41]])assert.throws(()=>compare(visible,{...visible,rect:changed,clientRects:[changed]}));
 return 11;
};
report.geometryCounterexamples=geometryCounterexamples();
const fixturePresentation=async(p,state)=>{await p.evaluate(s=>{const stage=document.querySelector('#cameraStage'),v=document.querySelector('#video'),c=document.querySelector('#cameraPreview'),grade=document.querySelector('#cameraGrade');stage.hidden=false;stage.classList.toggle('canvas-preview',s==='canvas');c.hidden=s!=='canvas';c.width=1000;c.height=1500;const ctx=c.getContext('2d');ctx.fillStyle='#253343';ctx.fillRect(0,0,1000,1500);ctx.fillStyle='white';ctx.fillRect(120,100,760,1075);grade.hidden=false;document.querySelector('#cameraGradeValue').textContent='1,00';document.querySelector('#cameraStableStatus').hidden=false;},state);return geometry(p)};
const fileHash=f=>sha(readFileSync(f));
// Decode PNG samples without a canvas/color conversion or compression equality.
function decodeScreenshot(png){
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a','PNG signature');
 let w,h,channels,ended=false;const chunks=[];
 for(let i=8;i<png.length;){
  assert.ok(i+12<=png.length,'PNG chunk header');const n=png.readUInt32BE(i),kind=png.toString('ascii',i+4,i+8);
  assert.ok(i+12+n<=png.length,'PNG chunk bounds');const data=png.subarray(i+8,i+8+n);i+=12+n;
  if(kind==='IHDR'){assert.equal(n,13);assert.equal(w,undefined);w=data.readUInt32BE(0);h=data.readUInt32BE(4);assert.ok(w>0&&h>0&&w*h<=10000000,'PNG dimensions');assert.equal(data[8],8);assert.ok([2,6].includes(data[9]),'PNG RGB/RGBA');channels=data[9]===2?3:4;assert.deepEqual([...data.subarray(10)],[0,0,0],'PNG compression/filter/interlace');}
  if(kind==='IDAT')chunks.push(data);
  if(kind==='tRNS')throw Error('Unexpected PNG transparency chunk');
  if(kind==='IEND'){assert.equal(n,0);assert.equal(i,png.length);ended=true;break;}
 }
 assert.ok(ended&&w&&h&&channels&&chunks.length,'complete PNG');
 const stride=w*channels,raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*h});assert.equal(raw.length,(stride+1)*h,'PNG scanlines');
 const rgba=Buffer.alloc(w*h*4);let prev=Buffer.alloc(stride),row=Buffer.alloc(stride);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<h;y++){
  const start=y*(stride+1),filter=raw[start];assert.ok(filter<=4,'PNG row filter');
  for(let x=0;x<stride;x++){const a=x>=channels?row[x-channels]:0,b=prev[x],c=x>=channels?prev[x-channels]:0;const v=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);row[x]=(raw[start+1+x]+v)&255;}
  for(let x=0;x<w;x++){const i=x*channels,j=(y*w+x)*4;rgba[j]=row[i];rgba[j+1]=row[i+1];rgba[j+2]=row[i+2];rgba[j+3]=channels===4?row[i+3]:255;}
  [prev,row]=[row,prev];
 }
 return {w,h,rgba};
}
function pixelDifference(a,b,map){
 const result={dimensions:[[a.w,a.h],[b.w,b.h]],rgbaHashes:[sha(a.rgba),sha(b.rgba)],equal:false,differentPixels:null,bbox:null,maxDelta:null};
 if(a.w!==b.w||a.h!==b.h)return result;
 let count=0,max=0,x0=a.w,y0=a.h,x1=-1,y1=-1;
 const image=map?Buffer.alloc(a.w*a.h*3):null;
 for(let j=0;j<a.rgba.length;j+=4){
  let delta=0;for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(a.rgba[j+c]-b.rgba[j+c]));
  if(!delta)continue;const i=j/4,x=i%a.w,y=Math.floor(i/a.w);count++;max=Math.max(max,delta);x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  if(image)image.fill(255,i*3,i*3+3);
 }
 if(count&&image){writeFileSync(map,Buffer.concat([Buffer.from('P6\n'+a.w+' '+a.h+'\n255\n'),image]));result.map=map;}
 // Half-open bounding box; difference map includes every changed pixel.
 return {...result,equal:count===0,differentPixels:count,bbox:count?[x0,y0,x1+1,y1+1]:null,maxDelta:max};
}
const comparePng=(a,b,map)=>{
 const x=readFileSync(a),y=readFileSync(b),pngHashes=[sha(x),sha(y)];
 return {files:[a,b],pngHashes,pngEqual:pngHashes[0]===pngHashes[1],...pixelDifference(decodeScreenshot(x),decodeScreenshot(y),map)};
};
const pixelCounterexamples=()=>{
 // Independent 2x5 PNG fixtures exercise all five filters in RGB and RGBA.
 const fixtures=[
 ['iVBORw0KGgoAAAANSUhEUgAAAAIAAAAFCAIAAADg0arLAAAAJ0lEQVR4nGMQNItuWHqK0a94Rn5+PpMtGDA3T10Rdi2MBcjMz7cFANEXC8SIjk8+AAAAAElFTkSuQmCC','11365bff80a5caff4e7398ffbde207ff8bb0d5fffa1f44ffc8ed12ff375c81ff052a4fff7499beff'],
 ['iVBORw0KGgoAAAANSUhEUgAAAAIAAAAFCAYAAABvsz2cAAAALUlEQVR4nGMQNItuWHrqvQijX/GMvVOAgMkWCpibp67Y9fJlZiYLiDdliq0tAJPmEaEMoepmAAAAAElFTkSuQmCC','11365b80a5caef144e7398bde2072c518bb0d5fa1f44698ec8ed12375c81a6cb052a4f7499bee308']];
 for(const [png,expected] of fixtures){const d=decodeScreenshot(Buffer.from(png,'base64'));assert.deepEqual([d.w,d.h],[2,5]);assert.equal(d.rgba.toString('hex'),expected);}
 const a={w:2,h:1,rgba:Buffer.from([1,2,3,255,4,5,6,255])};
 assert.equal(pixelDifference(a,a).equal,true);
 for(let c=0;c<4;c++){const b={...a,rgba:Buffer.from(a.rgba)};b.rgba[4+c]--;const d=pixelDifference(a,b);assert.equal(d.equal,false);assert.equal(d.differentPixels,1);assert.equal(d.maxDelta,1);assert.deepEqual(d.bbox,[1,0,2,1]);}
 assert.equal(pixelDifference(a,{...a,w:1,h:2}).equal,false);return 8;
};
report.pixelCounterexamples=pixelCounterexamples();
const compareCapture=(base,left,right)=>comparePng(base+'-'+left+'.png',base+'-'+right+'.png',base+'-diff-'+left+'-'+right+'.ppm');
const requirePixels=(metric,label)=>{assert.equal(metric.equal,true,label+' '+JSON.stringify(metric));};
const recordPixelGate=(metric,label)=>{if(!metric.equal)report.failures.push(label+' '+JSON.stringify(metric));};
// Test-only fixture alignment: preserve the unmodified screenshot and geometry,
// then translate the relative-positioned stage rigidly to an integer CSS pixel
// origin. No resize, style overrides of descendants, tolerance, or pixel masking.
const settle=async p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
// All four resolved offsets must account exactly for the measured translation.
// Only then restore the stage offsets for the intra-case comparison. The
// baseline/candidate comparison still compares every original offset.
const offsets=styles=>Object.fromEntries(['left','right','top','bottom'].map(k=>[k,styles[k]]));
const px=value=>{assert.match(value,/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/,'resolved pixel offset');return Number(value.slice(0,-2));};
const verifyTranslation=(original,aligned,dx,dy)=>{
 const a=original[0],b=aligned[0];assert.equal(a.id,'cameraStage');assert.equal(b.id,a.id);
 assert.deepEqual(b.rawRect,[a.rawRect[0]+dx,a.rawRect[1]+dy,a.rawRect[2],a.rawRect[3]],'exact stage displacement');
 const before=offsets(a.styles),after=offsets(b.styles),expected={left:dx,right:-dx,top:dy,bottom:-dy};
 for(const k of Object.keys(expected))assert.equal(px(after[k])-px(before[k]),expected[k]||0,'resolved '+k+' displacement');
 const rigid=comparableGeometry(aligned);rigid[0].styles={...rigid[0].styles,...before};
 assert.deepEqual(rigid,comparableGeometry(original),'rigid fixture translation');
 return {before,after,expected,displacement:[dx,dy]};
};
const translationCounterexamples=()=>{
 const row={id:'cameraStage',hidden:false,rect:[0,0,254,150],rawRect:[33,417.59375,254,150],clientRects:[[0,0,254,150]],styles:{left:'0px',right:'0px',top:'0px',bottom:'0px',position:'relative'}};
 const child={...row,id:'child',rect:[2,3,0,0],rawRect:[35,420.59375,0,0],clientRects:[[2,3,0,0]]};
 const aligned={...row,rawRect:[33,418,254,150],styles:{...row.styles,top:'0.40625px',bottom:'-0.40625px'}};
 const moved={...child,rawRect:[35,421,0,0]};
 verifyTranslation([row,child],[aligned,moved],0,.40625);
 for(const k of ['left','right','top','bottom'])assert.throws(()=>verifyTranslation([row,child],[{...aligned,styles:{...aligned.styles,[k]:'1px'}},moved],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[{...aligned,rawRect:[33,419,254,150]},moved],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[aligned,{...moved,hidden:true}],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[aligned,{...moved,rect:[2,4,0,0],clientRects:[[2,4,0,0]]}],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[aligned,{...moved,styles:{...moved.styles,left:'1px'}}],0,.40625));
 return 9;
};
report.translationCounterexamples=translationCounterexamples();
// Preserve the real element screenshots; use document-coordinate clipping for
// the strict raster comparison so fixed shell chrome cannot enter by auto-scroll.
// Explicit scroll restoration is required, not a positional tolerance.
const stagePosition=p=>p.evaluate(()=>{const r=document.querySelector('#cameraStage').getBoundingClientRect();return {scroll:[scrollX,scrollY],viewport:[innerWidth,innerHeight],rect:[r.x,r.y,r.width,r.height],documentRect:[r.x+scrollX,r.y+scrollY,r.width,r.height]};});
const restoreScroll=async(p,xy)=>{await p.evaluate(([x,y])=>window.scrollTo({left:x,top:y,behavior:'instant'}),xy);await settle(p);assert.deepEqual((await stagePosition(p)).scroll,xy,'exact scroll restoration');};
const captureDocument=async(p,file,log)=>{
 const saved=await stagePosition(p);log.saved=saved;
 try{
  await restoreScroll(p,[0,0]);const zero=await stagePosition(p);log.before=zero;
  assert.deepEqual(zero.documentRect,saved.documentRect,'document position before capture');assert.deepEqual(zero.viewport,saved.viewport,'viewport before capture');
  const [x,y,width,height]=zero.documentRect;assert.ok([x,y,width,height].every(Number.isInteger)&&width>0&&height>0,'integer document clip');
  // At scroll zero, fixed topbar must not intersect the document clip.
  const overlap=await p.evaluate(([x,y,w,h])=>{const e=document.querySelector('.teacher-shell-topbar');if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.left<x+w&&r.right>x&&r.top<y+h&&r.bottom>y;},zero.documentRect);
  assert.equal(overlap,false,'shell overlaps document clip');
  await p.screenshot({path:file,fullPage:true,clip:{x,y,width,height},animations:'disabled'});log.after=await stagePosition(p);
  const png=readFileSync(file);assert.equal(png.readUInt32BE(16),width,'PNG width');assert.equal(png.readUInt32BE(20),height,'PNG height');return sha(png);
 }finally{await restoreScroll(p,saved.scroll);log.restored=await stagePosition(p);assert.deepEqual(log.restored,saved,'document/viewport/scroll restoration');}
};
// Preserve original composed rasters; differences are only acceptable with exact
// common-condition RGBA, same-source repeatability and full restoration.
const rasterControls=async(p,base,entry,original,placement,rec)=>{
 const card=p.locator('#corrigir'),stage=p.locator('#cameraStage'),saved=await stagePosition(p);
 const parent=await card.evaluate(e=>{const cs=getComputedStyle(e);return {inline:e.getAttribute('style'),background:cs.backgroundColor,backgroundImage:cs.backgroundImage,marginTop:cs.marginTop};});
 const control={parent,saved,captures:{}};entry.control=control;
 const capture=async(name)=>{const log=control.captures[name]={};return captureDocument(p,base+'-'+name+'.png',log);};
 try{
  // First change only the external card surface, without moving the stage.
  await card.evaluate(e=>{e.style.backgroundColor='white';});await settle(p);
  assert.equal(await card.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
  assert.deepEqual(await stagePosition(p),saved,'backdrop control placement');assert.deepEqual(comparableGeometry(await geometry(p)),comparableGeometry(original),'backdrop control geometry');
  control.whiteHash=await capture('white');
  // Second change only document position, keeping the same white surface.
  // The positive margin moves the whole card rather than modifying the optical subtree.
  const target=1024,delta=target-saved.documentRect[1];assert.ok(delta>=0,'common document origin');
  const initialMargin=px(parent.marginTop)+delta;
  await card.evaluate((e,m)=>{e.style.marginTop=m+'px';},initialMargin);await restoreScroll(p,[0,0]);
  // One measured correction for collapsed adjacent margins, no offset search.
  const measured=await stagePosition(p),residual=target-measured.documentRect[1];
  control.positionCorrection={target,initialMargin,measured,residual,finalMargin:initialMargin+residual};
  if(residual!==0){await card.evaluate((e,m)=>{e.style.marginTop=m+'px';},initialMargin+residual);await restoreScroll(p,[0,0]);}
  const common=await stagePosition(p);control.commonOrigin=common.documentRect;assert.deepEqual(common.documentRect,[saved.documentRect[0],target,saved.documentRect[2],saved.documentRect[3]],'common document position');
  assert.deepEqual(comparableGeometry(await geometry(p)),comparableGeometry(original),'common position geometry');
  control.commonSurface=await card.evaluate(e=>{const cs=getComputedStyle(e);return {color:cs.backgroundColor,image:cs.backgroundImage};});
  control.commonHash=await capture('common');control.commonRepeatHash=await capture('common-repeat');control.commonRepeatDiff=compareCapture(base,'common','common-repeat');recordPixelGate(control.commonRepeatDiff,base+' common same-source repeat');
  if(rec.width===390&&rec.height===844){
   const accent=p.locator('.camera-grade-accent'),inline=await accent.getAttribute('style');
   try{await accent.evaluate(e=>{e.style.background='red';});await settle(p);control.mutationHash=await capture('mutation');control.mutationDiff=compareCapture(base,'common','mutation');assert.equal(control.mutationDiff.equal,false,'visible overlay mutation must change RGBA');assert.ok(control.mutationDiff.differentPixels>0,'mutation changes pixels at equal dimensions');}
   finally{await accent.evaluate((e,v)=>{if(v===null)e.removeAttribute('style');else e.setAttribute('style',v);},inline);await settle(p);}
   control.mutationRestoredHash=await capture('mutation-restored');control.mutationRestoredDiff=compareCapture(base,'common','mutation-restored');requirePixels(control.mutationRestoredDiff,'overlay mutation restoration');
  }
 }finally{
  await card.evaluate((e,v)=>{if(v===null)e.removeAttribute('style');else e.setAttribute('style',v);},parent.inline);await restoreScroll(p,saved.scroll);
  assert.equal(await card.getAttribute('style'),parent.inline,'external surface restoration');assert.deepEqual(await stagePosition(p),saved,'control placement restoration');assert.deepEqual(comparableGeometry(await geometry(p)),comparableGeometry(original),'control geometry restoration');
  control.restoredHash=await capture('control-restored');control.restoredDiff=compareCapture(base,'aligned','control-restored');requirePixels(control.restoredDiff,'original composition restored exactly');
 }
};
const opticalRaster=async(p,prefix,state,rec)=>{
 const stage=p.locator('#cameraStage');await stage.scrollIntoViewIfNeeded();await settle(p);
 const base=out+'/'+prefix+'-'+state,raw=base+'-raw.png',aligned=base+'-aligned.png',repeat=base+'-repeat.png';
 const initial=await stagePosition(p),entry={initial,captures:{}};rec.raster??={};rec.raster[state]=entry;
 await stage.screenshot({path:raw,animations:'disabled'});entry.rawHash=fileHash(raw);entry.rawAfter=await stagePosition(p);await restoreScroll(p,initial.scroll);assert.deepEqual(await stagePosition(p),initial,'raw capture restoration');
 const original=await geometry(p);
 const placement=await stage.evaluate(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,position:cs.position,top:cs.top,left:cs.left,bottom:cs.bottom,right:cs.right,inline:e.getAttribute('style'),dpr:devicePixelRatio,scroll:[scrollX,scrollY]};});
 entry.placement=placement;
 assert.equal(placement.position,'relative');assert.equal(placement.top,'0px');assert.equal(placement.left,'0px');assert.equal(placement.bottom,'0px');assert.equal(placement.right,'0px');assert.equal(placement.dpr,1);
 try{
  const dx=Math.round(placement.x)-placement.x,dy=Math.round(placement.y)-placement.y;entry.requestedDisplacement=[dx,dy];await stage.evaluate((e,xy)=>{e.style.left=xy[0]+'px';e.style.top=xy[1]+'px';},[dx,dy]);await restoreScroll(p,placement.scroll);
  const alignedGeometry=await geometry(p);entry.alignedGeometry=alignedGeometry;
  const alignedRect=alignedGeometry[0].rawRect;entry.alignedRect=alignedRect;
  assert.equal(alignedRect[0]%1,0,'aligned x phase');assert.equal(alignedRect[1]%1,0,'aligned y phase');
  entry.resolvedOffsets={before:offsets(original[0].styles),after:offsets(alignedGeometry[0].styles)};
  entry.translation=verifyTranslation(original,alignedGeometry,dx,dy);
  const alignedPosition=await stagePosition(p);entry.legacyBefore=alignedPosition;
  const legacy=base+'-element-aligned.png';await stage.screenshot({path:legacy,animations:'disabled'});entry.legacyHash=fileHash(legacy);entry.legacyAfter=await stagePosition(p);await restoreScroll(p,alignedPosition.scroll);assert.deepEqual(await stagePosition(p),alignedPosition,'element capture restoration');
  entry.alignedHash=await captureDocument(p,aligned,entry.captures.aligned={});
  entry.repeatHash=await captureDocument(p,repeat,entry.captures.repeat={});entry.repeatDiff=compareCapture(base,'aligned','repeat');recordPixelGate(entry.repeatDiff,base+' same-case raster repeat');
  try{await rasterControls(p,base,entry,alignedGeometry,placement,rec);}catch(e){report.failures.push(prefix+' '+state+' raster diagnostic '+String(e.stack||e));}
  return entry.alignedHash;
 }finally{
  await stage.evaluate((e,inline)=>{if(inline===null)e.removeAttribute('style');else e.setAttribute('style',inline);},placement.inline);await restoreScroll(p,placement.scroll);
  const restored=await geometry(p);entry.restoredOffsets=offsets(restored[0].styles);entry.restoredPosition=await stagePosition(p);
  assert.equal(await stage.getAttribute('style'),placement.inline,'inline restoration');assert.deepEqual(comparableGeometry(restored),comparableGeometry(original),'fixture restoration');assert.deepEqual(restored[0].rawRect,original[0].rawRect,'stage position restoration');assert.deepEqual(entry.restoredPosition,initial,'stage document/viewport/scroll restoration');
 }
};
const getDownload=async(p,id,file)=>{const [dl]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.locator(id).click()]);assert.equal(await dl.failure(),null);await dl.saveAs(file);return fileHash(file)};
// Preflight first, then residual dimensions (Chromium first), then full matrix.
const phaseFor=([w,h])=>w===390&&h===844?'preflight':(w===320&&h===568)||(w===900&&h===1440)?'residual':'matrix';
report.preflight=[];report.preflightPairs=[];report.rasterDiagnostics=[];report.residual=[];
const caseName=r=>r.engine+'-'+r.width+'x'+r.height+'-'+r.variant;
const pairCache=new Map();
function rasterPair(b,a,state){
 const key=a.engine+'-'+a.width+'x'+a.height+'-'+state;
 if(pairCache.has(key))return pairCache.get(key);
 const x=b.raster?.[state],y=a.raster?.[state],diag={engine:a.engine,width:a.width,height:a.height,state,beforeOrigin:x?.control?.commonOrigin,afterOrigin:y?.control?.commonOrigin,beforeCorrection:x?.control?.positionCorrection,afterCorrection:y?.control?.positionCorrection,metrics:{},errors:[]};
 const hashes={raw:'rawHash','element-aligned':'legacyHash',aligned:'alignedHash',repeat:'repeatHash',white:'whiteHash',common:'commonHash','common-repeat':'commonRepeatHash','control-restored':'restoredHash'};
 for(const [name,hash] of Object.entries(hashes)){
  const control=['white','common','common-repeat','control-restored'].includes(name),u=control?x?.control?.[hash]:x?.[hash],v=control?y?.control?.[hash]:y?.[hash];
  if(!u||!v){diag.errors.push('missing '+name);continue;}
  try{const m=comparePng(out+'/'+caseName(b)+'-'+state+'-'+name+'.png',out+'/'+caseName(a)+'-'+state+'-'+name+'.png',out+'/'+key+'-pair-diff-'+name+'.ppm');assert.deepEqual(m.pngHashes,[u,v],'recorded raster hashes');diag.metrics[name]=m;}
  catch(e){diag.errors.push(name+' '+String(e.message));}
 }
 // Preserve original hash-equality fields; decoded RGBA is the strict gate.
 diag.rawEqual=diag.metrics.raw?.pngEqual===true;diag.elementAlignedEqual=diag.metrics['element-aligned']?.pngEqual===true;diag.documentEqual=diag.metrics.aligned?.pngEqual===true;diag.whiteEqual=diag.metrics.white?.pngEqual===true;diag.commonEqual=diag.metrics.common?.pngEqual===true;diag.commonRgbaEqual=diag.metrics.common?.equal===true;
 try{assert.ok(x?.control?.commonOrigin&&y?.control?.commonOrigin,'common origin missing');assert.deepEqual(x.control.commonOrigin,y.control.commonOrigin,'cross-variant common origin');assert.equal(x.control.commonOrigin[1],1024);
  assert.deepEqual(x.control.commonSurface,y.control.commonSurface,'common external surface');assert.equal(x.control.commonSurface.color,'rgb(255, 255, 255)');
  for(const entry of [x,y]){
   for(const name of ['common','common-repeat']){const cap=entry.control.captures[name];assert.deepEqual(cap.before.scroll,[0,0]);assert.deepEqual(cap.before.documentRect,entry.control.commonOrigin);assert.deepEqual(cap.restored,cap.saved);}
   for(const m of [entry.repeatDiff,entry.control.commonRepeatDiff,entry.control.restoredDiff])assert.equal(m?.equal,true,'missing or failed repeat/restoration');
   if(a.width===390&&a.height===844){assert.ok(entry.control.mutationDiff?.differentPixels>0,'missing mutation proof');assert.equal(entry.control.mutationRestoredDiff?.equal,true,'mutation restoration');}
  }
  assert.equal(diag.commonRgbaEqual,true,'common RGBA differs');assert.equal(diag.metrics['common-repeat']?.equal,true,'common repeat pair differs');
 }catch(e){diag.errors.push(String(e.message));}
 diag.pass=diag.errors.length===0;pairCache.set(key,diag);report.rasterDiagnostics.push(diag);
 const summary=Object.fromEntries(Object.entries(diag.metrics).map(([k,m])=>[k,{pixels:m.differentPixels,bbox:m.bbox,maxDelta:m.maxDelta,dimensions:m.dimensions,pngEqual:m.pngEqual,pngHashes:m.pngHashes,rgbaHashes:m.rgbaHashes}]));
 console.log('E1 raster pair',key,diag.pass?'PASS':'FAIL',JSON.stringify({beforeOrigin:diag.beforeOrigin,afterOrigin:diag.afterOrigin,beforeCorrection:diag.beforeCorrection,afterCorrection:diag.afterCorrection,metrics:summary,errors:diag.errors}));
 return diag;
}
const assertRasterPair=(b,a,name)=>{const d=rasterPair(b,a,name.replace(/Raster$/,''));assert.equal(d.pass,true,name+' common-condition gate '+JSON.stringify(d.errors));};
try{for(const phase of ['preflight','residual','matrix']){for(const engine of [chromium,webkit]){const phaseSizes=sizes.filter(size=>phaseFor(size)===phase);if(!phaseSizes.length)continue;const browser=await engine.launch();try{for(const [width,height] of phaseSizes){for(const variant of ['before','after']){
 const prefix=engine.name()+'-'+width+'x'+height+'-'+variant,rec={engine:engine.name(),width,height,variant,states:[],errors:[],requests:[],proofs:{}};report.cases.push(rec);
 const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});const inFlight=new Set();const handleRoute=async route=>{try{const req=route.request(),u=new URL(req.url());// Blob URLs resolve inside the browser, never through HTTP or a local file.
 if(u.protocol==='blob:'&&u.origin===origin)return await route.continue();if(u.protocol==='https:'&&u.origin===origin)return await route.fulfill(staticResponse(u,req.method()));if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){rec.requests.push({method:req.method(),path:u.pathname});const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'content-type'};if(req.method()==='OPTIONS')return await route.fulfill({status:204,headers});if(req.method()!=='GET'){rec.errors.push('unexpected write '+u.pathname);return await route.abort();}const data=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-e1-only'}:u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-e1-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{grants:[]};return await route.fulfill({json:data,headers});}report.blockedExternalRequests++;rec.errors.push('external request '+u.origin);return await route.abort();}catch(e){rec.errors.push('interception failure: '+String(e.stack||e));try{await route.abort();}catch(abortError){rec.errors.push('interception abort failure: '+String(abortError));}}};await c.route('**/*',route=>{const task=handleRoute(route);inFlight.add(task);void task.finally(()=>inFlight.delete(task));return task;});
 const p=await c.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>rec.errors.push(e.message));
 const vis=sel=>p.locator(sel).first().waitFor({state:'visible'}),click=sel=>p.locator(sel).first().click();const tab=async id=>{const l=p.locator('[data-view="'+id+'"]');await l.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await l.click();await vis('#'+id+'.active');assert.equal(await l.getAttribute('aria-current'),'page');};
 const shot=async(name,audit=true)=>{await p.evaluate(()=>document.fonts.ready);const metrics=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,nav:[...document.querySelectorAll('.module-nav button')].map(x=>({text:x.textContent,view:x.dataset.view,current:x.getAttribute('aria-current'),w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height}))}));const state={name,metrics,overflow:metrics.scroll>metrics.width+1};if(audit){await p.addScriptTag({content:axe});state.axe=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {violations:r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),incomplete:r.incomplete.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}})}await p.screenshot({path:out+'/'+prefix+'-'+name+'.png',fullPage:true,animations:'disabled'});rec.states.push(state);if(variant==='after'&&state.overflow)report.failures.push(prefix+' '+name+' overflow');};
 try{
  await p.goto(origin+'/'+variant+'/plataforma/corretor-v2.html');await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));await vis('#savedAssessments');await vis('#assessmentTitle');
  assert.deepEqual(await p.locator('.module-nav button').evaluateAll(a=>a.map(e=>[e.dataset.view,e.textContent])),[['criar','Criar avaliação'],['corrigir','Corrigir cartões'],['cartoes','Cartão-resposta']]);assert.equal(await p.locator('#count').getAttribute('max'),'150');assert.deepEqual(await p.locator('#type option').allTextContents(),['A-D','A-E','C-E','CDU']);
  await p.locator('[data-view="criar"]').focus();await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.view),'corrigir');await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.view),'cartoes');await p.keyboard.press('Enter');await vis('#cartoes.active');await tab('criar');
  await shot('editor');await p.locator('#assessmentTitle').fill('Avaliação sintética E1');await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');await p.locator('#assessmentDate').fill('2026-11-30');await p.locator('#count').fill('5');await p.locator('#sectionLabel').fill('Bloco sintético');await click('#add');await vis('#sectionManager .section-item');await click('#identitySettings summary');await vis('#identityMode');await click('#headerSettings summary');await vis('#headerPreview svg');await shot('editor-config');
  await click('#generate');await vis('#preview svg');await vis('#cartoes.active');rec.proofs.svgDom=sha(await p.locator('#preview').innerHTML());await shot('preview');
  await p.locator('#cartoes details.export-options summary').nth(0).click();
  await p.locator('#cartoes details.export-options summary').nth(1).click();
  if(width===1440&&height===900){
   const files={svg:'#download',json:'#downloadJson',png:'#downloadPng',jpg:'#downloadJpg',pdf:'#printCard'};
   for(const [ext,id] of Object.entries(files)){const file=out+'/'+prefix+'-export.'+ext;rec.proofs[ext]=await getDownload(p,id,file);if(ext==='pdf'){execFileSync('pdftoppm',['-r','100','-png','-singlefile',file,out+'/'+prefix+'-export-pdf']);rec.proofs.pdfRaster=fileHash(out+'/'+prefix+'-export-pdf.png');}}
   await p.emulateMedia({media:'print'});try{rec.proofs.print=await p.locator('#preview svg').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {w:r.width,h:r.height,viewBox:e.getAttribute('viewBox'),font:s.fontFamily,color:s.color,display:s.display}});if(engine===chromium){await p.pdf({path:out+'/'+prefix+'-print.pdf',printBackground:true,preferCSSPageSize:true});execFileSync('pdftoppm',['-r','100','-png','-singlefile',out+'/'+prefix+'-print.pdf',out+'/'+prefix+'-print']);rec.proofs.printRaster=fileHash(out+'/'+prefix+'-print.png');}else await p.screenshot({path:out+'/'+prefix+'-print.png',fullPage:true});}finally{await p.emulateMedia({media:'screen'});}
  }
  await tab('corrigir');await shot('correction');rec.proofs.cameraHidden=await geometry(p);
  if((width===390&&height===844)||(width===1440&&height===900)){
   await p.locator('#loadManifest').setInputFiles({name:'modelo-sintetico.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model.manifest))});await p.waitForFunction(()=>document.querySelector('#scanModelStatus').textContent.includes('Modelo importado'));
   await p.locator('#file').setInputFiles(resolve(roots[variant],'corretor/v2/scan-safe/validation/moderate-A.png'));await p.waitForFunction(()=>document.getElementById('status').textContent.includes('Gabarito necessário'));
   await tab('criar');const keyPanel=p.locator('#criar details').filter({has:p.locator('#answerKey')});assert.equal(await keyPanel.count(),1);const summary=keyPanel.locator('summary');assert.equal(await summary.innerText(),'Gabarito para correção manual');await summary.click();await vis('#answerKey');const key=model.template.questions.map(q=>q.number+' A').join('\n');await p.locator('#answerKey').fill(key);assert.equal(await p.locator('#answerKey').inputValue(),key);await shot('manual-key');await tab('corrigir');await p.waitForFunction(()=>document.querySelector('#captureHistory').textContent.includes('nota final'));assert.equal(await p.locator('#photoGrade').innerText(),'Nota 1,00');rec.proofs.photoGrade=await p.locator('#photoGrade').innerText();rec.proofs.scoreData=await p.locator('#scanScore').evaluate(e=>({...e.dataset}));await vis('#canvas');await shot('photo-result');
  }
  // Controlled presentation-only states, distinct from the independent actual OMR harness.
  for(const [name,state] of [['native','video'],['canvas','canvas']]){
   try{rec.proofs[name]=await fixturePresentation(p,state);if(name==='canvas')await p.locator('#cameraStage').screenshot({path:out+'/'+prefix+'-optical-presentation.png',animations:'disabled'});rec.proofs[name+'Raster']=await opticalRaster(p,prefix,name,rec);}
   catch(e){report.failures.push(prefix+' '+name+' '+String(e.stack||e));try{await p.screenshot({path:out+'/'+prefix+'-'+name+'-failure.png',fullPage:true})}catch{}}
  }
  await p.evaluate(()=>{document.querySelector('#cameraStage').hidden=true;});
 }catch(e){report.failures.push(prefix+' '+e.stack);try{await p.screenshot({path:out+'/'+prefix+'-failure.png',fullPage:true})}catch{}}finally{try{await c.close();}catch(e){rec.errors.push('context cleanup '+String(e));}await Promise.allSettled([...inFlight]);if(rec.errors.length)report.failures.push(prefix+' errors '+rec.errors.join('; '));if(phase==='preflight'){const pass=['native','canvas','nativeRaster','canvasRaster','photoGrade','scoreData'].every(n=>n in rec.proofs)&&rec.states.some(x=>x.name==='photo-result')&&!rec.errors.length&&!report.failures.some(x=>x.startsWith(prefix+' ')||x.startsWith(out+'/'+prefix+'-'));report.preflight.push({engine:engine.name(),variant,pass});console.log('E1 preflight',prefix,pass?'PASS':'FAIL');
 if(variant==='after'){const before=report.cases.find(x=>x.engine===rec.engine&&x.width===width&&x.height===height&&x.variant==='before');const pair={engine:rec.engine,width,height,pass:false};report.preflightPairs.push(pair);try{assert.ok(before);for(const state of ['native','canvas'])rasterPair(before,rec,state);for(const name of ['native','canvas','cameraHidden','nativeRaster','canvasRaster','svgDom','photoGrade','scoreData']){assert.ok(name in before.proofs&&name in rec.proofs,'missing preflight '+name);const g=['native','canvas','cameraHidden'].includes(name);if(name.endsWith('Raster'))assertRasterPair(before,rec,name);else assert.deepEqual(g?comparableGeometry(rec.proofs[name]):rec.proofs[name],g?comparableGeometry(before.proofs[name]):before.proofs[name],name);}pair.pass=true;}catch(e){pair.error=String(e.message);report.failures.push(prefix+' preflight pair '+pair.error);}console.log('E1 preflight pair',rec.engine,pair.pass?'PASS':'FAIL');}
 }if(phase==='residual'&&variant==='after'){
  const before=report.cases.find(x=>x.engine===rec.engine&&x.width===width&&x.height===height&&x.variant==='before'),residual={engine:rec.engine,width,height,pass:false,errors:[]};report.residual.push(residual);
  for(const state of ['native','canvas'])try{assert.ok(before);assertRasterPair(before,rec,state+'Raster');}catch(e){residual.errors.push(String(e.message));}
  for(const name of ['native','canvas','cameraHidden','svgDom'])try{assert.ok(before&&name in before.proofs&&name in rec.proofs,'missing '+name);assert.deepEqual(name==='svgDom'?rec.proofs[name]:comparableGeometry(rec.proofs[name]),name==='svgDom'?before.proofs[name]:comparableGeometry(before.proofs[name]),name);}catch(e){residual.errors.push(String(e.message));}
  residual.pass=!residual.errors.length;console.log('E1 residual',prefix,residual.pass?'PASS':'FAIL',JSON.stringify(residual.errors));if(!residual.pass)report.failures.push(prefix+' residual '+JSON.stringify(residual.errors));
 }}
}}}finally{await browser.close();}}}}catch(e){report.failures.push('matrix execution '+String(e.stack||e));}
const targets=s=>(s?.axe?.violations||[]).flatMap(v=>v.targets.map(t=>v.id+' '+JSON.stringify(t)));
for(const a of report.cases.filter(x=>x.variant==='after')){
 const b=report.cases.find(x=>x.variant==='before'&&x.engine===a.engine&&x.width===a.width&&x.height===a.height),cmp={engine:a.engine,width:a.width,height:a.height,proofs:[],priorViolations:0,candidateViolations:0};report.comparisons.push(cmp);
 if(!b){report.failures.push('missing baseline '+a.engine+' '+a.width+'x'+a.height);continue;}
 for(const state of ['native','canvas'])rasterPair(b,a,state);
 for(const s of a.states){const old=b?.states.find(x=>x.name===s.name),prior=new Set(targets(old));cmp.priorViolations+=targets(old).length;cmp.candidateViolations+=targets(s).length;for(const x of targets(s))if(!prior.has(x))report.failures.push(a.engine+' '+a.width+'x'+a.height+' '+s.name+' new axe '+x);}
 const required=['svgDom','cameraHidden','native','canvas','nativeRaster','canvasRaster'];
 const photo=(a.width===390&&a.height===844)||(a.width===1440&&a.height===900);
 if(photo)required.push('photoGrade','scoreData');
 if(a.width===1440&&a.height===900){required.push('svg','json','png','jpg','pdfRaster','print');if(a.engine==='chromium')required.push('printRaster');}
 const requiredStates=['editor','editor-config','preview','correction',...(photo?['manual-key','photo-result']:[])];
 for(const v of [a,b])for(const name of requiredStates)if(!v.states.some(x=>x.name===name&&x.axe))report.failures.push(v.engine+' '+v.width+'x'+v.height+' '+v.variant+' missing state/axe '+name);
 for(const name of ['svgDom','cameraHidden','native','canvas','photoGrade','scoreData','svg','json','png','jpg','pdfRaster','print','printRaster','nativeRaster','canvasRaster'])if(required.includes(name)||name in b.proofs||name in a.proofs){try{assert.ok(name in a.proofs&&name in b.proofs,'missing proof '+name);const geometryProof=['cameraHidden','native','canvas'].includes(name);if(name.endsWith('Raster'))assertRasterPair(b,a,name);else assert.deepEqual(geometryProof?comparableGeometry(a.proofs[name]):a.proofs[name],geometryProof?comparableGeometry(b.proofs[name]):b.proofs[name],name);cmp.proofs.push(name);}catch(e){report.failures.push(a.engine+' '+a.width+'x'+a.height+' '+name+' mismatch '+String(e.message).slice(0,600));}}
 if(!required.every(n=>cmp.proofs.includes(n)))report.failures.push('missing optical/preview proof '+a.engine+' '+a.width+'x'+a.height);
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));console.log('COR-VIS-01 cases',report.cases.length,'pairs',report.comparisons.length,'failures',report.failures.length);assert.equal(report.cases.length,48);assert.equal(report.comparisons.length,24);console.log('E1 residual summary',JSON.stringify(report.residual));for(const failure of report.failures)console.error('E1 failure:',failure);assert.equal(report.preflight.length,4);assert.equal(report.preflightPairs.length,2);assert.equal(report.residual.length,4);assert.ok(report.residual.every(x=>x.pass),'residual cases failed');assert.equal(report.rasterDiagnostics.length,48);assert.ok(report.rasterDiagnostics.every(x=>x.pass),'common-condition raster failed');assert.ok(report.preflight.every(x=>x.pass),'preflight failed');assert.ok(report.preflightPairs.every(x=>x.pass),'preflight pair failed');assert.equal(report.cases.filter(x=>x.proofs.photoGrade==='Nota 1,00'&&x.states.some(y=>y.name==='photo-result')).length,8);assert.equal(report.productionRequests,0);assert.equal(report.blockedExternalRequests,0);assert.deepEqual(report.failures,[]);
