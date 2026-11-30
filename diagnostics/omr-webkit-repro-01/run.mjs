import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,appendFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {createManualFrameProducer} from '../../corretor/v2/scan-safe/tests/official-browser.mjs';
const base='c0bfbcbe1de81a6e70b37800aca3da67e2c11c23', historical='195585572bdcefee809981aada4ee7614b7e023f';
const dir='diagnostics/omr-webkit-repro-01', out=process.env.DIAG_OUT||'tmp/omr-webkit-repro-01';
mkdirSync(out,{recursive:true});
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();
const sha=b=>createHash('sha256').update(b).digest('hex');
const allowed=[dir+'/run.mjs',dir+'/README.md','.github/workflows/diag-omr-webkit-repro-01.yml'].sort();
const tree=rev=>new Map(git('ls-tree','-r',rev).split('\n').map(l=>{const i=l.indexOf('\t');return [l.slice(i+1),l.slice(0,i)];}));
function guard(){
 const a=tree(base),b=tree('HEAD');assert.equal(a.size,470);assert.equal(b.size,473);
 assert.deepEqual([...b.keys()].filter(p=>!a.has(p)).sort(),allowed);
 for(const [p,value] of a)assert.equal(b.get(p),value,p);
 assert.equal(git('diff','--name-only',base,'HEAD').split('\n').sort().join('\n'),allowed.join('\n'));
 assert.equal(git('status','--porcelain','--untracked-files=no'),'');
 return {base,head:git('rev-parse','HEAD'),preserved:a.size,added:allowed};
}
const integrity=guard();
const harness=readFileSync('corretor/v2/scan-safe/tests/official-browser.mjs','utf8');
const start=harness.indexOf('const installFixture=(manual,createManualFrameProducer)=>{');
const end=harness.indexOf("\n   await op('c.addInitScript:L96'",start);
assert.ok(start>=0&&end>start);
const exact=harness.slice(start,end).trim().replace(/^const installFixture=/,'').replace(/;$/,'');
const init='('+exact+')(true,('+createManualFrameProducer.toString()+'));';
const strip=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const historic=strip(execFileSync('git',['show',historical+':plataforma/corretor-v2.html'],{encoding:'utf8'}));
assert.equal(sha(historic),'71efb73c4f78587c9d0b0cf312e754c458a7d89336e5fcd9a058c58fac1219e5');
const official=readFileSync('plataforma/corretor-v2.html','utf8');
const minimal='<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="loading" hidden></div><section id="corrigir" class="module-view"><button id="camera">Abrir câmera</button><div id="cameraStage" hidden><video id="video" playsinline autoplay muted style="display:block;width:324px;height:auto;object-fit:fill"></video></div></section></body></html>';
const pages={'/plataforma/__diag_historical':historic,'/plataforma/__diag_official_stripped':strip(official),'/plataforma/__diag_minimal':minimal};
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const root=process.cwd();
const server=createServer((req,res)=>{try{
 const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(p in pages){res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});return res.end(pages[p]);}
 const f=path.resolve(root,'.'+p);assert.ok(f.startsWith(root+path.sep));
 const body=readFileSync(f); // Read before committing HTTP headers; directories/missing assets return 404.
 res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});res.end(body);
 }catch{if(!res.headersSent){res.writeHead(404);res.end();}else res.destroy();}});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
const {webkit}=await import(process.env.SALTA_PLAYWRIGHT_MODULE);
const report={integrity,synthetic:true,physicalCamera:false,productionRequests:0,harnessSha256:sha(harness),fixtureInitSha256:sha(init),historicalSha256:sha(historic),officialSha256:sha(official),node:process.version,runner:{os:process.platform,arch:process.arch,image:process.env.ImageOS,imageVersion:process.env.ImageVersion},results:[],blocked:[],errors:[]};
const save=()=>writeFileSync(out+'/report.json',JSON.stringify(report,null,2)+'\n');
// REPRO-02: predeclared interleaved blocks, every condition once per block.
const factors={K:{scrollY:0,raf:0},A:{scrollY:0,raf:2},B:{scrollY:78,raf:0},C:{scrollY:78,raf:2}};
const orders=[['K','A','C','B'],['B','C','A','K'],['A','B','K','C']];
const cases=[{id:'O-start',context:'official',actual:true,control:'positive composite lifecycle'},
 ...orders.flatMap((order,i)=>order.map(key=>({id:key+(i+1),block:i+1,condition:key,context:'historical',factors:factors[key]}))),
 {id:'N-stop',context:'historical',negative:true,factors:factors.K,control:'stopped track'},
 {id:'O-end',context:'official',actual:true,control:'positive composite lifecycle'}];
