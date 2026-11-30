import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const workflow=readFileSync(new URL('../.github/workflows/test-corretor-integrated.yml',import.meta.url),'utf8');
const match=workflow.match(/^[ ]*# BEGIN camera harness selection \(tested verbatim\)\n([\s\S]*?)^[ ]*# END camera harness selection$/m);
assert.ok(match,'exact workflow selector not found');
const selector=match[1].split('\n').map(line=>line.replace(/^ {10}/,'')).join('\n');
const stubs=`
git() {
  [ "$*" = "merge-base --is-ancestor b8968b70b7eebbe4d34b29acdb0336ba5e568f20 HEAD" ] || return 99
  echo ancestry
  return "$ANCESTRY"
}
timeout() {
  [ "$1" = --signal=TERM ] && [ "$2" = --kill-after=5s ] && [ "$3" = 2695s ] || return 99
  shift 3
  "$@"
}
node() {
  case "$1" in
    --input-type=module)
      if [ "$2" = -e ] && [[ "$3" == *"assertCompleteReport(r)"* ]]; then return "$EVIDENCE"; fi
      [ "$2" = -e ] && [[ "$3" == *"verifyCorrectionLocalIntegrated() !== true"* ]] || return 99
      echo integrated
      return "$INTEGRITY";;
    scripts/verify-correction-local-scope.mjs) echo historical-correction; return "$CORRECTION";;
    scripts/verify-scan-integration-scope.mjs) echo historical-scan; return "$SCAN";;
    corretor/v2/scan-safe/tests/official-browser.mjs)
      echo "official:$SALTA_SCAN_CYCLES:$SALTA_PLAYWRIGHT_MODULE"
      return "$HARNESS";;
    scripts/verify-camera-focus-browser.mjs)
      echo "legacy:$SALTA_PLAYWRIGHT_MODULE"
      return "$HARNESS";;
    *) return 99;;
  esac
}
`;
function simulate({ancestry=0,integrity=0,correction=1,scan=1,harness=0,evidence=0}={}){
 const result=spawnSync('bash',['-e','-c',stubs+'\n'+selector],{encoding:'utf8',timeout:5000,env:{PATH:process.env.PATH,RUNNER_TEMP:'/synthetic',ANCESTRY:String(ancestry),INTEGRITY:String(integrity),CORRECTION:String(correction),SCAN:String(scan),HARNESS:String(harness),EVIDENCE:String(evidence)}});
 assert.ifError(result.error);
 return {status:result.status,trace:result.stdout.trim().split('\n').filter(line=>!line.startsWith('Camera harness:')),stderr:result.stderr};
}
const official='official:100:/synthetic/salta-camera-browser/node_modules/playwright/index.mjs';
const legacy='legacy:/synthetic/salta-camera-browser/node_modules/playwright/index.mjs';
test('post-squash candidate must pass permanent integrity and run official 100 cycles',()=>{
 const r=simulate();assert.equal(r.status,0);assert.deepEqual(r.trace,['ancestry','integrated',official]);
});
test('post-squash integrity failure is fatal even when historical guards would pass',()=>{
 const r=simulate({integrity:7,correction:0,scan:0});assert.equal(r.status,7);assert.deepEqual(r.trace,['ancestry','integrated']);
});
test('ancestry command error is fatal, not a negative ancestry result',()=>{
 const r=simulate({ancestry:128,correction:0,scan:0});assert.equal(r.status,128);assert.deepEqual(r.trace,['ancestry']);
});
test('authorized historical correction context retains original official harness',()=>{
 const r=simulate({ancestry:1,correction:0});assert.equal(r.status,0);assert.deepEqual(r.trace,['ancestry','historical-correction',official]);
});
test('authorized historical Scan context retains original official harness',()=>{
 const r=simulate({ancestry:1,scan:0});assert.equal(r.status,0);assert.deepEqual(r.trace,['ancestry','historical-correction','historical-scan',official]);
});
test('pre-integration legacy candidate retains original fallback',()=>{
 const r=simulate({ancestry:1});assert.equal(r.status,0);assert.deepEqual(r.trace,['ancestry','historical-correction','historical-scan',legacy]);
});
test('official harness failure is fatal and never falls through to legacy',()=>{
 const r=simulate({harness:3});assert.equal(r.status,3);assert.deepEqual(r.trace,['ancestry','integrated',official]);
});
test('historical official and legacy harness failures remain fatal',()=>{
 const a=simulate({ancestry:1,correction:0,harness:3}),b=simulate({ancestry:1,harness:4});assert.equal(a.status,3);assert.equal(b.status,4);assert.deepEqual(a.trace,['ancestry','historical-correction',official]);assert.deepEqual(b.trace,['ancestry','historical-correction','historical-scan',legacy]);
});

import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createWatchdog,assertCompleteReport,assertBaselineTrace,pendingBaselineStep,prepareHistoricalBaseline,assertCaptureTrace,preserveCaptureFailure,observeOfficialCapture,assertIsolatedBaseline,compareHistoricalGeometry,createManualFrameProducer,assertWebkitDelivery,assertConsumerContent} from '../corretor/v2/scan-safe/tests/official-browser.mjs';
const baselineSequence=[['BEGIN','dom'],['END','dom'],['BEGIN','getUserMedia'],['END','getUserMedia'],['BEGIN','srcObject'],['END','srcObject'],['BEGIN','fixture.show'],['BEGIN','image.decode'],['END','image.decode'],['END','fixture.show'],['BEGIN','video.play'],['END','video.play'],['BEGIN','grade-dom'],['END','grade-dom']];
const completedBaseline=()=>baselineSequence.map(([state,step])=>({state,step,...(state==='END'&&step==='image.decode'?{image:{complete:true,naturalWidth:900,naturalHeight:1273}}:{}),...(state==='END'&&step==='video.play'?{snapshot:{video:{readyState:4,videoWidth:1000,videoHeight:1500}}}:{})}));
const captureTrace=()=>[{phase:'before-camera',expected:4,count:3},{phase:'after-show',expected:4,count:3,video:{totalVideoFrames:1}},{phase:'after-L150',expected:4,count:4,video:{totalVideoFrames:3},fixture:{producer:'manual-raf'}}];
const hash='a'.repeat(64),widths=[320,390,768,1440];
const priorGeometry=()=>({left:10,bottom:10,w:80,h:40,font:'30px',weight:'800',align:'center'});
const officialGeometry=()=>({stage:{x:0,y:0,w:100,h:150},grade:{x:10,y:100,w:80,h:40},font:'30px'});
const regions=[[132,112,200,170],[800,112,868,170],[132,1090,200,1163],[800,1090,868,1163],[425,490,490,550],[510,540,575,600]];
const deskPoints=[[200,200],[500,200],[800,200],[200,800],[500,800],[800,800]];
const brightPoints=[[250,220],[500,220],[750,220],[250,850],[500,850],[750,850]];
const contentFixture=scene=>({source:'video-consumer',scene,width:1000,height:1500,patchSize:8,patches:(scene==='desk'?deskPoints:[...regions.map(([x,y])=>[x+8,y+8]),...brightPoints]).map(([x,y],i)=>{const expected=scene==='desk'?[37,51,67]:i<6?[0,0,0]:[250,250,250];return {x,y,expected,observed:[...expected]};})});
const scrollEvidence=()=>({state:'MEDIA',step:'webkit-scroll-preparation',scroll:{viewportWidth:390,viewportHeight:844,beforeX:0,beforeY:0,afterX:0,afterY:78,begin:0,end:1,behavior:'instant',explicitRaf:0}});
const isolatedTrace=()=>{
 const trace=completedBaseline(),show=trace.splice(6,4),played=trace.find(x=>x.state==='END'&&x.step==='video.play');
 const snap=(receivedFrames,imageLoaded)=>({video:{receivedFrames,readyState:3,videoWidth:1000,videoHeight:1500,paused:false},fixture:{draws:3,frameRequests:2,producer:'manual-raf',imageLoaded}});
 played.snapshot=snap(1,false);
 const acquire=trace.find(x=>x.state==='BEGIN'&&x.step==='getUserMedia');acquire.snapshot={layout:{scrollY:78}};trace.splice(trace.indexOf(acquire),0,scrollEvidence());
 trace.splice(trace.indexOf(played),0,{state:'MEDIA',step:'play-resolved'},{state:'MEDIA',step:'first-native-frame',snapshot:snap(1,false),content:contentFixture('desk')});
 trace.splice(trace.indexOf(played)+1,0,...show,{state:'MEDIA',step:'post-paint-native-count',snapshot:snap(2,true)},{state:'BEGIN',step:'card-frame'},{state:'MEDIA',step:'native-frame-progress',snapshot:snap(3,true),content:contentFixture('card')},{state:'END',step:'card-frame'});
 return trace;
};
const stoppedProducer=()=>({producer:'manual-raf',running:false,pending:0,waiting:0,requests:3,paints:3,tracks:['ended']});
const fixture=()=>({manualCleanup:{historical:stoppedProducer(),official:stoppedProducer()},captureDiagnostics:{webkit:captureTrace()},baselineDiagnostics:{chromium:completedBaseline(),webkit:isolatedTrace()},completedEngines:['chromium','webkit'],completedCycles:Array.from({length:100},(_,i)=>i+1),performance:{count:100,memory:Array.from({length:100},(_,i)=>({cycle:i+1}))},versions:{chromium:'synthetic',webkit:'synthetic'},results:['chromium','webkit'].flatMap(name=>[...widths.map(width=>({name,width,geometry:officialGeometry(),comparisonPassed:true,screenshotSha256:hash})),{name,directReplacementAccepted:true}]),serverClosed:true,cleanupComplete:true,errors:[],cleanupErrors:[],sessionFailures:[],
 baselineReference:{commit:'195585572bdcefee809981aada4ee7614b7e023f',htmlSha256:'71efb73c4f78587c9d0b0cf312e754c458a7d89336e5fcd9a058c58fac1219e5',fixture:'corretor/v2/scan-safe/validation/moderate-A.png',fixtureSha256:hash,cssSha256:hash},sourceHashes:{'plataforma/corretor-v2.css':hash},
 isolatedBaseline:{status:'COMPLETE',version:'synthetic',officialStartedAfterClose:true,closedAt:1,officialLaunchAt:2,officialStatus:'COMPLETE',resourcesClosed:['webkit:historical:browser','webkit:historical:context','webkit:historical:baseline-page'],streamClosed:true,cameraRequests:1,trackCount:1,geometry:widths.map(width=>({width,prior:priorGeometry(),screenshot:'webkit-'+width+'-before.png',screenshotSha256:hash}))}});
