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
node() {
  case "$1" in
    --input-type=module)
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
function simulate({ancestry=0,integrity=0,correction=1,scan=1,harness=0}={}){
 const result=spawnSync('bash',['-e','-c',stubs+'\n'+selector],{encoding:'utf8',env:{PATH:process.env.PATH,RUNNER_TEMP:'/synthetic',ANCESTRY:String(ancestry),INTEGRITY:String(integrity),CORRECTION:String(correction),SCAN:String(scan),HARNESS:String(harness)}});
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