assert.equal(cases.length,15);
report.mission='OMR-WEBKIT-REPRO-02';report.matrix=cases;report.blocks=orders;report.prior={head:'e4ef8c3576ae0d13a3f9e04172321c1421f495cf',runs:[46327663684,46328046670]};
save();
// Runs in the page. Consumer reads native video pixels, not producer pixels.
function installProbe(config){
 const fixture=window.__scanFixture, v=document.getElementById('video'), records=[];
 let stream=null,track=null,frames=0,handle=null,timer=null,active=true,settled=false,playing=false,recorder=null,reader=null,objectUrl=null,probeVideo=null;
 const count=()=>Math.max(frames,v.getVideoPlaybackQuality?.()?.totalVideoFrames??0,v.webkitDecodedFrameCount??0);
 const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,display:s.display,visibility:s.visibility,objectFit:s.objectFit,inViewport:r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth};};
 const pixels=element=>{
  if(element.readyState<2||element.videoWidth!==1000||element.videoHeight!==1500)return null;
  const c=document.createElement('canvas');c.width=1000;c.height=1500;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(element,0,0);
  return [[200,200],[500,200],[800,200],[200,800],[500,800],[800,800]].map(([x,y])=>{const d=ctx.getImageData(x,y,8,8).data,sum=[0,0,0];for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)sum[j]+=d[i+j];return sum.map(n=>Math.round(n/64));});
 };
 const desk=p=>Array.isArray(p)&&p.length===6&&p.every(rgb=>rgb.every((n,i)=>Math.abs(n-[37,51,67][i])<=24));
 let result=null;
 const emit=(event,extra={})=>{
  const t=track||v.srcObject?.getVideoTracks()[0];
  const row={t:performance.now(),event,fixture:fixture.frameEvidence(),video:{readyState:v.readyState,width:v.videoWidth,height:v.videoHeight,paused:v.paused,networkState:v.networkState,count:count(),presented:frames,currentTime:v.currentTime,attached:!!v.srcObject},track:t?{readyState:t.readyState,muted:t.muted,enabled:t.enabled,settings:t.getSettings?.()}:null,layout:{video:rect(v),stage:rect(v.parentElement),producer:rect(fixture.canvasElement()),visibility:document.visibilityState,focus:document.hasFocus(),scrollY,activation:navigator.userActivation?.isActive??null},...extra};
  records.push(row);console.log('DIAG '+JSON.stringify(row));return row;
 };
 const listeners=[];const listen=(target,event,cb)=>{target.addEventListener(event,cb);listeners.push(()=>target.removeEventListener(event,cb));};
 for(const event of ['loadedmetadata','loadeddata','canplay','playing','waiting','stalled','pause','error','resize'])listen(v,event,()=>emit('video:'+event));
 if(v.requestVideoFrameCallback){const cb=()=>{frames++;if(active)handle=v.requestVideoFrameCallback(cb);};handle=v.requestVideoFrameCallback(cb);}
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const get=async()=>{
  emit('getUserMedia:begin');stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});track=stream.getVideoTracks()[0];
  for(const e of ['mute','unmute','ended'])listen(track,e,()=>emit('track:'+e));
  if(config.canvasSize){const c=fixture.canvasElement();c.style.width='100px';c.style.height='150px';}
  emit('getUserMedia:end');
 };
 const waitPaint=async()=>{const n=fixture.frameEvidence().frameRequests;while(active&&fixture.frameEvidence().frameRequests<=n)await sleep(10);emit('first-paint-barrier');};
 const attach=()=>{emit('attach:begin');v.srcObject=stream;emit('attach:end');};
 const play=()=>{emit('play:begin');try{v.play().then(()=>{playing=true;emit('play:resolved');},e=>emit('play:rejected',{error:String(e)}));}catch(e){emit('play:rejected',{error:String(e)});}};
 const trackProbe=async()=>{
  await get();
  // The live stream is never attached to a video here. Try actual frame objects
  // when supported; otherwise record alone and decode the resulting file AFTER track stop.
  if(typeof MediaStreamTrackProcessor==='function'){
   try{
    reader=new MediaStreamTrackProcessor({track}).readable.getReader();
    emit('track-processor:available');
    let n=0;const samples=[];
    while(active&&n<2){const {value,done}=await reader.read();if(done)break;try{n++;samples.push({width:value.displayWidth,height:value.displayHeight,timestamp:value.timestamp});emit('track-processor:frame',{sample:samples.at(-1)});}finally{value.close();}}
    result={status:n>=2?'TRACK_FRAMES':'TRACK_NO_PROGRESS',sink:'MediaStreamTrackProcessor',samples};settled=true;return;
   }catch(e){emit('track-processor:error',{error:String(e)});if(reader){await reader.cancel().catch(()=>{});reader=null;}}
  }else emit('track-processor:unavailable');
  if(typeof MediaRecorder!=='function'){result={status:'INCONCLUSIVE',reason:'no independent track API'};settled=true;return;}
  try{
   const chunks=[];recorder=new MediaRecorder(stream);
   const stopped=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=resolve;recorder.onerror=e=>reject(e.error||Error('recorder error'));});
   recorder.start();emit('recorder:start',{mime:recorder.mimeType});
   await sleep(4000);if(!active)return;
   recorder.stop();await stopped;
   const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type});emit('recorder:stop',{bytes:blob.size,mime:blob.type});
   track.stop();emit('track:stopped-before-file-playback');
   if(!blob.size){result={status:'INCONCLUSIVE',reason:'empty recording'};settled=true;return;}
   probeVideo=document.createElement('video');probeVideo.muted=true;probeVideo.playsInline=true;probeVideo.style.cssText='width:324px;height:auto;display:block';document.body.append(probeVideo);
   objectUrl=URL.createObjectURL(blob);probeVideo.src=objectUrl;
   let n=0,cb=null;const tick=()=>{n++;if(active)cb=probeVideo.requestVideoFrameCallback(tick);};
   if(probeVideo.requestVideoFrameCallback)cb=probeVideo.requestVideoFrameCallback(tick);
   try{await probeVideo.play();while(active){const decoded=Math.max(n,probeVideo.getVideoPlaybackQuality?.()?.totalVideoFrames??0,probeVideo.webkitDecodedFrameCount??0);const p=pixels(probeVideo);if(decoded>=2&&desk(p)){result={status:'RECORDED_TRACK_FRAMES',sink:'MediaRecorder -> stopped track -> file video',decoded,pixels:p,bytes:blob.size};settled=true;break;}if(probeVideo.ended){result={status:'INCONCLUSIVE',reason:'recorded file ended without verified desk progression',decoded,bytes:blob.size};settled=true;break;}await sleep(50);}}finally{if(cb!==null)probeVideo.cancelVideoFrameCallback?.(cb);}
  }catch(e){result={status:'INCONCLUSIVE',reason:String(e)};settled=true;}
 };
 const start=async()=>{
  emit('start');
  if(config.trackOnly){await trackProbe();return;}
  await get();
  if(config.negative)track.stop();
  if(config.order==='paint-attach-play')await waitPaint();
  attach();
  if(config.order==='attach-paint-play')await waitPaint();
  play();
 };
 const prepare=()=>{
  if(!config.actual){document.getElementById('loading').hidden=true;document.body.classList.add('salta-auth-ready');document.querySelectorAll('.module-view').forEach(e=>e.classList.toggle('active',e.id==='corrigir'));document.getElementById('cameraStage').hidden=false;}
  if(config.fit)v.style.objectFit='contain';
  emit('prepared');
 };
 const prepareFactors=async()=>{
  const f=config.factors;if(!f)throw Error('factor condition required');
  const begin=performance.now(),before=scrollY,cycles=[];
  // Use the same single evaluate and same instant scroll API in all four cells.
  window.scrollTo({left:0,top:f.scrollY,behavior:'instant'});
  const afterScroll=performance.now(),positionAfterScroll=scrollY;
  for(let i=0;i<f.raf;i++)await new Promise(resolve=>requestAnimationFrame(t=>{cycles.push({callbackTime:t,observedTime:performance.now(),scrollY});resolve();}));
  const atStart=scrollY;
  emit('factor-preparation',{factor:{requested:f,before,positionAfterScroll,atStart,begin,afterScroll,end:performance.now(),cycles}});
  if(positionAfterScroll!==f.scrollY||atStart!==f.scrollY||cycles.some(c=>c.scrollY!==f.scrollY)){
   result={status:'INCONCLUSIVE',reason:'requested scroll position not attained',expected:f.scrollY,observed:atStart};settled=true;return;
  }
  // Do not introduce a separate evaluate between explicit rAFs and attach/play.
  await start();
 };
 let last=0,first=null;
 const sample=()=>{
  if(settled)return result;
  if(config.trackOnly)return null;
  const n=count();if(n>last&&v.readyState>=2&&v.videoWidth===1000&&v.videoHeight===1500){last=n;let p=null;try{p=pixels(v);}catch(e){emit('pixel:error',{error:String(e)});}
   emit('native-frame',{pixels:p});
   if(desk(p)){if(first===null)first=n;else if(n>first&&(playing||config.actual)&&!v.paused){result={status:'VIDEO_FRAMES',first,advanced:n,pixels:p};settled=true;return result;}}
  }return null;
 };
 timer=setInterval(()=>{if(!settled){emit('sample');sample();}},500);
 window.__diag={prepare,start,prepareFactors,sample,result:()=>result,records,cleanup:async()=>{
  active=false;clearInterval(timer);if(handle!==null)v.cancelVideoFrameCallback?.(handle);
  if(reader)void reader.cancel().catch(()=>{});
  if(recorder?.state==='recording')recorder.stop();
  if(probeVideo){probeVideo.pause();probeVideo.removeAttribute('src');probeVideo.load();probeVideo.remove();}
  if(objectUrl)URL.revokeObjectURL(objectUrl);
  listeners.forEach(f=>f());
  const closed=fixture.cleanup();v.pause();v.srcObject=null;
  return {closed,fixture:fixture.cleanupEvidence(),attached:!!v.srcObject};
 }};
}
const deadline=ms=>new Promise((_,reject)=>setTimeout(()=>reject(Error('operation deadline '+ms)),ms).unref());
const bounded=(promise,ms=30000)=>Promise.race([promise,deadline(ms)]);
async function trial(config){
 const result={...config,events:[],console:[],cleanup:null};report.results.push(result);save();let browser,c,p,closing=false;
 const log=row=>{result.events.push(row);appendFileSync(out+'/events.jsonl',JSON.stringify({case:config.id,...row})+'\n');};
 try{
  browser=await webkit.launch({headless:true,timeout:30000});result.version=browser.version();assert.equal(result.version,'27.2');
  browser.on('disconnected',()=>{if(!closing)result.unexpectedDisconnect=true;});
  c=await browser.newContext({viewport:{width:390,height:844},locale:'pt-BR',serviceWorkers:'block'});c.setDefaultTimeout(15000);c.setDefaultNavigationTimeout(30000);
  await c.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin===origin)return route.continue();
   if(config.actual&&u.origin==='https://salta-stats.dannyel-moises.workers.dev'&&route.request().method()==='GET'){
    const body=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-scan-only'}:u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-scan-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{grants:[]};
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},body:JSON.stringify(body)});
   }
   report.blocked.push({case:config.id,origin:u.origin,method:route.request().method()});return route.abort();
  });
  await c.addInitScript({content:init});p=await c.newPage();
  p.on('console',m=>{const s=m.text();if(s.startsWith('DIAG ')){try{log(JSON.parse(s.slice(5)));}catch(e){result.console.push(String(e));}}else result.console.push(s.slice(0,1000));});
  p.on('pageerror',e=>result.console.push('pageerror: '+e.message));
  const url=origin+'/plataforma/'+(config.actual?'corretor-v2.html':'__diag_'+config.context);
  await p.goto(url);
  if(config.actual){await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));await p.locator('[data-view="corrigir"]').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await p.locator('[data-view="corrigir"]').click();}
  await p.evaluate(installProbe,config);await p.evaluate(()=>window.__diag.prepare());
  if(config.actual){await p.locator('#camera').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
  // Factor cells use identical evaluate initiation, no trusted click differential.
  const started=performance.now();
  if(config.actual)await p.locator('#camera').click();else await p.evaluate(()=>{void window.__diag.prepareFactors().catch(e=>console.error('factor-start: '+String(e)));});
  while(performance.now()-started<30000){
   const q=await bounded(p.evaluate(()=>window.__diag.sample()||window.__diag.result()),3000);
   if(q){result.outcome=q;break;}await new Promise(r=>setTimeout(r,250));
  }
  if(!result.outcome){const nativeMax=Math.max(0,...result.events.map(e=>e.video?.count??0));result.outcome={status:config.trackOnly?'INCONCLUSIVE':nativeMax>0?'NO_VERIFIED_PROGRESSION':'NO_NATIVE_FRAME',nativeMax,reason:'30s window ended without verified native progression'};}
  result.elapsedMs=Math.round(performance.now()-started);
  if(config.factors){const prep=result.events.find(e=>e.event==='factor-preparation');if(!prep||prep.factor.atStart!==config.factors.scrollY||prep.factor.cycles.length!==config.factors.raf)result.outcome={status:'INCONCLUSIVE',reason:'factor preparation not verified',prior:result.outcome};}
  if(result.console.some(x=>x.startsWith('factor-start:')))result.outcome={status:'ERROR',reason:result.console.find(x=>x.startsWith('factor-start:'))};
 }catch(e){result.outcome={status:'ERROR',reason:String(e.stack||e)};}
 finally{
  try{if(p&&!p.isClosed())result.cleanup=await bounded(p.evaluate(()=>window.__diag?.cleanup()),5000);}catch(e){result.cleanupError=String(e);}
  closing=true;
  try{if(c)await bounded(c.close(),10000);if(browser)await bounded(browser.close(),10000);}catch(e){result.closeError=String(e);}
  result.browserClosed=browser?!browser.isConnected():null;
  console.log('RESULT '+JSON.stringify({id:result.id,version:result.version,outcome:result.outcome,elapsedMs:result.elapsedMs,cleanup:result.cleanup,browserClosed:result.browserClosed}));
  save();
 }
}
try{
 for(const config of cases)await trial(config);
}finally{
 server.closeAllConnections?.();await new Promise(r=>server.close(r));report.serverClosed=!server.listening;report.finalIntegrity=guard();save();
}
assert.equal(report.results.length,cases.length);assert.ok(report.results.every(x=>x.version==='27.2'&&x.browserClosed&&!x.cleanupError&&!x.closeError&&!x.unexpectedDisconnect&&x.cleanup?.closed&&x.cleanup.attached===false&&x.cleanup.fixture?.tracks?.every(t=>t==='ended')),'incomplete experiment or cleanup');
assert.ok(report.results.every(x=>x.outcome.status!=='ERROR'),'experiment infrastructure error');
assert.notEqual(report.results.find(x=>x.id==='N-stop').outcome.status,'VIDEO_FRAMES','negative control must not pass');
const summary=Object.fromEntries(Object.keys(factors).map(key=>{const rows=report.results.filter(x=>x.condition===key);return [key,{total:rows.length,positive:rows.filter(x=>x.outcome.status==='VIDEO_FRAMES').length,zero:rows.filter(x=>x.outcome.status==='NO_NATIVE_FRAME').length,stalled:rows.filter(x=>x.outcome.status==='NO_VERIFIED_PROGRESSION').length,inconclusive:rows.filter(x=>x.outcome.status==='INCONCLUSIVE').length}];}));
report.factorSummary=summary;save();console.log('FACTOR SUMMARY '+JSON.stringify(summary));
console.log('DIAGNOSTIC MATRIX COMPLETE — not an OMR approval');
