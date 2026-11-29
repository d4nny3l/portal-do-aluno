// Hermetic real UI, native MediaStream and module Worker. Synthetic pixels only.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {mkdirSync,appendFileSync,writeFileSync,renameSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {CASES,modelFor,svgFor} from '../validation/optical-corpus.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
// CI-WEBKIT-BASELINE-ISOLATION-01: exact comparison across independent WebKit sessions.
export function compareHistoricalGeometry(geometry,prior){
 assert.deepEqual({left:geometry.grade.x-geometry.stage.x,bottom:geometry.stage.y+geometry.stage.h-geometry.grade.y-geometry.grade.h,w:geometry.grade.w,h:geometry.grade.h,font:geometry.font,weight:'800',align:'center'},prior,'grade placement and typography match the frozen official UI');
}
export function assertIsolatedBaseline(report){
 const b=report.isolatedBaseline;
 assert.ok(b&&b.status==='COMPLETE','isolated WebKit baseline missing');
 assert.equal(b.version,report.versions.webkit,'same engine version');
 assert.equal(b.officialStartedAfterClose,true,'official session must start after baseline cleanup');
 assert.ok(Number.isFinite(b.closedAt)&&Number.isFinite(b.officialLaunchAt)&&b.officialLaunchAt>=b.closedAt,'historical cleanup must precede official launch');
 assert.equal(b.officialStatus,'COMPLETE');assert.deepEqual(report.sessionFailures,[]);
 assert.deepEqual(b.resourcesClosed,['webkit:historical:browser','webkit:historical:context','webkit:historical:baseline-page']);
 assert.equal(b.streamClosed,true);assert.equal(b.cameraRequests,1);assert.equal(b.trackCount,1);
 assert.equal(report.baselineReference?.commit,'195585572bdcefee809981aada4ee7614b7e023f');
 assert.equal(report.baselineReference?.htmlSha256,'71efb73c4f78587c9d0b0cf312e754c458a7d89336e5fcd9a058c58fac1219e5');
 assert.equal(report.baselineReference?.fixture,'corretor/v2/scan-safe/validation/moderate-A.png');
 assert.match(report.baselineReference?.fixtureSha256??'',/^[a-f0-9]{64}$/);
 assert.equal(report.baselineReference?.cssSha256,report.sourceHashes?.['plataforma/corretor-v2.css']);
 assert.match(report.baselineReference?.cssSha256??'',/^[a-f0-9]{64}$/);
 const played=report.baselineDiagnostics?.webkit?.find(x=>x.state==='END'&&x.step==='video.play')?.snapshot;
 assert.ok(report.baselineDiagnostics.webkit.some(x=>x.state==='MEDIA'&&x.step==='play-resolved'),'historical play promise must resolve');
 assert.ok(played?.video?.receivedFrames>0,'historical video must receive a native frame');
 assert.ok(played?.fixture?.draws>0&&played?.fixture?.frameRequests>0,'historical frame delivery evidence missing');
 assert.deepEqual(b.geometry.map(x=>x.width),[320,390,768,1440]);
 const official=report.results.filter(x=>x.name==='webkit'&&x.geometry);
 assert.equal(official.length,4);
 for(const [i,row] of b.geometry.entries()){
  assert.match(row.screenshotSha256,/^[a-f0-9]{64}$/);
  assert.equal(row.screenshot,'webkit-'+row.width+'-before.png');
  assert.equal(official[i].width,row.width);assert.equal(official[i].comparisonPassed,true);
  assert.match(official[i].screenshotSha256,/^[a-f0-9]{64}$/);
  compareHistoricalGeometry(official[i].geometry,row.prior);
 }
}
// OMR-CI-WEBKIT-08: single manually clocked native CanvasCaptureMediaStreamTrack.
// Serializable factory, also exercised directly by deterministic scheduler tests.
export function createManualFrameProducer(track,paint,raf,caf){
 if(typeof track.requestFrame!=='function')throw Error('Manual canvas frame capture unavailable');
 let running=false,handle=null,last=null,requests=0,paints=0,waiters=[];
 const tick=now=>{
  handle=null;if(!running)return;
  if(track.readyState!=='live'){stop();return;}
  if(last===null||now-last>=1000/30-1){
   // Set the native capture request BEFORE the complete, unchanged scene paint.
   track.requestFrame();requests++;paint();paints++;last=now;
   for(const resolve of waiters.splice(0))resolve(true);
  }
  if(running)handle=raf(tick);
 };
 function stop(){running=false;if(handle!==null)caf(handle);handle=null;for(const resolve of waiters.splice(0))resolve(false);}
 return {
  start(){if(running)return;running=true;last=null;handle=raf(tick);},
  nextPaint(){if(!running)return Promise.resolve(false);return new Promise(resolve=>waiters.push(resolve));},
  stop,
  evidence:()=>({running,pending:handle===null?0:1,requests,paints,waiting:waiters.length})
 };
}
export function assertWebkitDelivery(report){
 const trace=report.baselineDiagnostics?.webkit??[];
 const first=trace.find(x=>x.state==='MEDIA'&&x.step==='first-native-frame')?.snapshot;
 const advanced=trace.find(x=>x.state==='MEDIA'&&x.step==='native-frame-progress')?.snapshot;
 assert.ok(first?.video?.receivedFrames>=1,'historical first native frame missing');
 assert.ok(advanced?.video?.receivedFrames>first.video.receivedFrames,'historical native frame progression missing');
 assert.equal(advanced.fixture?.producer,'manual-raf');
 const capture=report.captureDiagnostics?.webkit??[];
 const shown=capture.find(x=>x.phase==='after-show'),done=capture.find(x=>x.phase==='after-L150');
 assert.ok(Number.isFinite(shown?.video?.totalVideoFrames)&&done?.video?.totalVideoFrames>=2&&done.video.totalVideoFrames>shown.video.totalVideoFrames,'official native frames did not progress after show');
 assert.equal(done.fixture?.producer,'manual-raf');
 for(const session of ['historical','official']){
  const e=report.manualCleanup?.[session];
  assert.equal(e?.producer,'manual-raf');
  assert.equal(e?.running,false);assert.equal(e?.pending,0);assert.equal(e?.waiting,0);
  assert.deepEqual(e?.tracks,['ended'],'manual track must end');
  assert.ok(e?.requests>0&&e.requests===e.paints,'manual request/paint accounting');
 }
}
// CI-WATCHDOG-01: test-only supervision; no runtime changes.
export function assertCompleteReport(report){
 assert.deepEqual(report.completedEngines,['chromium','webkit']);
 assert.deepEqual(report.completedCycles,Array.from({length:100},(_,i)=>i+1));
 assert.equal(report.performance?.count,100);
 assert.deepEqual(report.performance.memory.map(x=>x.cycle),report.completedCycles);
 assert.ok(typeof report.versions.chromium==='string'&&report.versions.chromium.length&&typeof report.versions.webkit==='string'&&report.versions.webkit.length,'both browser versions required');
 assert.deepEqual(report.results.filter(x=>x.directReplacementAccepted).map(x=>x.name),['chromium','webkit']);
 for(const name of ['chromium','webkit'])assert.deepEqual(report.results.filter(x=>x.name===name&&x.geometry).map(x=>x.width),[320,390,768,1440]);
 assert.equal(report.serverClosed,true);assert.equal(report.cleanupComplete,true);assert.deepEqual(report.errors,[]);assert.deepEqual(report.cleanupErrors,[]);
 for(const name of ['chromium','webkit'])assertBaselineTrace(report.baselineDiagnostics?.[name]);
 assertCaptureTrace(report.captureDiagnostics?.webkit);
 assertIsolatedBaseline(report);
 assertWebkitDelivery(report);
}
export function createWatchdog(out,report,{operationMs=30000,cleanupMs=30000}={}){
 mkdirSync(out,{recursive:true});
 let lost=null,activeReject=null;const resources=[];
 const checkpoint=()=>{const temp=path.join(out,'report.json.tmp');writeFileSync(temp,JSON.stringify(report,null,2)+'\n',{flush:true});renameSync(temp,path.join(out,'report.json'));};
 const event=(state,operation,extra={})=>{const record={at:new Date().toISOString(),state,engine:report.engine??null,cycle:report.cycle??null,operation,...extra};report.lastEvent=record;appendFileSync(path.join(out,'progress.jsonl'),JSON.stringify(record)+'\n',{flush:true});checkpoint();console.log('OMR_WATCHDOG '+JSON.stringify(record));};
 const fail=error=>{lost=error;report.errors.push(String(error.message??error));event('FAIL','browser-disconnected',{error:String(error.message??error)});activeReject?.(error);};
 const op=async(operation,fn,ms=operationMs,{cleanup=false}={})=>{
  event('BEGIN',operation);let timer,rejectLoss;
  try{
   if(lost&&!cleanup)throw lost;
   const pending=Promise.resolve().then(fn);
   const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('TIMEOUT '+operation+' after '+ms+'ms'),{code:'OMR_TIMEOUT'})),ms)});
   const loss=new Promise((_,reject)=>{rejectLoss=reject;});
   if(!cleanup)activeReject=rejectLoss;
   const value=await Promise.race(cleanup?[pending,deadline]:[pending,deadline,loss]);event('END',operation);return value;
  }catch(error){event('FAIL',operation,{error:String(error.message??error)});throw error;}
  finally{clearTimeout(timer);if(activeReject===rejectLoss)activeReject=null;}
 };
 const add=(name,fn)=>{const resource={name,fn,closed:false,attempted:false};resources.push(resource);return resource;};
 const close=async resource=>{if(!resource||resource.attempted)return;resource.attempted=true;try{await op('cleanup:'+resource.name,resource.fn,cleanupMs,{cleanup:true});resource.closed=true;}catch(e){report.cleanupErrors.push(resource.name+': '+String(e.message??e));checkpoint();throw e;}};
 const drain=async from=>{for(const resource of resources.slice(from).reverse()){try{await close(resource)}catch{/* recorded; continue closing other resources */}}};
 return {event,op,fail,add,close,drain,checkpoint,mark:()=>resources.length,resetLoss:()=>{lost=null;},resources};
}
// CI-WEBKIT-BASELINE-02: authorized fixture-before-play order in the historical
// reference only. Same single page.evaluate and original total 30s deadline.
// No added await, media property changes, retries, gesture or playback fallback.
const baselineOrder=[
 ['BEGIN','dom'],['END','dom'],['BEGIN','getUserMedia'],['END','getUserMedia'],
 ['BEGIN','srcObject'],['END','srcObject'],
 ['BEGIN','fixture.show'],['BEGIN','image.decode'],['END','image.decode'],['END','fixture.show'],
 ['BEGIN','video.play'],['END','video.play'],
 ['BEGIN','grade-dom'],['END','grade-dom']
];
export function assertBaselineTrace(records){
 assert.ok(Array.isArray(records),'baseline trace missing');
 assert.deepEqual(records.filter(x=>x.state!=='MEDIA').map(x=>[x.state,x.step]),baselineOrder,'baseline suboperations must complete in authorized fixture-before-play order');
 const decoded=records.find(x=>x.state==='END'&&x.step==='image.decode')?.image;
 assert.equal(decoded?.complete,true,'baseline image decode must complete');
 assert.equal(decoded?.naturalWidth,900,'baseline image width');assert.equal(decoded?.naturalHeight,1273,'baseline image height');
 const played=records.find(x=>x.state==='END'&&x.step==='video.play')?.snapshot?.video;
 assert.ok(played?.readyState>=2,'baseline video must have data after play resolves');
 assert.equal(played?.videoWidth,1000,'baseline native video width');assert.equal(played?.videoHeight,1500,'baseline native video height');
}
// STABILITY-01: observation only; an independent probe must never hide the primary failure.
export async function preserveCaptureFailure(primary,probe,onSecondary){
 try{await probe();}catch(error){onSecondary(error);}finally{throw primary;}
}
export function observeOfficialCapture(expected){
 const video=document.getElementById('video'),history=document.getElementById('captureHistory');
 let presented=0,frameCallback=null,observing=true;
 const onFrame=()=>{presented++;if(observing)frameCallback=video.requestVideoFrameCallback(onFrame);};
 if(video.requestVideoFrameCallback)frameCallback=video.requestVideoFrameCallback(onFrame);
 const text=id=>document.getElementById(id)?.textContent??null;
 const sample=phase=>{
  const stream=video.srcObject,quality=video.getVideoPlaybackQuality?.();
  const record={phase,at:performance.now(),expected,count:history.querySelectorAll('li').length,
   history:Array.from(history.querySelectorAll('li'),e=>e.textContent),
   status:text('status'),score:text('scanScore'),scoreData:{...document.getElementById('scanScore')?.dataset},
   grade:text('cameraGradeValue'),gradeHidden:document.getElementById('cameraGrade')?.hidden,
   video:{readyState:video.readyState,width:video.videoWidth,height:video.videoHeight,paused:video.paused,currentTime:video.currentTime,
    totalVideoFrames:Math.max(presented,quality?.totalVideoFrames??0,video.webkitDecodedFrameCount??0),droppedVideoFrames:quality?.droppedVideoFrames??null,
    streamActive:stream?.active??null,tracks:(stream?.getVideoTracks()??[]).map(t=>({readyState:t.readyState,muted:t.muted,enabled:t.enabled}))},
   fixture:window.__scanFixture?.frameEvidence?.()??null};
  console.log('SALTA_CAPTURE_TRACE '+JSON.stringify(record));return record;
 };
 const observer=new MutationObserver(()=>sample('history-change'));observer.observe(history,{childList:true,subtree:true,characterData:true});
 const timer=setInterval(()=>sample('sample'),1000);
 window.__scanFixture.captureTrace={sample,stop:()=>{observing=false;if(frameCallback!==null)video.cancelVideoFrameCallback?.(frameCallback);clearInterval(timer);observer.disconnect();}};
 return sample('before-camera');
}
export function assertCaptureTrace(records){
 assert.ok(Array.isArray(records)&&records.length>=3,'capture trace missing');
 const first=records[0],last=records.find(x=>x.phase==='after-L150');
 assert.equal(first.phase,'before-camera');
 assert.equal(first.expected,first.count+1,'exact expected capture count');
 assert.ok(records.some(x=>x.phase==='after-show'),'fixture completion checkpoint missing');
 assert.ok(last,'L150 completion checkpoint missing');
 assert.equal(last.count,first.expected,'exactly one new capture');
 assert.ok(records.every(x=>x.expected===first.expected&&x.count<=first.expected),'unexpected duplicate capture');
}
export function pendingBaselineStep(records){
 const stack=[];
 for(const e of records??[]){
  if(e.state==='BEGIN')stack.push(e.step);
  else if(e.state==='END'&&stack.at(-1)===e.step)stack.pop();
 }
 return stack.at(-1)??null;
}
// Serializable Playwright page function. Console emission is synchronous and
// transported independently of the pending evaluate promise. No real data.
export async function prepareHistoricalBaseline(input){
 const src=typeof input==='string'?input:input.src,isolated=typeof input!=='string'&&input.isolated;
 const v=document.getElementById('video');
 let acquired=null,presented=0,frameCallback=null,sampleTimer=null;
 const received=()=>Math.max(presented,v?.getVideoPlaybackQuality?.()?.totalVideoFrames??0,v?.webkitDecodedFrameCount??0);
 const emit=(state,step,extra={})=>{
  const stream=v?.srcObject??acquired;
  const snapshot={visibilityState:document.visibilityState,hasFocus:document.hasFocus(),
   video:v?{readyState:v.readyState,networkState:v.networkState,paused:v.paused,muted:v.muted,
    autoplay:v.autoplay,playsInline:v.playsInline,videoWidth:v.videoWidth,videoHeight:v.videoHeight,
    hasSrcObject:!!v.srcObject,errorCode:v.error?.code??null,...(isolated?{receivedFrames:received(),currentTime:v.currentTime}: {})}:null,
   ...(isolated?{fixture:window.__scanFixture.frameEvidence()}:{}),
   streamActive:stream?.active??null,
   tracks:(stream?.getTracks?.()??[]).map(t=>({kind:t.kind,readyState:t.readyState,enabled:t.enabled,muted:t.muted}))};
  console.log('SALTA_BASELINE_TRACE '+JSON.stringify({state,step,snapshot,...extra}));
 };
 const mediaEvents=['loadedmetadata','loadeddata','canplay','playing','waiting','pause','stalled','error'];
 const mediaEvent=e=>emit('MEDIA',e.type);
 for(const type of mediaEvents)v?.addEventListener(type,mediaEvent);
 try{
  emit('BEGIN','dom');
  document.getElementById('loading').hidden=true;document.body.classList.add('salta-auth-ready');
  document.querySelectorAll('.module-view').forEach(e=>e.classList.toggle('active',e.id==='corrigir'));
  document.getElementById('cameraStage').hidden=false;
  emit('END','dom');
  emit('BEGIN','getUserMedia');
  acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
  emit('END','getUserMedia');
  emit('BEGIN','srcObject');v.srcObject=acquired;emit('END','srcObject');
  emit('BEGIN','fixture.show');
  await window.__scanFixture.show(src,(state,step,extra)=>emit(state,step,extra));
  emit('END','fixture.show');
  if(isolated){
   if(v.requestVideoFrameCallback){const onFrame=()=>{presented++;frameCallback=v.requestVideoFrameCallback(onFrame);};frameCallback=v.requestVideoFrameCallback(onFrame);}
   sampleTimer=setInterval(()=>emit('MEDIA','frame-sample'),1000);
  }
  emit('BEGIN','video.play');await v.play();
  if(isolated)emit('MEDIA','play-resolved');
  // No second deadline: receipt of a real frame remains inside the original 30s evaluate.
  if(isolated){
   while(received()<1)await new Promise(resolve=>setTimeout(resolve,33));
   const first=received();emit('MEDIA','first-native-frame');
   while(received()<=first)await new Promise(resolve=>setTimeout(resolve,33));
   emit('MEDIA','native-frame-progress');
  }
  emit('END','video.play');
  emit('BEGIN','grade-dom');
  document.getElementById('cameraGrade').hidden=false;
  document.getElementById('cameraGradeValue').textContent='1,00';
  emit('END','grade-dom');
 }finally{if(sampleTimer!==null)clearInterval(sampleTimer);if(frameCallback!==null)v.cancelVideoFrameCallback?.(frameCallback);for(const type of mediaEvents)v?.removeEventListener(type,mediaEvent);}
}
async function runOfficial(){
 const out=process.env.SALTA_SCAN_EVIDENCE||path.join(root,'tmp/scan-safe-browser');
 const report={synthetic:true,productionRequests:0,physicalCamera:false,status:'RUNNING',sourceHead:null,sourceHashes:{},versions:{},results:[],errors:[],cleanupErrors:[],completedEngines:[],completedCycles:[],serverClosed:false,baselineDiagnostics:{},baselineFailures:[],captureDiagnostics:{},isolatedBaseline:null,sessionFailures:[],manualCleanup:{}};
 const watchdog=createWatchdog(out,report),{op,event}=watchdog;
 let primary=null;
 try{
 event('BEGIN','harness');
 assert.equal(Number(process.env.SALTA_SCAN_CYCLES),100,'exactly 100 camera cycles required');
 const {chromium,webkit}=await op('import-playwright',()=>import(process.env.SALTA_PLAYWRIGHT_MODULE||'playwright'));
 assert.ok(chromium&&webkit,'both browsers required');
 report.sourceHead=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',timeout:15000}).trim();
const types={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.gz':'application/gzip'};
const reference='195585572bdcefee809981aada4ee7614b7e023f';
const baseline=execFileSync('git',['show',reference+':plataforma/corretor-v2.html'],{cwd:root,encoding:'utf8',timeout:15000}).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
report.baselineReference={commit:reference,htmlSha256:createHash('sha256').update(baseline).digest('hex'),fixture:'corretor/v2/scan-safe/validation/moderate-A.png'};
const server=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+name);
 if(name==='/plataforma/__scan_visual_baseline'){res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});res.end(baseline);return;}
 if(!file.startsWith(root))throw Error('path');const body=await readFile(file);
 res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(body);
}catch{res.writeHead(404);res.end();}});
const sockets=new Set();server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});
 watchdog.add('http-server',async()=>{if(server.listening){const closed=new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));server.closeAllConnections?.();for(const socket of sockets)socket.destroy();await closed;}assert.equal(server.listening,false);report.serverClosed=true;});
 await op('server-listen',()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});}),15000);
