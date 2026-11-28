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
import {createWatchdog,assertCompleteReport} from '../corretor/v2/scan-safe/tests/official-browser.mjs';
const fixture=()=>({completedEngines:['chromium','webkit'],completedCycles:Array.from({length:100},(_,i)=>i+1),performance:{count:100,memory:Array.from({length:100},(_,i)=>({cycle:i+1}))},versions:{chromium:'synthetic',webkit:'synthetic'},results:['chromium','webkit'].flatMap(name=>[...[320,390,768,1440].map(width=>({name,width,geometry:{}})),{name,directReplacementAccepted:true}]),serverClosed:true,cleanupComplete:true,errors:[],cleanupErrors:[]});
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