function sandbox(fn){const dir=mkdtempSync(path.join(tmpdir(),'salta-watchdog-'));return Promise.resolve().then(()=>fn(dir)).finally(()=>rmSync(dir,{recursive:true,force:true}));}
test('timeout and promise/DOM never resolving fail fatally with durable checkpoint',()=>sandbox(async dir=>{
 const report={engine:'chromium',cycle:17,errors:[],cleanupErrors:[]},w=createWatchdog(dir,report,{operationMs:25});
 await assert.rejects(w.op('impossible-dom',()=>new Promise(()=>{})),e=>e.code==='OMR_TIMEOUT');
 const saved=JSON.parse(readFileSync(path.join(dir,'report.json'),'utf8'));assert.equal(saved.lastEvent.state,'FAIL');assert.equal(saved.lastEvent.cycle,17);
 const events=readFileSync(path.join(dir,'progress.jsonl'),'utf8').trim().split('\n').map(JSON.parse);assert.deepEqual(events.map(x=>x.state),['BEGIN','FAIL']);
}));
test('unexpected browser disconnect interrupts pending operation; not accepted as completion',()=>sandbox(async dir=>{
 const report={errors:[],cleanupErrors:[]},w=createWatchdog(dir,report,{operationMs:1000});
 const pending=w.op('browser-operation',()=>new Promise(()=>{}));setTimeout(()=>w.fail(Error('browser lost')),10);
 await assert.rejects(pending,/browser lost/);assert.equal(report.errors.length,1);assert.equal(JSON.parse(readFileSync(path.join(dir,'report.json'),'utf8')).lastEvent.state,'FAIL');
}));
test('teardown timeout is recorded; remaining resources still close; no false PASS',()=>sandbox(async dir=>{
 const report={errors:[],cleanupErrors:[]},w=createWatchdog(dir,report,{cleanupMs:25});let closed=false;
 w.add('server',()=>{closed=true});w.add('browser',()=>new Promise(()=>{}));await w.drain(0);
 assert.equal(closed,true);assert.equal(report.cleanupErrors.length,1);assert.ok(w.resources.some(r=>!r.closed));
 assert.throws(()=>assertCompleteReport({...fixture(),cleanupErrors:report.cleanupErrors,cleanupComplete:false}));
}));
test('completion requires 100 exact cycles, both engines, all scenarios, successful cleanup',()=>{
 assert.doesNotThrow(()=>assertCompleteReport(fixture()));
 for(const mutate of [r=>r.completedCycles.pop(),r=>r.completedCycles[99]=99,r=>r.performance.count=99,r=>r.performance.memory.pop(),r=>delete r.versions.webkit,r=>r.completedEngines.pop(),r=>r.results.pop(),r=>r.serverClosed=false,r=>r.cleanupComplete=false,r=>r.errors.push('lost browser')]){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
 const r=simulate({evidence:9});assert.equal(r.status,9);assert.deepEqual(r.trace,['ancestry','integrated',official]);
});
test('external GNU watchdog kills a blocked process and preserves evidence',()=>sandbox(async dir=>{
 const evidence=path.join(dir,'checkpoint');const result=spawnSync('timeout',['--signal=TERM','--kill-after=0.2s','0.8s',process.execPath,'-e',"require('node:fs').writeFileSync(process.argv[1],'BEGIN');process.on('SIGTERM',()=>{});setInterval(()=>{},1000)",evidence],{encoding:'utf8',timeout:5000});
 assert.ok(result.status===124||result.status===137||result.signal==='SIGKILL',JSON.stringify({status:result.status,signal:result.signal}));assert.equal(readFileSync(evidence,'utf8'),'BEGIN');
}));
test('installation limits and failure are fatal, no harness after failed installation',()=>{
 assert.match(workflow,/timeout-minutes: 80/);
 const commands=workflow.split('\n').filter(l=>l.includes('595s '));assert.equal(commands.length,2);
 assert.match(commands[0],/595s npm install/);assert.match(commands[1],/595s node .*install --with-deps chromium webkit/);
 for(const command of commands){const x=spawnSync('bash',['-e','-o','pipefail','-c',"timeout(){ shift 3; \"$@\"; }\nnpm(){ return 23; }\nnode(){ return 23; }\ntee(){ cat >/dev/null; }\n"+command.trim()+"\necho UNREACHABLE"],{encoding:'utf8',timeout:5000,env:{...process.env,RUNNER_TEMP:'/synthetic'}});assert.equal(x.status,23);assert.doesNotMatch(x.stdout,/UNREACHABLE/);}
 assert.match(workflow,/steps.install-playwright.conclusion == 'success'/);assert.match(workflow,/steps.install-browsers.conclusion == 'success'/);
});

test('watchdog nonzero exits remain fatal and do not attempt report verification or fallback',()=>{
 for(const code of [124,137,143]){const r=simulate({harness:code,evidence:99});assert.equal(r.status,code);assert.deepEqual(r.trace,['ancestry','integrated',official]);}
});

import {runInNewContext} from 'node:vm';
// Exercise the exact serializable page function AND the actual fixture.show
// source in an isolated VM. These are diagnostic counterexamples, not browser/OMR passes.
const harnessSource=readFileSync(new URL('../corretor/v2/scan-safe/tests/official-browser.mjs',import.meta.url),'utf8');
const showSource=harnessSource.slice(harnessSource.indexOf('fixture.show=async (src,trace)=>'),harnessSource.indexOf('    fixture.cover='));
assert.ok(showSource.includes('await next.decode();'));
function baselineProbe({stall,receive=()=>{}}={}){
 const records=[],actions=[],listeners=new Map(),never=()=>new Promise(()=>{});
 const tracks=[{kind:'video',readyState:'live',enabled:true,muted:false}],stream={active:true,getTracks:()=>tracks};
 const video={srcObject:null,readyState:0,networkState:2,paused:true,muted:true,autoplay:true,playsInline:true,videoWidth:0,videoHeight:0,
  addEventListener:(type,f)=>listeners.set(type,f),removeEventListener:type=>listeners.delete(type),
  play:async()=>{assert.ok(actions.includes('draw'),'fixture must draw before play');actions.push('play');if(stall==='video.play')await never();video.paused=false;video.readyState=4;video.videoWidth=1000;video.videoHeight=1500;listeners.get('playing')?.({type:'playing'});}
 };
 const elements={video,loading:{hidden:false},cameraStage:{hidden:true},cameraGrade:{hidden:true},cameraGradeValue:{textContent:''}};
 const document={visibilityState:'visible',hasFocus:()=>true,getElementById:id=>elements[id],body:{classList:{add:()=>actions.push('dom')}},querySelectorAll:()=>[]};
 const fixture={};
 const ctx={document,navigator:{mediaDevices:{getUserMedia:async options=>{actions.push('getUserMedia');assert.equal(options.video.facingMode,'environment');assert.equal(options.audio,false);if(stall==='getUserMedia')await never();return stream;}}},window:{__scanFixture:fixture},fixture,offset:0,blocked:false,image:null,
  Image:class {constructor(){this.complete=false;this.naturalWidth=0;this.naturalHeight=0;}async decode(){actions.push('decode');if(stall==='image.decode')await never();this.complete=true;this.naturalWidth=900;this.naturalHeight=1273;}},
  draw:()=>actions.push('draw'),console:{log:line=>{const item=JSON.parse(line.slice('SALTA_BASELINE_TRACE '.length));records.push(item);receive(item);}}};
 runInNewContext(showSource,ctx);
 const promise=runInNewContext('('+prepareHistoricalBaseline.toString()+')("synthetic.png")',ctx);
 return {promise,records,actions,video,elements,listeners};
}
test('baseline instrumentation requires authorized DOM/media/show/decode-before-play order and state observations',async()=>{
 const p=baselineProbe();await p.promise;assertBaselineTrace(p.records);assert.equal(pendingBaselineStep(p.records),null);
 assert.deepEqual(p.actions,['dom','getUserMedia','decode','draw','play']);
 assert.equal(p.elements.cameraGrade.hidden,false);assert.equal(p.elements.cameraGradeValue.textContent,'1,00');assert.equal(p.listeners.size,0);
 const assigned=p.records.find(x=>x.step==='srcObject'&&x.state==='END');assert.equal(assigned.snapshot.video.hasSrcObject,true);assert.equal(assigned.snapshot.tracks[0].readyState,'live');
 const played=p.records.find(x=>x.step==='video.play'&&x.state==='END');assert.equal(played.snapshot.video.paused,false);assert.equal(played.snapshot.video.videoWidth,1000);assert.equal(played.snapshot.video.muted,true);assert.equal(played.snapshot.video.autoplay,true);assert.equal(played.snapshot.video.playsInline,true);
 const decoded=p.records.find(x=>x.step==='image.decode'&&x.state==='END');assert.equal(decoded.image.complete,true);assert.equal(decoded.image.naturalWidth,900);
});
test('baseline diagnostic distinguishes stalled getUserMedia, video.play and nested image.decode within one deadline',()=>sandbox(async dir=>{
 for(const stall of ['getUserMedia','video.play','image.decode']){
  const report={engine:'webkit',errors:[],cleanupErrors:[],baselineDiagnostics:[]};const w=createWatchdog(path.join(dir,stall),report,{operationMs:30});
  let p;await assert.rejects(w.op('baseline',()=>{p=baselineProbe({stall,receive:item=>{report.baselineDiagnostics.push(item);w.event(item.state,'baseline:'+item.step,{snapshot:item.snapshot});}});return p.promise;}),e=>e.code==='OMR_TIMEOUT');
  const saved=JSON.parse(readFileSync(path.join(dir,stall,'report.json'),'utf8'));
  assert.equal(pendingBaselineStep(saved.baselineDiagnostics),stall);assert.throws(()=>assertBaselineTrace(saved.baselineDiagnostics));
  assert.equal(saved.lastEvent.state,'FAIL');assert.equal(p.elements.cameraGrade.hidden,true);
  if(stall==='image.decode')assert.ok(!p.actions.includes('play'));
  if(stall==='video.play')assert.ok(saved.baselineDiagnostics.some(x=>x.state==='END'&&x.step==='image.decode'&&x.image.complete));
 }
}));
test('full approval requires both complete baseline traces; missing or out-of-order markers rejected',()=>{
 const good=fixture();assert.doesNotThrow(()=>assertCompleteReport(good));
 for(const mutate of [r=>delete r.baselineDiagnostics.webkit,r=>r.baselineDiagnostics.webkit.pop(),r=>r.baselineDiagnostics.webkit.splice(8,1),r=>r.baselineDiagnostics.webkit.reverse()]){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
});

test('baseline evidence rejects incomplete image decode or playback without native video data',()=>{
 const find=(r,step)=>r.baselineDiagnostics.webkit.find(x=>x.state==='END'&&x.step===step);
 for(const mutate of [r=>delete find(r,'image.decode').image,r=>find(r,'image.decode').image.complete=false,r=>find(r,'image.decode').image.naturalWidth=0,r=>find(r,'image.decode').image.naturalHeight=1,r=>delete find(r,'video.play').snapshot,r=>find(r,'video.play').snapshot.video.readyState=1,r=>find(r,'video.play').snapshot.video.videoWidth=0,r=>find(r,'video.play').snapshot.video.videoHeight=1]){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
});

test('STABILITY-01 L150 evidence requires one exact new history item, not zero or duplicates',()=>{
 assert.doesNotThrow(()=>assertCaptureTrace(captureTrace()));
 for(const mutate of [r=>r.pop(),r=>r.splice(1,1),r=>r[2].count=3,r=>r[2].count=5,r=>r[1].count=5,r=>r[0].expected=5,r=>r[1].expected=5]){const r=captureTrace();mutate(r);assert.throws(()=>assertCaptureTrace(r));}
 const r=fixture();delete r.captureDiagnostics.webkit;assert.throws(()=>assertCompleteReport(r));
});
test('STABILITY-01 independent baseline success or secondary failure cannot replace capture timeout',async()=>{
 const primary=Object.assign(Error('L150'),{code:'OMR_TIMEOUT'});let calls=0,secondary;
 await assert.rejects(preserveCaptureFailure(primary,async()=>{calls++;},()=>assert.fail('unexpected secondary error')),e=>e===primary);
 const error=Error('baseline failed');await assert.rejects(preserveCaptureFailure(primary,async()=>{calls++;throw error;},e=>{secondary=e;}),e=>e===primary);
 assert.equal(calls,2);assert.equal(secondary,error);
 await assert.rejects(preserveCaptureFailure(primary,async()=>{throw error;},()=>{throw Error('observer');}),e=>e===primary);
});

test('ISOLATION-01 requires independent historical session, exact geometry and actual frame evidence',()=>{
 assert.doesNotThrow(()=>assertIsolatedBaseline(fixture()));
 for(const mutate of [r=>delete r.isolatedBaseline,r=>r.isolatedBaseline.status='FAIL',r=>r.isolatedBaseline.officialStatus='FAIL',r=>r.isolatedBaseline.officialStartedAfterClose=false,r=>r.isolatedBaseline.officialLaunchAt=0,r=>r.isolatedBaseline.resourcesClosed.pop(),r=>r.isolatedBaseline.streamClosed=false,r=>r.isolatedBaseline.cameraRequests=2,r=>r.isolatedBaseline.trackCount=2,r=>r.isolatedBaseline.version='different',r=>r.isolatedBaseline.geometry.pop(),r=>r.isolatedBaseline.geometry[0].prior.left=11,r=>r.isolatedBaseline.geometry[1].prior.font='29px',r=>r.isolatedBaseline.geometry[2].screenshotSha256='',r=>r.results.find(x=>x.name==='webkit'&&x.width===320).comparisonPassed=false,r=>r.results.find(x=>x.name==='webkit'&&x.width===320).geometry.grade.x=11,r=>r.baselineDiagnostics.webkit.find(x=>x.state==='END'&&x.step==='video.play').snapshot.video.receivedFrames=0,r=>r.baselineDiagnostics.webkit.find(x=>x.state==='END'&&x.step==='video.play').snapshot.fixture.frameRequests=0,r=>r.baselineDiagnostics.webkit=r.baselineDiagnostics.webkit.filter(x=>x.step!=='play-resolved'),r=>r.baselineReference.htmlSha256=hash,r=>r.baselineReference.cssSha256='b'.repeat(64),r=>r.sessionFailures.push({session:'webkit:historical',error:'failure'})]){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
 assert.doesNotThrow(()=>compareHistoricalGeometry(officialGeometry(),priorGeometry()));
 const wrong=priorGeometry();wrong.bottom=11;assert.throws(()=>compareHistoricalGeometry(officialGeometry(),wrong),/grade placement/);
});

test('WEBKIT-08 manual producer requests before unchanged paint, has one clock and cancels pending work',async()=>{
 const events=[],pending=new Map();let next=0;
 const track={readyState:'live',requestFrame:()=>events.push('request')};
 const raf=fn=>{const id=++next;pending.set(id,fn);return id;};const caf=id=>pending.delete(id);
 const tick=at=>{assert.equal(pending.size,1);const [id,fn]=pending.entries().next().value;pending.delete(id);fn(at);};
 assert.throws(()=>createManualFrameProducer({},()=>{},raf,caf),/Manual canvas frame capture unavailable/);
 const p=createManualFrameProducer(track,()=>events.push('paint'),raf,caf);p.start();p.start();assert.equal(pending.size,1);
 const first=p.nextPaint();tick(0);assert.equal(await first,true);assert.deepEqual(events,['request','paint']);
 tick(16);assert.deepEqual(events,['request','paint']);
 const second=p.nextPaint();tick(34);assert.equal(await second,true);assert.deepEqual(events,['request','paint','request','paint']);
 const canceled=p.nextPaint();p.stop();assert.equal(await canceled,false);assert.equal(await p.nextPaint(),false);assert.equal(pending.size,0);assert.deepEqual(p.evidence(),{running:false,pending:0,requests:2,paints:2,waiting:0});
 p.start();const ended=p.nextPaint();track.readyState='ended';tick(68);assert.equal(await ended,false);assert.equal(pending.size,0);assert.equal(p.evidence().running,false);
});
test('WEBKIT-08 fail closed without actual native frame progression and ended manual producers',()=>{
 assert.doesNotThrow(()=>assertWebkitDelivery(fixture()));
 const phase=(r,step)=>r.baselineDiagnostics.webkit.find(x=>x.step===step);
 for(const mutate of [r=>phase(r,'first-native-frame').snapshot.video.receivedFrames=0,r=>phase(r,'native-frame-progress').snapshot.video.receivedFrames=1,r=>r.baselineDiagnostics.webkit=r.baselineDiagnostics.webkit.filter(x=>x.step!=='native-frame-progress'),r=>r.captureDiagnostics.webkit[2].video.totalVideoFrames=1,r=>delete r.captureDiagnostics.webkit[2].video,r=>r.captureDiagnostics.webkit[2].fixture.producer='legacy-interval',r=>r.manualCleanup.historical.pending=1,r=>r.manualCleanup.official.running=true,r=>r.manualCleanup.official.waiting=1,r=>r.manualCleanup.historical.tracks=['live'],r=>r.manualCleanup.official.paints=2,r=>delete r.manualCleanup.official]){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
});

// WEBKIT-09 executes the exact page function in a VM. Controlled synthetic video
// and reference raster are counterexamples, not evidence of actual browser frames.
function handshakeProbe({decodeDelay=0,stall,wrongScroll=false,initialY=0,width=390}={}){
 const records=[],actions=[],listeners=new Map(),never=()=>new Promise(()=>{});let count=0,ticks=0,scene='desk',imageLoaded=false;
 const stream={active:true,getTracks:()=>[{kind:'video',readyState:'live',enabled:true,muted:false}]};
 const video={srcObject:null,readyState:0,networkState:2,paused:true,muted:true,autoplay:true,playsInline:true,videoWidth:0,videoHeight:0,
  getVideoPlaybackQuality:()=>({totalVideoFrames:count}),addEventListener:(type,f)=>listeners.set(type,f),removeEventListener:type=>listeners.delete(type),
  play:async()=>{actions.push('play');if(stall==='play')await never();video.paused=false;video.readyState=3;video.videoWidth=1000;video.videoHeight=1500;if(stall!=='metadata-only')count=1;}
 };
 const elements={video,loading:{hidden:false},cameraStage:{hidden:true},cameraGrade:{hidden:true},cameraGradeValue:{textContent:''}};
 const black=(x,y)=>regions.some(([x0,y0,x1,y1])=>x>=x0&&x<x1&&y>=y0&&y<y1);
 const rgba=(x,y,w,h,which)=>{const data=new Uint8ClampedArray(w*h*4);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const rgb=which==='desk'?[37,51,67]:which==='incompatible'?[128,128,128]:black(x+i,y+j)?[0,0,0]:[250,250,250];const k=(j*w+i)*4;data.set([...rgb,255],k);}return {data};};
 const fixture={frameEvidence:()=>({draws:3,frameRequests:2,producer:'manual-raf',imageLoaded})};
 const doc={visibilityState:'visible',hasFocus:()=>true,getElementById:id=>elements[id],body:{classList:{add:()=>actions.push('dom')}},querySelectorAll:()=>[],createElement:tag=>{assert.equal(tag,'canvas');let source;return {getContext:()=>({fillRect(){},drawImage:s=>{source=s;actions.push(s===video?'consumer-read':'reference-read');},getImageData:(x,y,w,h)=>rgba(x,y,w,h,source===video?scene:'card')})};}};
 const win={__scanFixture:fixture,innerWidth:width,innerHeight:844,scrollX:0,scrollY:initialY,scrollTo(options){assert.deepEqual(JSON.parse(JSON.stringify(options)),{left:0,top:78,behavior:'instant'});assert.equal(elements.cameraStage.hidden,false);actions.push('scroll');if(!wrongScroll)this.scrollY=78;}};
 const context={document:doc,navigator:{mediaDevices:{getUserMedia:async()=>{assert.equal(win.scrollY,78);actions.push('getUserMedia');return stream;}}},window:win,fixture,offset:0,blocked:false,image:null,performance:{now:()=>ticks*33},requestAnimationFrame(){throw Error('unexpected explicit rAF')},setInterval:()=>1,clearInterval(){},setTimeout(fn){if(++ticks>12)throw Error('controlled native delivery deadline');if(stall!=='metadata-only'&&stall!=='stationary')count++;queueMicrotask(fn);},
  Image:class{constructor(){this.complete=false;this.naturalWidth=0;this.naturalHeight=0;}async decode(){actions.push('decode');for(let i=0;i<decodeDelay;i++)await Promise.resolve();this.complete=true;this.naturalWidth=900;this.naturalHeight=1273;}},
  draw:()=>{assert.ok(count>=1,'show cannot paint before native desk frame');imageLoaded=true;actions.push('draw');scene=stall==='desk-persistent'?'desk':stall==='incompatible'?'incompatible':'card';return Promise.resolve(true);},
  console:{log:line=>records.push(JSON.parse(line.slice('SALTA_BASELINE_TRACE '.length)))}};
 runInNewContext(showSource,context);
 const promise=runInNewContext('('+prepareHistoricalBaseline.toString()+')({src:"synthetic.png",isolated:true})',context);
 return {promise,records,actions,elements,listeners};
}
test('WEBKIT-09 exact historical page function gates fast and slow decode on native consumer desk and confirms card content',async()=>{
 for(const decodeDelay of [0,8]){
  const p=handshakeProbe({decodeDelay});await p.promise;
  assertBaselineTrace(p.records,'webkit');assert.throws(()=>assertBaselineTrace(p.records,'chromium'));assert.throws(()=>assertBaselineTrace(completedBaseline(),'webkit'));
  const r=fixture();r.baselineDiagnostics.webkit=p.records;assertWebkitDelivery(r);
  assert.equal(pendingBaselineStep(p.records),null);assert.equal(p.elements.cameraGrade.hidden,false);assert.equal(p.listeners.size,0);
  assert.ok(p.actions.indexOf('play')<p.actions.indexOf('consumer-read'));assert.ok(p.actions.indexOf('consumer-read')<p.actions.indexOf('decode'));assert.ok(p.actions.indexOf('decode')<p.actions.indexOf('draw'));
  assert.equal(p.actions.filter(x=>x==='getUserMedia').length,1);
 }
});
test('WEBKIT-09 pending play or metadata without native frames cannot show the card',()=>sandbox(async dir=>{
 const p=handshakeProbe({stall:'play'}),r={errors:[],cleanupErrors:[]},w=createWatchdog(dir,r,{operationMs:25});
 await assert.rejects(w.op('play',()=>p.promise),e=>e.code==='OMR_TIMEOUT');assert.equal(pendingBaselineStep(p.records),'video.play');assert.ok(!p.actions.includes('decode'));assert.equal(p.elements.cameraGrade.hidden,true);
 const q=handshakeProbe({stall:'metadata-only'});await assert.rejects(q.promise,/controlled native delivery deadline/);assert.ok(!q.actions.includes('decode'));assert.equal(q.elements.cameraGrade.hidden,true);
}));
test('WEBKIT-09 stationary count, stale desk pixels and incompatible consumer card all fail closed',async()=>{
 for(const stall of ['stationary','desk-persistent','incompatible']){
  const p=handshakeProbe({stall});await assert.rejects(p.promise,/controlled native delivery deadline/);assert.equal(pendingBaselineStep(p.records),'card-frame');assert.equal(p.elements.cameraGrade.hidden,true);
  assert.ok(p.records.some(x=>x.step==='first-native-frame'));assert.ok(!p.records.some(x=>x.step==='native-frame-progress'));assert.equal(p.listeners.size,0);
 }
});
test('WEBKIT-09 report evidence rejects wrong order, stale or incompatible consumer pixels and producer samples',()=>{
 assert.doesNotThrow(()=>assertCompleteReport(fixture()));
 const step=(r,s)=>r.baselineDiagnostics.webkit.find(x=>x.step===s&&x.state==='MEDIA');
 for(const mutate of [
  r=>step(r,'first-native-frame').snapshot.fixture.imageLoaded=true,
  r=>step(r,'first-native-frame').snapshot.video.receivedFrames=0,
  r=>step(r,'post-paint-native-count').snapshot.video.receivedFrames=3,
  r=>step(r,'native-frame-progress').snapshot.video.receivedFrames=2,
  r=>step(r,'native-frame-progress').content.source='producer-canvas',
  r=>step(r,'native-frame-progress').content.patches.forEach(p=>p.observed=[37,51,67]),
  r=>step(r,'native-frame-progress').content.patches[0].observed=[250,250,250],
  r=>step(r,'native-frame-progress').content.patches[0].expected=[250,250,250],
  r=>step(r,'first-native-frame').content.patches[0].observed=[0,0,0],
  r=>step(r,'native-frame-progress').content.patches.pop(),
  r=>step(r,'native-frame-progress').content.patches[0].x=400,
  r=>delete step(r,'native-frame-progress').content,
  r=>r.baselineDiagnostics.webkit=completedBaseline(),
  r=>r.manualCleanup.historical.tracks=['live']
 ]){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
});

test('WEBKIT-10 exact synchronous condition B precedes acquisition and does not add an explicit wait',async()=>{
 const p=handshakeProbe();await p.promise;
 assert.deepEqual(p.actions.slice(0,4),['dom','scroll','getUserMedia','play']);
 const prep=p.records.find(x=>x.step==='webkit-scroll-preparation');
 assert.equal(prep.scroll.afterY,78);assert.equal(prep.scroll.explicitRaf,0);
 const report=fixture();report.baselineDiagnostics.webkit=p.records;assertWebkitDelivery(report);
 // Inspect the exact intervening implementation, not an equivalent mock.
 const source=prepareHistoricalBaseline.toString();
 const section=source.slice(source.indexOf("emit('END','dom');"),source.indexOf("emit('BEGIN','getUserMedia');"));
 assert.equal((section.match(/window\.scrollTo\(/g)||[]).length,1);
 assert.doesNotMatch(section,/\bawait\b|requestAnimationFrame|setTimeout|setInterval|new Promise/);
});
test('WEBKIT-10 wrong position or initial viewport blocks acquisition, grade and card',async()=>{
 for(const options of [{wrongScroll:true},{initialY:1},{width:391}]){
  const p=handshakeProbe(options);await assert.rejects(p.promise,/WebKit condition B/);
  assert.ok(!p.actions.includes('getUserMedia'));assert.ok(!p.actions.includes('play'));assert.ok(!p.actions.includes('decode'));assert.equal(p.elements.cameraGrade.hidden,true);assert.equal(p.listeners.size,0);
 }
});
test('WEBKIT-10 final evidence requires exact condition B position, timestamps and order',()=>{
 const rows=r=>r.baselineDiagnostics.webkit,step=r=>rows(r).find(x=>x.step==='webkit-scroll-preparation');
 const mutations=[
  r=>rows(r).splice(rows(r).indexOf(step(r)),1),
  r=>rows(r).push(step(r)),
  r=>step(r).scroll.afterY=77,
  r=>step(r).scroll.beforeY=1,
  r=>step(r).scroll.viewportWidth=391,
  r=>step(r).scroll.explicitRaf=2,
  r=>step(r).scroll.behavior='smooth',
  r=>step(r).scroll.end=-1,
  r=>rows(r).find(x=>x.state==='BEGIN'&&x.step==='getUserMedia').snapshot.layout.scrollY=0,
  r=>{const s=step(r);rows(r).splice(rows(r).indexOf(s),1);rows(r).push(s);}
 ];
 for(const mutate of mutations){const r=fixture();mutate(r);assert.throws(()=>assertCompleteReport(r));}
});