const origin='http://127.0.0.1:'+server.address().port,url=origin+'/plataforma/corretor-v2.html';
const model=modelFor(CASES.find(c=>c.id==='moderate-A'));
const inputs=['plataforma/corretor-v2.html','plataforma/corretor-v2.css','corretor/v2/assessments/block-scoring.mjs',
 'corretor/v2/scan-safe/camera.mjs','corretor/v2/scan-safe/processor.mjs','corretor/v2/scan-safe/worker.mjs','corretor/v2/scan-safe/worker-client.mjs','corretor/v2/scan-safe/session.mjs'];
report.sourceHashes=await op('source-hashes',async()=>Object.fromEntries(await Promise.all(inputs.map(async file=>[file,createHash('sha256').update(await readFile(path.join(root,file))).digest('hex')]))));
report.baselineReference.cssSha256=report.sourceHashes['plataforma/corretor-v2.css'];
report.baselineReference.fixtureSha256=await op('reference-fixture-hash',async()=>createHash('sha256').update(await readFile(path.join(root,report.baselineReference.fixture))).digest('hex'));

 const openSession=async(name,engine,label)=>{
   const browser=await op("engine.launch:L77",()=>engine.launch({headless:true,timeout:30000}));
   let closing=false;
   watchdog.add(label+':browser',async()=>{closing=true;await browser.close();assert.equal(browser.isConnected(),false);});
   browser.on('disconnected',()=>{if(!closing)watchdog.fail(Error('Unexpected browser loss: '+name));});

   const c=await op("browser.newContext:L82",()=>browser.newContext({viewport:{width:390,height:844},locale:'pt-BR',serviceWorkers:'block'}));
   c.setDefaultTimeout(30000);c.setDefaultNavigationTimeout(30000);
   watchdog.add(label+':context',async()=>{await c.close();assert.equal(browser.contexts().includes(c),false);});
   await op("c.route:L85",()=>c.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());if(u.origin===origin)return route.continue();
    if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){
     const body=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-scan-only'}:
      u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-scan-only',epoch:1,
       scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{grants:[]};
     assert.equal(req.method(),'GET','no writes in this browser fixture');
     return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},body:JSON.stringify(body)});
    }
    report.errors.push('External request blocked: '+u.origin);return route.abort();
   }));
   const installFixture=(manual,createManualFrameProducer)=>{
    const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1500;
    const ctx=canvas.getContext('2d');let image=null,timer=null,stream=null,offset=120,blocked=false,producer=null;
    const fixture={requests:[],constraints:[],stopped:0};let draws=0,frameRequests=0;
    fixture.frameEvidence=()=>({draws,frameRequests,imageLoaded:!!image,blocked,offset,producer:manual?'manual-raf':'legacy-interval',...(manual?{scheduler:producer?.evidence()??null}: {})});
    fixture.cleanupEvidence=()=>({producer:'manual-raf',...(producer?.evidence()??{running:false,pending:0,waiting:0,requests:0,paints:0}),tracks:(stream?.getTracks()??[]).map(t=>t.readyState)});
    const paint=()=>{ctx.fillStyle=blocked?'#000':'#253343';ctx.fillRect(0,0,1000,1500);if(!blocked){ctx.fillStyle='#394757';ctx.fillRect(0,240,42,300);ctx.fillRect(958,645,42,375);ctx.fillRect(200,0,230,63);ctx.fillRect(570,1437,230,63);}if(image&&!blocked)ctx.drawImage(image,offset,100,760,1075);draws++;};
    const draw=()=>{if(manual&&producer)return producer.nextPaint();paint();const track=stream?.getVideoTracks()[0];if(track?.requestFrame){track.requestFrame();frameRequests++;}};
    fixture.show=async (src,trace)=>{offset=120;blocked=false;if(!src){image=null;const pending=draw();if(pending&&!(await pending))throw Error('manual producer stopped before clear');return;}const next=new Image();next.src=src;
     trace?.('BEGIN','image.decode',{image:{complete:next.complete,naturalWidth:next.naturalWidth,naturalHeight:next.naturalHeight}});
     await next.decode();
     trace?.('END','image.decode',{image:{complete:next.complete,naturalWidth:next.naturalWidth,naturalHeight:next.naturalHeight}});
     image=next;const pending=draw();if(pending&&!(await pending))throw Error('manual producer stopped before paint');};
    fixture.cover=value=>{blocked=value;draw();};
    fixture.cleanup=()=>{fixture.captureTrace?.stop();producer?.stop();clearInterval(timer);fixture.stopPerformance?.();for(const track of stream?.getTracks()||[])if(track.readyState!=='ended')track.stop();image=null;return (stream?.getTracks()||[]).every(track=>track.readyState==='ended')&&(!producer||(!producer.evidence().running&&producer.evidence().pending===0&&producer.evidence().waiting===0));};
    // Observe actual translated paper pixels before the exposed original desk.
    fixture.withdraw=async()=>{offset=65;const a=draw();if(a&&!(await a))throw Error('manual producer stopped');await new Promise(r=>setTimeout(r,330));offset=-420;const b=draw();if(b&&!(await b))throw Error('manual producer stopped');await new Promise(r=>setTimeout(r,140));image=null;const c=draw();if(c&&!(await c))throw Error('manual producer stopped');};
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{async getUserMedia(options){
     fixture.requests.push(options);
     if(!canvas.captureStream)throw Error('Synthetic captureStream unavailable');
     canvas.style.cssText='position:fixed;width:10px;height:15px;left:0;top:0;pointer-events:none';document.body.append(canvas);draw();
     stream=canvas.captureStream(manual?0:30);const track=stream.getVideoTracks()[0],stop=track.stop.bind(track);
     Object.defineProperties(track,{getCapabilities:{value:()=>({focusMode:['continuous']})},
      applyConstraints:{value:async q=>fixture.constraints.push(q)},stop:{value:()=>{producer?.stop();clearInterval(timer);stop();fixture.stopped++;}}});
     if(manual){producer=createManualFrameProducer(track,()=>{frameRequests++;paint();},requestAnimationFrame.bind(window),cancelAnimationFrame.bind(window));producer.start();}
     else timer=setInterval(draw,33);return stream;
    }}});window.__scanFixture=fixture;
   };
   await op('c.addInitScript:L96',()=>c.addInitScript({content:'('+installFixture.toString()+')('+JSON.stringify(name==='webkit')+',('+createManualFrameProducer.toString()+'));'}));
   return {browser,c};
 };
 const openHistoricalBaseline=async(name,c,label,isolated=false)=>{
   if(isolated)assert.equal(c.pages().length,0,'isolated baseline context must start without other pages');
   const before=await op("c.newPage:L155",()=>c.newPage());
   if(isolated)assert.equal(c.pages().length,1,'isolated baseline context must have exactly one page');
   const baselineResource=watchdog.add(label+':baseline-page',async()=>{if(!before.isClosed()){const result=await before.evaluate(()=>({closed:window.__scanFixture?.cleanup()??true,evidence:window.__scanFixture?.cleanupEvidence()}));assert.equal(result.closed,true);if(isolated){report.isolatedBaseline.streamClosed=result.closed;report.manualCleanup.historical=result.evidence;}await before.close();assert.equal(before.isClosed(),true);}});
   await op("before.goto:L157",()=>before.goto(origin+'/plataforma/__scan_visual_baseline'));
   const baselineTrace=report.baselineDiagnostics[name]=[];
   const onBaselineConsole=message=>{
    const prefix='SALTA_BASELINE_TRACE ',text=message.text();
    if(!text.startsWith(prefix))return;
    const item=JSON.parse(text.slice(prefix.length));
    baselineTrace.push(item);
    event(item.state,'baseline:'+item.step,{snapshot:item.snapshot,...(item.image?{image:item.image}:{})});
   };
   before.on('console',onBaselineConsole);
   try{
    await op("before.evaluate:L158",()=>before.evaluate(prepareHistoricalBaseline,isolated?{src:origin+'/corretor/v2/scan-safe/validation/moderate-A.png',isolated:true}:origin+'/corretor/v2/scan-safe/validation/moderate-A.png'),30000);
    assertBaselineTrace(baselineTrace);
    if(isolated){const evidence=await op('historical:stream-evidence',()=>before.evaluate(()=>({requests:window.__scanFixture.requests.length,tracks:document.querySelector('#video').srcObject.getVideoTracks().length})));assert.equal(evidence.requests,1);assert.equal(evidence.tracks,1);report.isolatedBaseline.cameraRequests=evidence.requests;report.isolatedBaseline.trackCount=evidence.tracks;}
   }catch(error){
    const failure={engine:name,pendingStep:pendingBaselineStep(baselineTrace),lastTrace:baselineTrace.at(-1)??null,error:String(error.message??error)};
    report.baselineFailures.push(failure);event('FAIL','baseline-diagnostic',{failure});throw error;
   }finally{before.off('console',onBaselineConsole);}

   return {before,baselineResource};
 };
 const historicalGeometry=()=>{const s=document.getElementById('cameraStage').getBoundingClientRect(),g=document.getElementById('cameraGrade').getBoundingClientRect(),t=getComputedStyle(document.getElementById('cameraGradeValue'));return{left:g.x-s.x,bottom:s.bottom-g.bottom,w:g.width,h:g.height,font:t.fontSize,weight:t.fontWeight,align:t.textAlign};};
 const isolatedHistorical=async(engine)=>{
  const name='webkit',label='webkit:historical',mark=watchdog.mark();
  const b=report.isolatedBaseline={status:'RUNNING',geometry:[],resourcesClosed:[],streamClosed:false,officialStartedAfterClose:false};
  let error=null;event('BEGIN','isolated-historical-session');
  try{
   const {browser,c}=await openSession(name,engine,label);b.version=browser.version();
   const {before,baselineResource}=await openHistoricalBaseline(name,c,label,true);
   for(const width of [320,390,768,1440]){
    await op("before.setViewportSize:L172",()=>before.setViewportSize({width,height:1000}));
    const prior=await op("before.evaluate:L173",()=>before.evaluate(historicalGeometry));
    const screenshot=name+'-'+width+'-before.png';
    const pixels=await op("before.locator:L175",()=>before.locator('#cameraStage').screenshot({path:path.join(out,screenshot)}));
    b.geometry.push({width,prior,screenshot,screenshotSha256:createHash('sha256').update(pixels).digest('hex')});
    event('OBSERVE','isolated-historical-geometry',{width,prior});
   }
   await watchdog.close(baselineResource);
  }catch(e){error=e;report.sessionFailures.push({session:label,error:String(e.message??e)});event('FAIL','isolated-historical-session',{error:String(e.message??e)});}
  finally{
   await watchdog.drain(mark);const resources=watchdog.resources.slice(mark);
   b.resourcesClosed=resources.filter(x=>x.closed).map(x=>x.name);
   if(resources.some(x=>!x.closed)&&!error)error=Error('Historical cleanup failed');
   b.closedAt=Date.now();b.status=error?'FAIL':'COMPLETE';event(error?'FAIL':'END','isolated-historical-cleanup',{resourcesClosed:b.resourcesClosed,streamClosed:b.streamClosed});
  }
  return {error,closed:watchdog.resources.slice(mark).every(x=>x.closed)};
 };
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  report.engine=name;report.cycle=null;watchdog.resetLoss();event('BEGIN','engine');
  let historicalError=null;
  if(name==='webkit'){
   const historical=await isolatedHistorical(engine);historicalError=historical.error;
   if(!historical.closed)throw historicalError??Error('Historical session not closed; official session forbidden');
   watchdog.resetLoss();report.isolatedBaseline.officialStartedAfterClose=true;report.isolatedBaseline.officialLaunchAt=Date.now();report.isolatedBaseline.officialStatus='RUNNING';event('BEGIN','official-session-after-historical-cleanup');
  }
  const mark=watchdog.mark();let engineError=null;
  try{
   const {browser,c}=await openSession(name,engine,name);
   report.versions[name]=browser.version();
   if(name==='webkit'&&report.isolatedBaseline?.version)assert.equal(browser.version(),report.isolatedBaseline.version);
   const p=await op("c.newPage:L116",()=>c.newPage());p.on('pageerror',e=>report.errors.push(name+': '+e.message));
   const pageResource=watchdog.add(name+':page-fixture',async()=>{if(!p.isClosed()){const result=await p.evaluate(()=>({closed:window.__scanFixture?.cleanup()??true,evidence:window.__scanFixture?.cleanupEvidence()}));assert.equal(result.closed,true);if(name==='webkit')report.manualCleanup.official=result.evidence;}});
   await op("p.goto:L118",()=>p.goto(url));await op("p.waitForFunction:L118",()=>p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready')));
   await op("p.locator:L119",()=>p.locator('#teacherShellToggle').waitFor());
   // Complete the viewport movement before a real pointer click: WebKit's
   // smooth document scrolling can otherwise leave the tab under the fixed bar.
   await op("p.locator:L122",()=>p.locator('[data-view="corrigir"]').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'})));
   await op("p.evaluate:L123",()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
   await op("p.locator:L124",()=>p.locator('[data-view="corrigir"]').click());
   await op("p.locator:L125",()=>p.locator('#loadManifest').setInputFiles({name:'modelo-sintetico.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model.manifest))}));
   await op("p.waitForFunction:L126",()=>p.waitForFunction(()=>document.querySelector('#scanModelStatus').textContent.includes('Modelo importado')));
   await op("p.locator:L127",()=>p.locator('#file').setInputFiles(path.join(root,'corretor/v2/scan-safe/validation/moderate-A.png')));
   await op("p.waitForFunction:L128",()=>p.waitForFunction(()=>document.getElementById('status').textContent.includes('Gabarito necessário')));
   assert.equal(await op("p.locator:L129",()=>p.locator('#photoGrade').getAttribute('hidden')),'');
   await op("p.locator:L130",()=>p.locator('#answerKey').evaluate((e,text)=>{e.value=text;e.dispatchEvent(new Event('input',{bubbles:true}));},model.template.questions.map(q=>q.number+' A').join('\n')));
   await op("p.waitForFunction:L131",()=>p.waitForFunction(()=>document.querySelector('#captureHistory').textContent.includes('nota final')));
   const photoGrade=await op("p.locator:L132",()=>p.locator('#photoGrade').innerText());assert.equal(photoGrade,'Nota 1,00');
   assert.equal(await op("p.locator:L133",()=>p.locator('#canvas').getAttribute('hidden')),null);
   assert.equal(await op("p.locator:L134",()=>p.locator('#captureComparison').count()),0);
   for(const [ink,provisional] of [[25,true],[130,false]]){
    const spec={...CASES.find(c=>c.id==='identity-pending'),marks:[{choice:'A',ink}]};
    const png=await op("p.evaluate:L137",()=>p.evaluate(async svg=>{const image=new Image();image.src='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(svg)));await image.decode();const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1273;canvas.getContext('2d').drawImage(image,0,0,900,1273);return canvas.toDataURL('image/png').split(',')[1];},svgFor(spec)));
    const old=await op("p.locator:L138",()=>p.locator('#captureHistory li').first().textContent());
    await op("p.locator:L139",()=>p.locator('#file').setInputFiles({name:'identificacao-pendente.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')}));
    await op("p.waitForFunction:L140",()=>p.waitForFunction(text=>document.querySelector('#captureHistory li').textContent!==text,old));
    const state=await op("p.locator:L141",()=>p.locator('#scanScore').evaluate(e=>({...e.dataset})));
    assert.equal(state.identity,'review');assert.equal(state.provisional,provisional?'true':'false');
    if(provisional)assert.equal(await op("p.locator:L143",()=>p.locator('#photoGrade').innerText()),'Nota provisória 1,00');
    else assert.equal(await op("p.locator:L144",()=>p.locator('#photoGrade').getAttribute('hidden')),'','partial marks stay blocked with pending identity');
   }
   const importedCount=await op("p.locator:L146",()=>p.locator('#captureHistory li').count());
   const captureTrace=report.captureDiagnostics[name]=[];
   const onCaptureConsole=message=>{
    const prefix='SALTA_CAPTURE_TRACE ',text=message.text();if(!text.startsWith(prefix))return;
    const item=JSON.parse(text.slice(prefix.length));captureTrace.push(item);event('OBSERVE','capture:L150',{capture:item});
   };
   const observing=name==='webkit';let captureError=null;
   const captureSample=phase=>op('capture-observe:'+phase,()=>p.evaluate(phase=>window.__scanFixture.captureTrace.sample(phase),phase),15000);
   if(observing){
    p.on('console',onCaptureConsole);
    await op('capture-observe:install',()=>p.evaluate(observeOfficialCapture,importedCount+1),15000);
   }
   try{
    await op("p.locator:L147",()=>p.locator('#camera').click());
    await op("p.waitForFunction:L148",()=>p.waitForFunction(()=>document.querySelector('#video').videoWidth>0));
    if(observing)await captureSample('video-ready');
    await op("p.evaluate:L149",()=>p.evaluate(async src=>{await window.__scanFixture.show(src);window.__scanFixture.captureTrace?.sample('after-show');},origin+'/corretor/v2/scan-safe/validation/moderate-A.png'));
    await op("p.waitForFunction:L150",()=>p.waitForFunction(n=>document.querySelectorAll('#captureHistory li').length===n,importedCount+1,{timeout:15000}),15000);
    if(observing)await captureSample('after-L150');
   }catch(error){
    captureError=error;
    if(observing){try{await captureSample('failure');}catch(observationError){event('OBSERVE','capture-observation-error',{error:String(observationError.message??observationError)});}}
   }finally{
    if(observing){try{await op('capture-observe:stop',()=>p.evaluate(()=>window.__scanFixture.captureTrace.stop()),15000);}catch(error){if(!captureError)captureError=error;else event('OBSERVE','capture-observation-error',{error:String(error.message??error)});}finally{p.off('console',onCaptureConsole);}}
   }
   if(observing&&!captureError){try{assertCaptureTrace(captureTrace);}catch(error){captureError=error;}}
   if(captureError)throw captureError;
   await op("p.waitForFunction:L151",()=>p.waitForFunction(()=>!document.querySelector('#cameraGrade').hidden));
   assert.equal(await op("p.locator:L152",()=>p.locator('#cameraGradeValue').innerText()),'1,00');
   await op("p.evaluate:L153",()=>p.evaluate(()=>window.__scanFixture.show(null)));
   const liveBaseline=name==='chromium'?await openHistoricalBaseline(name,c,name):null;
   const before=liveBaseline?.before;

   const native=await op("p.evaluate:L166",()=>p.evaluate(()=>({w:document.querySelector('#video').videoWidth,h:document.querySelector('#video').videoHeight,requests:window.__scanFixture.requests,constraints:window.__scanFixture.constraints})));
   assert.equal(native.requests.length,1);assert.equal(native.requests[0].video.facingMode,'environment');
   for(const width of [320,390,768,1440]){
    await op("p.setViewportSize:L169",()=>p.setViewportSize({width,height:1000}));
    const geometry=await op("p.evaluate:L170",()=>p.evaluate(()=>{const stage=document.querySelector('#cameraStage'),video=document.querySelector('#video'),preview=document.querySelector('#cameraPreview'),grade=document.querySelector('#cameraGrade');const rect=(e)=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};};return{stage:rect(stage),video:rect(video),preview:rect(preview),grade:rect(grade),font:getComputedStyle(document.querySelector('#cameraGradeValue')).fontSize,presentation:stage.classList.contains('canvas-preview')?'canvas':'video'};}));
    assert.ok(Math.abs(geometry.stage.w/geometry.stage.h-native.w/native.h)<.005);assert.equal(geometry.font,'30px');
    let prior;
    if(before){
     await op("before.setViewportSize:L172",()=>before.setViewportSize({width,height:1000}));
     prior=await op("before.evaluate:L173",()=>before.evaluate(historicalGeometry));
    }else prior=report.isolatedBaseline.geometry.find(row=>row.width===width)?.prior;
    let comparisonPassed=false;
    if(prior){compareHistoricalGeometry(geometry,prior);comparisonPassed=true;}
    else{assert.ok(historicalError,'missing historical geometry without primary failure');event('OBSERVE','comparison-unavailable',{width});}
    if(before)await op("before.locator:L175",()=>before.locator('#cameraStage').screenshot({path:path.join(out,name+'-'+width+'-before.png')}));
    const pixels=await op("p.locator:L176",()=>p.locator('#cameraStage').screenshot({path:path.join(out,name+'-'+width+'.png')}));
    report.results.push({name,width,geometry,comparisonPassed,screenshotSha256:createHash('sha256').update(pixels).digest('hex')});
   }
   if(liveBaseline)await watchdog.close(liveBaseline.baselineResource);
   const first=await op("p.locator:L180",()=>p.locator('#captureHistory li').first().textContent());
   await op("p.evaluate:L181",()=>p.evaluate(src=>window.__scanFixture.show(src),origin+'/corretor/v2/scan-safe/validation/moderate-A.png'));
   await op("p.waitForFunction:L182",()=>p.waitForFunction(old=>document.querySelector('#captureHistory li').textContent!==old&&!document.getElementById('cameraGrade').hidden,first,{timeout:15000}),15000);
   const previous=await op("p.locator:L183",()=>p.locator('#captureHistory li').first().textContent());
   // Direct replacement: no desk observation, movement proof or withdrawal wait.
   await op("p.evaluate:L185",()=>p.evaluate(src=>window.__scanFixture.show(src),origin+'/corretor/v2/scan-safe/validation/moderate-AB.png'));
   await op("p.waitForFunction:L186",()=>p.waitForFunction(old=>document.querySelector('#captureHistory li').textContent!==old&&!document.getElementById('cameraGrade').hidden&&document.getElementById('cameraGradeValue').textContent==='0,00',previous,{timeout:15000}),15000);
   await op("p.evaluate:L187",()=>p.evaluate(()=>window.__scanFixture.show(null)));
   if(name==='chromium'&&Number(process.env.SALTA_SCAN_CYCLES)>=100){
    await op("p.evaluate:L189",()=>p.evaluate(()=>{
     const f=window.__scanFixture;f.performance={latencies:[],frames:0,maxFrameGapMs:0};let last=null,start=null,raf;
     const frame=t=>{if(last!==null)f.performance.maxFrameGapMs=Math.max(f.performance.maxFrameGapMs,t-last);last=t;f.performance.frames++;raf=requestAnimationFrame(frame);};raf=requestAnimationFrame(frame);
     const flash=document.getElementById('scanFlash'),grade=document.getElementById('cameraGrade');
     const observer=new MutationObserver(records=>{
      if(records.some(r=>r.target===flash)&&flash.classList.contains('go'))start=performance.now();
      if(start!==null&&!grade.hidden){f.performance.latencies.push(performance.now()-start);start=null;}
     });observer.observe(document.getElementById('cameraStage'),{attributes:true,subtree:true,attributeFilter:['hidden','class']});
     f.stopPerformance=()=>{cancelAnimationFrame(raf);observer.disconnect();};
    }));
    const cdp=await op("c.newCDPSession:L199",()=>c.newCDPSession(p)),memory=[];
    const cdpResource=watchdog.add(name+':cdp',()=>cdp.detach());
    for(let cycle=1;cycle<=Number(process.env.SALTA_SCAN_CYCLES);cycle++){
     report.cycle=cycle;event('BEGIN','cycle');
     const previous=await op("p.locator:L203",()=>p.locator('#captureHistory li').first().textContent());
     await op("p.evaluate:L204",()=>p.evaluate(src=>window.__scanFixture.show(src),origin+'/corretor/v2/scan-safe/validation/moderate-A.png'));
     await op("p.waitForFunction:L205",()=>p.waitForFunction(old=>document.querySelector('#captureHistory li').textContent!==old&&!document.getElementById('cameraGrade').hidden,previous,{timeout:15000}),15000);
     await op("p.evaluate:L206",()=>p.evaluate(()=>window.__scanFixture.show(null)));
     memory.push({cycle,...await op("cdp.send:L207",()=>cdp.send('Runtime.getHeapUsage'))});
     report.completedCycles.push(cycle);report.partialMemory=memory;event('END','cycle');
     if(cycle%20===0)console.log('Actual camera → grade cycles '+cycle);
    }
    const performance=await op("p.evaluate:L211",()=>p.evaluate(()=>window.__scanFixture.performance)),sorted=[...performance.latencies].sort((a,b)=>a-b);
    assert.equal(sorted.length,Number(process.env.SALTA_SCAN_CYCLES));
    report.performance={scope:'Synthetic native MediaStream, repeated labelled moderate-A sheet, no withdrawal gate. Real Worker and grade DOM. No physical sensor or temperature measurement.',count:sorted.length,medianMs:sorted[Math.ceil(sorted.length*.5)-1],p95Ms:sorted[Math.ceil(sorted.length*.95)-1],...performance,memory};
    console.log('Camera → grade median/p95',report.performance.medianMs,report.performance.p95Ms);
    await watchdog.close(cdpResource);report.cycle=null;
   }
   await op("p.locator:L217",()=>p.locator('#camera').click());assert.equal(await op("p.locator:L217",()=>p.locator('#video').evaluate(v=>v.srcObject)),null);
   report.results.push({name,photoGrade,native,directReplacementAccepted:true,withdrawalGateRemoved:true});
   await watchdog.close(pageResource);
  }catch(e){engineError=e;report.sessionFailures.push({session:name+':official',error:String(e.message??e)});event('FAIL','official-session',{error:String(e.message??e)});}
  finally{await watchdog.drain(mark);if(!engineError&&report.cleanupErrors.length)engineError=Error('Engine cleanup failed: '+report.cleanupErrors.join('; '));}
  if(name==='webkit'){report.isolatedBaseline.officialStatus=engineError?'FAIL':'COMPLETE';event(engineError?'FAIL':'END','official-webkit-session',{status:report.isolatedBaseline.officialStatus});}
  if(historicalError)throw historicalError;
  if(engineError)throw engineError;
  report.completedEngines.push(name);event('END','engine');
 }
 assert.deepEqual(report.errors,[]);
 }catch(error){primary=error;report.errors.push(String(error.stack??error));report.status=(error.code==='OMR_TIMEOUT'||error.name==='TimeoutError')?'TIMEOUT':'FAIL';event('FAIL','primary-error',{error:String(error.message??error)});}
 finally{
  await watchdog.drain(0);
  report.engine=null;report.cycle=null;
  report.cleanupComplete=watchdog.resources.every(r=>r.closed);
  if(!primary){try{assertCompleteReport(report);assert.ok(report.cleanupComplete,'all resources closed');}catch(e){primary=e;report.errors.push(String(e.stack??e));}}
  report.status=primary?((primary.code==='OMR_TIMEOUT'||primary.name==='TimeoutError')?'TIMEOUT':'FAIL'):'COMPLETE';
  event(primary?'FAIL':'END','harness',{status:report.status});
 }
 if(primary)throw primary;
 console.log('SCAN SAFE REAL BROWSER COMPLETE — awaiting external supervisor exit and evidence check');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await runOfficial();
