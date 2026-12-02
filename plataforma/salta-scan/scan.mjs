import { scannerAccess } from './channel.mjs';
import { box, pdf, baseName, encode } from './export.mjs';
import { frame, validCorners, decide, render, inspect } from './image-core.mjs';

const $=id=>document.getElementById(id);
const show=(id,visible)=>{$(id).hidden=!visible;};
const v=$('video'), preview=$('preview'), overlay=$('overlay'), cropOverlay=$('preview-corners');
const MAX_PAGES=30, MAX_FILE=20*1024*1024, MAX_SESSION=100*1024*1024, MAX_PIXEL_COUNT=24e6, MAX_SIDE=2200;
const raster=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const msg=s=>{$('notice').textContent=s;};
const pages=[]; let access=false, closeAccess, generation=0, operation=0, selected=0, replacing=null, serial=0, dirty=false, busy=false,
  stream=null, cameraGeneration=0, timers=new Set(), worker, taskId=0, tasks=new Map(), prepared=null, renderingPreview=false, mediaUrls=new Set();
const candidate=()=>pages[selected];
let selectionEpoch=0;
function selectPage(ix){selected=ix;selectionEpoch++;}
const stale=()=>new DOMException('Sessão encerrada.','AbortError');
const assertCurrent=(g,o)=>{if(!access || generation!==g || (o!==undefined&&operation!==o))throw stale();};
const count=()=>pages.reduce((n,p)=>n+p.blob.size,0);
const composition=()=>JSON.stringify(pages.map(p=>[p.id,p.revision]));
let previousConsent='', delivered=new Set(), previewTick=0, stable=0, previousCorners=null, latched=false, dropped=0, loopTimer;
const cornerFields=frame.map((p,i)=>{
  const field=document.createElement('fieldset'), legend=document.createElement('legend'),
    names=['Superior esquerdo','Superior direito','Inferior direito','Inferior esquerdo'];
  legend.textContent=names[i];field.append(legend);$('corners').append(field);
  return p.map((n,j)=>{
    const lbl=document.createElement('label'), input=document.createElement('input');
    lbl.textContent=j?'Posição vertical':'Posição horizontal';Object.assign(input,{type:'range',min:'0',max:'1000',step:'1',value:String(n*1000)});
    lbl.append(input);field.append(lbl);input.addEventListener('input',drawCrop);return input;
  });
});
function dirtyNotice(e){if(dirty){e.preventDefault();e.returnValue='';}}
function recalc(){
  dirty=pages.some(p=>!delivered.has(p.id+':'+p.revision)) && previousConsent!==composition();
  if(dirty)addEventListener('beforeunload',dirtyNotice);
  else removeEventListener('beforeunload',dirtyNotice);
}
function releaseUrls(){
  for(const u of mediaUrls)URL.revokeObjectURL(u);
  mediaUrls.clear();
  for(const t of timers)clearTimeout(t);
  timers.clear();
}
function discard(){
  generation++; operation++; busy=false;$('editor').removeAttribute('aria-busy'); renderingPreview=false; replacing=null; selectPage(0); previewTick++;
  stopCamera(); stopWorker(); releaseUrls();
  pages.length=0; delivered.clear(); previousConsent=''; recalc(); invalidExport();
  $('files').value=''; $('name').value='SALTA Scan'; $('original').checked=false;
  $('crop').open=false; $('automatic').checked=false;
  for(const cv of [preview,overlay,cropOverlay])cv.width=cv.height=1;
  update(); msg('');
}
function revoked(){
  access=false; discard(); show('editor',false); show('access',true);show('lease',false);
  $('access').textContent='Sessão encerrada. Abra novamente pela SALTA.';
}
function stopWorker(){
  worker?.terminate(); worker=null;
  for(const {reject,timer} of tasks.values()){clearTimeout(timer);reject(stale());}
  tasks.clear();
}
function run(task,image,options){
  if(!globalThis.Worker) return Promise.resolve((task==='inspect'?inspect:render)(image,options));
  if(!worker) {
    try {worker=new Worker(new URL('./image-worker.mjs',import.meta.url),{type:'module'});}
    catch {return Promise.resolve((task==='inspect'?inspect:render)(image,options));}
    worker.onmessage=({data})=>{
      const t=tasks.get(data.id);if(!t)return;
      tasks.delete(data.id);clearTimeout(t.timer);
      if(data.failed)t.reject(new Error('Não foi possível processar a página.'));else t.resolve(data.result);
    };
    worker.onerror=()=>stopWorker();
  }
  if(tasks.size>=2) return Promise.reject(new Error('O processamento atual ainda não terminou.'));
  const id=++taskId;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{tasks.delete(id);reject(new Error('O processamento excedeu o tempo limite.'));stopWorker();},20000);
    tasks.set(id,{resolve,reject,timer}); worker.postMessage({id,task,image,options},[image.data.buffer]);
  });
}
function rgba(cv){const {data,width,height}=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,cv.width,cv.height);return {data,width,height};}
function scaling(width,height,max){
  const s=Math.min(1,max/Math.max(width,height));
  return [Math.max(1,Math.round(width*s)),Math.max(1,Math.round(height*s))];
}
async function readDimensions(blob){
  const bytes=new Uint8Array(await blob.slice(0,512*1024).arrayBuffer()), dv=new DataView(bytes.buffer);
  const png=bytes.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>n===bytes[i])&&dv.getUint32(12)===0x49484452;
  if(png)return [dv.getUint32(16),dv.getUint32(20),'image/png',1];
  if(bytes[0]!==255||bytes[1]!==216)return [];
  let i=2,orientation=1;
  while(i+8<bytes.length){
    if(bytes[i++]!==255)return [];
    while(bytes[i]===255)i++;
    if(i+2>=bytes.length)return [];
    const code=bytes[i++], length=dv.getUint16(i);
    if(code===0xe1&&length>=16&&i+length<=bytes.length){
      const t=i+8,little=dv.getUint16(t)===0x4949;
      if(dv.getUint32(i+2)===0x45786966 && dv.getUint16(t+2,little)===42){
        const ifd=t+dv.getUint32(t+4,little);
        if(ifd>=t+8&&ifd+2<i+length){
          const n=Math.min(dv.getUint16(ifd,little),48);
          for(let j=0;j<n;j++){const e=ifd+2+j*12;if(e+12>i+length)break;
            if(dv.getUint16(e,little)===0x112&&dv.getUint16(e+2,little)===3){orientation=dv.getUint16(e+8,little);break;}}
        }
      }
    }
    if(code>=0xc0&&code<=0xcf&&![0xc4,0xc8,0xcc].includes(code)&&i+7<bytes.length)
      return [dv.getUint16(i+5),dv.getUint16(i+3),'image/jpeg',orientation];
    if(length<2||code===0xda)break;
    i+=length;
  }
  return [];
}
async function decoded(blob,max,g){
  const [w,h,type,orientation]=await readDimensions(blob);
  assertCurrent(g);
  if (!type||w<8||h<8||w*h>MAX_PIXEL_COUNT) throw new Error('Use uma foto JPG ou PNG até 24 megapixels.');
  let bitmap, url, img;
  try{
    if(globalThis.createImageBitmap){
      const flip=orientation>=5&&orientation<=8;
      const [resizeWidth,resizeHeight]=scaling(flip?h:w,flip?w:h,max);
      // Let the decoder avoid materializing the large bitmap where these options are supported.
      // PNG may carry embedded orientation; avoid forcing its aspect ratio.
      const opts=type==='image/jpeg'?{resizeWidth,resizeHeight,resizeQuality:'high'}:{};
      try {bitmap=await createImageBitmap(blob,{imageOrientation:'from-image',...opts});}catch{/* Safari fallback */}
    }
    assertCurrent(g);
    if(!bitmap){
      url=URL.createObjectURL(blob);mediaUrls.add(url);
      img=new Image(); img.src=url; await img.decode(); assertCurrent(g);
    }
    const source=bitmap||img;const [sw,sh]=scaling(source.width,source.height,max);
    const cv=raster(sw,sh),ctx=cv.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,sw,sh);ctx.drawImage(source,0,0,sw,sh);
    return cv;
  } finally{
    bitmap?.close();
    if(url){URL.revokeObjectURL(url);mediaUrls.delete(url);}
  }
}
function write(cv,im){
  cv.width=im.w;cv.height=im.h;
  cv.getContext('2d').putImageData(new ImageData(im.data,im.w,im.h),0,0);
}
async function suggest(blob,g){
  const canvas=await decoded(blob,320,g);
  try{return await run('inspect',rgba(canvas));}finally{canvas.width=canvas.height=1;}
}
async function makePage(blob,g,corners=null){
  if(blob.size>MAX_FILE)throw new Error('A foto excede 20 MB.');
  const canvas=await decoded(blob,84,g);
  let thumb;
  try{thumb=rgba(canvas);}finally{canvas.width=canvas.height=1;}
  assertCurrent(g);
  return {id:++serial,blob,revision:0,thumb,corners:validCorners(corners)?corners:null,rotation:0,filter:'original',brightness:0,contrast:0};
}
function addPage(p,replacement){
  if(replacement!==null&&replacement!==replacing)throw stale();
  const ix=replacement===null?pages.length:pages.findIndex(x=>x.id===replacement.id&&x.revision===replacement.revision);
  if(ix<0)throw stale();
  if((replacement===null&&pages.length>=MAX_PAGES)||count()+p.blob.size-(pages[ix]?.blob.size||0)>MAX_SESSION)
    throw new Error('Limite da sessão: 30 páginas e 100 MB de imagens.');
  if(replacement===null)pages.push(p); else pages[ix]=p;
  selectPage(ix); replacing=null; changed(true);
}
function invalidExport(){prepared=null;show('download',false);show('share',false);$('bytes').value='';show('export-proof',false);$('export-pages').replaceChildren();}
function changed(rebuild=false){
  invalidExport();recalc(); if(rebuild)update(); else requestPreview();
}
function update(){
  const p=candidate(), countEl=$('count'), list=$('pages'), focusKey=document.activeElement?.dataset?.page;
  countEl.textContent=pages.length?'('+pages.length+')':'';
  list.replaceChildren();
  pages.forEach((q,i)=>{
    const li=document.createElement('li'), button=document.createElement('button'), cv=raster(q.thumb.width,q.thumb.height);
    cv.setAttribute('aria-hidden','true');
    cv.getContext('2d').putImageData(new ImageData(q.thumb.data,q.thumb.width,q.thumb.height),0,0);
    button.type='button';button.dataset.page=String(q.id);button.append(cv,document.createTextNode(String(i+1)));
    button.setAttribute('aria-pressed',String(q===p));button.setAttribute('aria-label','Selecionar página '+(i+1));
    button.onclick=()=>{if(i!==selected){selectPage(i);changed(true);}};
    li.append(button);list.append(li);if(button.dataset.page===focusKey)button.focus();
  });
  $('previous').disabled=selected===0;$('next').disabled=selected>=pages.length-1;
  show('page',!!p);show('export',!!p);show('cancel-replace',replacing!==null);
  if(!p){preview.width=preview.height=1;return;}
  for(const k of ['filter','brightness','contrast'])$(k).value=k==='filter'?p[k]:Math.round(p[k]*100);
  setCorners(p.corners||frame); formatControls(); requestPreview();
}
function requestPreview(){
  previewTick++;
  if (renderingPreview || !access || !candidate() || busy) return;
  void paintPage();
}
async function paintPage(){
  if(renderingPreview || !candidate() || busy)return;
  renderingPreview=true;
  const g=generation,tick=previewTick, p=candidate(), original=$('original').checked||$('crop').open;
  let cv;
  try{
    cv=await decoded(p.blob,740,g);
    const result=original?{data:rgba(cv).data,w:cv.width,h:cv.height}:await run('render',rgba(cv),{...settings(p),maxSide:740});
    assertCurrent(g);
    if(tick===previewTick){write(preview,result);drawCrop();}
  }catch(e){if(e.name!=='AbortError'&&g===generation)msg(e.message);}
  finally{
    if(cv)cv.width=cv.height=1;
    if(g===generation){renderingPreview=false;if(tick!==previewTick)requestPreview();}
  }
}
function settings({corners,rotation,filter,brightness,contrast}){return {corners,rotation,filter,brightness,contrast};}
function setCorners(p){cornerFields.forEach((arr,i)=>arr.forEach((el,j)=>{el.value=String(Math.round(p[i][j]*1000));}));}
function readCorners(){return cornerFields.map(arr=>arr.map(el=>Number(el.value)/1000));}
function drawPoly(cv,corners,w,h){
  cv.width=w||1;cv.height=h||1;if(!corners)return;
  const ctx=cv.getContext('2d');ctx.beginPath();
  corners.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));ctx.closePath();
  ctx.lineWidth=Math.max(2,w/250);ctx.strokeStyle='#5ef3d0';ctx.stroke();
}
function drawCrop(){
  show('preview-corners',$('crop').open);
  if($('crop').open)drawPoly(cropOverlay,readCorners(),preview.width,preview.height);
}
function prepareTask(doing){
  if(!access||busy)return;
  busy=true;$('editor').setAttribute('aria-busy','true');const g=generation,o=++operation;
  void (async()=>{
    try{while(renderingPreview&&g===generation)await delay(30);assertCurrent(g,o);await doing(g,o);}
    catch(e){if(e.name!=='AbortError'&&g===generation)msg(e.message||'Não foi possível concluir a operação.');}
    finally{if(g===generation&&o===operation){busy=false;$('editor').removeAttribute('aria-busy');requestPreview();}}
  })();
}
function resetQuality(){stable=0;previousCorners=null;latched=false;dropped=0;drawPoly(overlay,null,1,1);}
function stopTracks(s){s?.getTracks().forEach(t=>t.stop());}
function stopCamera(){
  ++cameraGeneration;clearTimeout(loopTimer);stopTracks(stream);stream=null;v.pause();v.srcObject=null;
  $('camera').textContent='Abrir câmera';$('camera').disabled=false;show('camera-view',false);show('torch',false);$('torch').setAttribute('aria-pressed','false'); resetQuality();
}
async function startCamera(){
  if(stream){stopCamera();return;}
  if(!navigator.mediaDevices?.getUserMedia){msg('Câmera indisponível. Importe fotos JPG ou PNG.');return;}
  const g=generation,k=++cameraGeneration;let opened;
  $('camera').disabled=true;
  try{
    opened=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}},audio:false});
    if(!access||g!==generation||k!==cameraGeneration||document.hidden){stopTracks(opened);return;}
    stream=opened;const track=opened.getVideoTracks()[0];track?.addEventListener('ended',()=>{if(stream===opened)stopCamera();},{once:true});
    v.srcObject=opened;v.muted=true;show('camera-view',true);await v.play();
    if(g!==generation||k!==cameraGeneration)return;
    $('camera').textContent='Fechar câmera';show('torch',track?.getCapabilities?.().torch===true);msg('');
    void qualityLoop(k,g);
  }catch{stopTracks(opened);if(g===generation&&k===cameraGeneration){stopCamera();msg('Não consegui acessar a câmera. Confira a permissão ou importe fotos.');}}
  finally{if(k===cameraGeneration)$('camera').disabled=false;}
}
function captureImage(max){
  if(v.readyState<2||!v.videoWidth||!v.videoHeight)throw new Error('A câmera ainda não está pronta.');
  const [w,h]=scaling(v.videoWidth,v.videoHeight,max),cv=raster(w,h);
  cv.getContext('2d',{willReadFrequently:true}).drawImage(v,0,0,w,h);return cv;
}
async function qualityLoop(k,g){
  if(!stream||k!==cameraGeneration||g!==generation)return;
  let cv;
  try{
    if(!busy&&!renderingPreview&&!tasks.size&&v.readyState>=2){
      cv=captureImage(320);
      const result=await run('inspect',rgba(cv));
      if(k!==cameraGeneration||g!==generation||!stream)return;
      const d=decide(result,previousCorners,stable);
      if($('quality').textContent!==d.hint)$('quality').textContent=d.hint;
      stable=d.stability;previousCorners=result.corners;
      drawPoly(overlay,result.corners,cv.width,cv.height);
      const eligible=result.corners&&result.confidence>=.7;
      if(!eligible){if(++dropped>=5)latched=false;}else dropped=0;
      if($('automatic').checked&&eligible&&!latched&&stable>=5&&replacing===null){latched=true;capture(true);}
    }
  }catch{/* The manual shutter remains available if analysis is unavailable. */}
  finally{
    if(cv)cv.width=cv.height=1;
    if(stream&&k===cameraGeneration&&g===generation)loopTimer=setTimeout(()=>qualityLoop(k,g),250);
  }
}
function capture(auto=false){
  if(!stream||v.readyState<2)return;
  const target=replacing,k=cameraGeneration;
  prepareTask(async(g,o)=>{
    const cv=captureImage(MAX_SIDE);let made;
    try{
      const blob=await encode(cv,'image/png');assertCurrent(g,o);
      const q=await suggest(blob,g);assertCurrent(g,o);
      if(auto&&(!q.corners||q.confidence<.7||decide(q,q.corners,5).stability===0)){
        stable=0;latched=false;return;
      }
      made=await makePage(blob,g,q.confidence>=.7?q.corners:null);
    }finally{cv.width=cv.height=1;}
    assertCurrent(g,o);if(k!==cameraGeneration)return;addPage(made,target);latched=true;msg('Página capturada.');
  });
}
$('camera').onclick=startCamera;
$('capture').onclick=()=>capture(false);
$('automatic').onchange=()=>{stable=0;};
$('torch').onclick=async()=>{
  const t=stream?.getVideoTracks()[0];if(!t?.getCapabilities?.().torch)return;
  const on=$('torch').getAttribute('aria-pressed')!=='true';
  try{await t.applyConstraints({advanced:[{torch:on}]});if(stream?.getVideoTracks()[0]===t)$('torch').setAttribute('aria-pressed',String(on));}
  catch{msg('A luz não está disponível para esta câmera.');}
};
$('files').onchange=e=>{
  const files=Array.from(e.target.files||[]), replacement=replacing;e.target.value='';
  if(!files.length)return;
  prepareTask(async(g,o)=>{
    let added=0, failed=0;
    const requested=replacement!==null?files.slice(0,1):files.slice(0,MAX_PAGES);
    for(const blob of requested){
      assertCurrent(g,o);
      try{
        if(blob.size>MAX_FILE || (replacement===null&&(pages.length>=MAX_PAGES||count()+blob.size>MAX_SESSION)))throw new Error();
        const q=await suggest(blob,g); assertCurrent(g,o);
        const p=await makePage(blob,g,q.confidence>=.7?q.corners:null);assertCurrent(g,o);
        addPage(p,replacement);added++;
      }catch(e){if(e.name==='AbortError')throw e;failed++;}
    }
    msg(added+' foto(s) importada(s).'+(failed||requested.length<files.length?' Algumas ficaram fora: use JPG/PNG até 20 MB, 24 MP, 30 páginas e 100 MB por sessão.':''));
  });
};
function edit(fn,{all=false}={}){
  if(!access||busy||!candidate())return;
  for(const p of all?pages:[candidate()]){fn(p);p.revision++;}
  changed();
}
$('filter').onchange=e=>edit(p=>{p.filter=e.target.value;});
for(const name of ['brightness','contrast'])$(name).oninput=e=>edit(p=>{p[name]=Number(e.target.value)/100;});
$('original').onchange=requestPreview;
$('apply-all').onclick=()=>edit(p=>{p.filter=$('filter').value;},{all:true});
$('rotate').onclick=()=>edit(p=>{p.rotation=(p.rotation+1)%4;});
$('crop').ontoggle=requestPreview;
$('apply-crop').onclick=()=>{
  const p=readCorners();if(!validCorners(p)){msg('Os quatro cantos devem formar um quadrilátero válido.');return;}
  edit(q=>{q.corners=p;});$('crop').open=false;$('original').checked=false;requestPreview();msg('Recorte atualizado.');
};
$('full').onclick=()=>{setCorners(frame);edit(p=>{p.corners=null;});drawCrop();msg('Quadro inteiro restaurado.');};
$('detect').onclick=()=>{
  const page=candidate(), focusEpoch=selectionEpoch, revision=page?.revision;
  if(!page)return;
  prepareTask(async(g,o)=>{
    const q=await suggest(page.blob,g);assertCurrent(g,o);
    if(candidate()!==page||page.revision!==revision||selectionEpoch!==focusEpoch||!$('crop').open)return;
    if(q.corners){setCorners(q.corners);drawCrop();msg('Bordas sugeridas. Revise os cantos antes de aplicar.');}
    else msg('Sem bordas confiáveis. Ajuste os cantos manualmente.');
  });
};
$('replace').onclick=()=>{
  if(busy||!candidate())return;replacing={id:candidate().id,revision:candidate().revision};show('cancel-replace',true);
  msg('Substituir página '+(selected+1)+': capture novamente ou importe uma foto.');
};
$('cancel-replace').onclick=()=>{replacing=null;show('cancel-replace',false);msg('Substituição cancelada.');};
$('remove').onclick=()=>{
  if(!access||busy||!candidate())return;
  if(replacing?.id===candidate().id)replacing=null;
  pages.splice(selected,1);selectPage(Math.max(0,Math.min(selected,pages.length-1)));changed(true);msg('Página excluída.');
};
$('duplicate').onclick=()=>{
  if(!access||busy||!candidate())return;
  try{addPage({...candidate(),id:++serial,corners:candidate().corners?.map(p=>p.slice())||null},null);msg('Página duplicada.');}catch(e){msg(e.message);}
};
for(const [id,step] of [['previous',-1],['next',1]])$(id).onclick=()=>{
  const at=selected+step;if(busy||at<0||at>=pages.length)return;
  [pages[selected],pages[at]]=[pages[at],pages[selected]];selectPage(at);delivered.clear();previousConsent='';changed(true);
  msg('Página movida para a posição '+(at+1)+'.');
};
function formatControls(){
  const fmt=$('format').value;
  $('size').disabled=fmt!=='pdf';$('orientation').disabled=fmt!=='pdf';$('compression').disabled=fmt==='png';
}
for(const id of ['format','resolution','compression','size','orientation','name'])$(id).addEventListener('input',()=>{formatControls();invalidExport();});
function exportOptions(){
  return {fmt:$('format').value,size:$('size').value,orientation:$('orientation').value,
    name:baseName($('name').value),max:Number($('resolution').value),quality:Number($('compression').value)};
}
async function renderFile(p,opts,g,o){
  const src=await decoded(p.blob,opts.max,g);let dst;
  try{
    const im=await run('render',rgba(src),{...settings(p),maxSide:opts.max});assertCurrent(g,o);
    dst=raster(im.w,im.h);write(dst,im);const type=opts.fmt==='png'?'image/png':'image/jpeg';
    const [tw,th]=scaling(im.w,im.h,132), thumb=raster(tw,th);
    thumb.getContext('2d').drawImage(dst,0,0,tw,th);
    return {jpeg:await encode(dst,type,opts.quality),width:im.w,height:im.h,thumb};
  }finally{src.width=src.height=1;if(dst)dst.width=dst.height=1;}
}
function finalPreview(files,opts){
  const list=$('export-pages');list.replaceChildren();
  files.forEach(({width,height,thumb},i)=>{
    const li=document.createElement('li'),f=document.createElement('figure'),caption=document.createElement('figcaption');
    const [pw,ph]=opts.fmt==='pdf'?box(opts.size,opts.orientation,width,height):[width,height];
    const [cw,ch]=scaling(pw,ph,130),cv=raster(cw,ch),ratio=Math.min(cw/thumb.width,ch/thumb.height),w=thumb.width*ratio,h=thumb.height*ratio;
    const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cw,ch);ctx.drawImage(thumb,(cw-w)/2,(ch-h)/2,w,h);thumb.width=thumb.height=1;
    cv.setAttribute('role','img');cv.setAttribute('aria-label','Prévia final da página '+(i+1));caption.textContent='Página '+(i+1);
    f.append(cv,caption);li.append(f);list.append(li);
  });
  show('export-proof',true);
}
$('prepare').onclick=()=>prepareTask(async(g,o)=>{
  if(!candidate())return;
  const opts=exportOptions(), snapshot=composition(), currentId=candidate().id, files=[], subset=opts.fmt==='pdf'?[...pages]:[candidate()];
  invalidExport();msg('Preparando arquivo no dispositivo…');
  for(const p of subset){const f=await renderFile(p,opts,g,o);assertCurrent(g,o);files.push(f);}
  if(JSON.stringify(opts)!==JSON.stringify(exportOptions())||snapshot!==composition()||(opts.fmt!=='pdf'&&currentId!==candidate()?.id)){
    msg('Opções alteradas. Calcule o tamanho novamente.');return;
  }
  const payload=opts.fmt==='pdf'?pdf(files,opts.size,opts.orientation):files[0].jpeg;
  const ext=opts.fmt==='jpeg'?'jpg':opts.fmt, filename=opts.name+'.'+ext;
  const file=new File([payload],filename,{type:payload.type});
  prepared={file,snapshot,all:opts.fmt==='pdf',keys:subset.map(p=>p.id+':'+p.revision)};
  finalPreview(files,opts);
  $('bytes').value=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(payload.size/1024)+' KB';
  show('download',true);
  let shareable=false;try{shareable=!!navigator.canShare?.({files:[file]});}catch{/* optional capability */}
  show('share',shareable);msg('Arquivo pronto para baixar.');
});
function exported(what){
  if(!what||what!==prepared)return;
  if(what.all)previousConsent=what.snapshot;
  for(const k of what.keys)delivered.add(k);
  recalc();
}
$('download').onclick=()=>{
  if(!access||!prepared)return;
  const current=prepared,url=URL.createObjectURL(current.file);mediaUrls.add(url);
  const a=document.createElement('a');a.href=url;a.download=current.file.name;document.body.append(a);a.click();a.remove();
  const t=setTimeout(()=>{URL.revokeObjectURL(url);mediaUrls.delete(url);timers.delete(t);},30000);timers.add(t);
  exported(current);msg('Download iniciado. Confira seu navegador.');
};
$('share').onclick=async()=>{
  if(!access||!prepared)return;
  const current=prepared;
  try{if(!navigator.canShare?.({files:[current.file]}))throw new Error();await navigator.share({files:[current.file]});if(access&&current===prepared)exported(current);}
  catch(e){if(access&&e.name!=='AbortError')msg('Compartilhamento indisponível. Use Baixar.');}
};
$('discard').onclick=()=>{if(access&&(!dirty||confirm('Descartar as páginas ainda não exportadas?')))discard();};
$('exit').onclick=()=>{
  if(access&&(!dirty||confirm('Encerrar e descartar as páginas ainda não exportadas?'))){
    closeAccess?.();window.close();
  }
};
// Invalidate in-flight permission as well as any already established stream.
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
addEventListener('pagehide',()=>{if(access)revoked();});
addEventListener('pageshow',e=>{if(e.persisted&&access)revoked();});
const waiting=scannerAccess(close=>{
  closeAccess=close;access=true;show('access',false);show('editor',true);$('camera').focus();
},revoked,verified=>show('lease',!verified));
if(waiting)$('access').textContent='Verificando a abertura pela SALTA…';
