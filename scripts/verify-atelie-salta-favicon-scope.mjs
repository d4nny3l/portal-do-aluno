// Owner-authorized favicon-only change; historical DESIGN-05 guard preserved.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const base='329d238e85f331b846aa84a43bfbee2f9a9eb7ed',historical='f57e6131e6593e3c62f03be90af636a3742ab891';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const show=(rev,p)=>execFileSync('git',['show',rev+':'+p],{encoding:'utf8'});
const read=p=>readFileSync(p,'utf8');
git('merge-base','--is-ancestor',base,'HEAD');
assert.deepEqual(git('diff','--no-renames','--name-only',base,'HEAD').split('\n').sort(),[".github/workflows/test-atelie-salta-v2.yml","plataforma/atelie-salta.html","plataforma/tests/atelie-salta-v2.test.mjs","plataforma/tests/atelie-salta-v3.test.mjs","plataforma/tests/atelie-salta-v4.test.mjs","plataforma/tests/atelie-salta-v5.test.mjs","plataforma/tests/design-salta-07-brand.test.mjs","scripts/verify-atelie-salta-favicon-scope.mjs","scripts/verify-atelie-salta-v2-03-browser.mjs","scripts/verify-atelie-salta-v2-04-browser.mjs","scripts/verify-atelie-salta-v2-05-browser.mjs"]);
git('diff','--check',base,'HEAD');
assert.equal(git('diff','--name-only','HEAD'),'');
assert.equal(git('diff','--cached','--name-only','HEAD'),'');
if(process.env.GITHUB_EVENT_NAME==='pull_request'){
 const e=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 assert.equal(e.pull_request.head.sha,git('rev-parse','HEAD'));
 assert.equal(e.pull_request.head.ref,'fix/atelie-official-favicon-current');
 assert.equal(e.pull_request.base.ref,'main');
 assert.equal(e.pull_request.base.sha,base,'Current PR base must be reviewed before it changes');
 assert.equal(e.pull_request.draft,true,'Keep favicon candidate in draft until verified');
}
const from="./atelie-salta-v2-favicon-c.svg",to="../favicon.svg",fromRe="\\.\\/atelie-salta-v2-favicon-c\\.svg",toRe="\\.\\.\\/favicon\\.svg";
for(const p of ["plataforma/atelie-salta.html","plataforma/tests/atelie-salta-v2.test.mjs","plataforma/tests/atelie-salta-v3.test.mjs","plataforma/tests/atelie-salta-v4.test.mjs","plataforma/tests/atelie-salta-v5.test.mjs","scripts/verify-atelie-salta-v2-03-browser.mjs","scripts/verify-atelie-salta-v2-04-browser.mjs","scripts/verify-atelie-salta-v2-05-browser.mjs"]){
 const src=show(base,p),a=p.includes('.test.mjs')?fromRe:from,b=p.includes('.test.mjs')?toRe:to;
 assert.equal(src.split(a).length,2,p+' single change');
 assert.equal(read(p),src.replace(a,b),p+' exact reference/assertion change');
}
const brandTest='plataforma/tests/design-salta-07-brand.test.mjs';
const historicBrandAssert=String.raw`assert.match(read('plataforma/atelie-salta.html','utf8'),/atelie-salta-v2-favicon-c\.svg/);`;
const candidateBrandAssert=String.raw`assert.match(read('plataforma/atelie-salta.html','utf8'),/<link rel="icon" type="image\/svg\+xml" href="\.\.\/favicon\.svg">/);`;
const brandBefore=show(base,brandTest);
assert.equal(brandBefore.split(historicBrandAssert).length,2,'single global brand assertion');
assert.equal(read(brandTest),brandBefore.replace(historicBrandAssert,candidateBrandAssert),'global brand guard changes only the Ateliê rel=icon assertion');
const atelieWorkflow='.github/workflows/test-atelie-salta-v2.yml';
const workflowBefore=show(base,atelieWorkflow);
const originalCall='node scripts/verify-atelie-salta-v2-scope.mjs';
const focalCall='node scripts/verify-atelie-salta-favicon-scope.mjs';
assert.equal(workflowBefore.split(originalCall).length,3,'exactly two historical guard call sites');
assert.equal(read(atelieWorkflow),workflowBefore.replaceAll(originalCall,focalCall),'preserve workflow apart from focal guard call sites');
const designWorkflow='.github/workflows/test-design-salta-07.yml';
assert.equal(git('rev-parse','HEAD:'+designWorkflow),git('rev-parse',base+':'+designWorkflow));
const historicalGuard='scripts/verify-atelie-salta-v2-scope.mjs';
assert.equal(git('rev-parse',historical+':'+historicalGuard),'7e732d28eec8e646fdc05fe820968fe26fb2d18a');
assert.equal(git('rev-parse','HEAD:plataforma/atelie-salta-v2-favicon-c.svg'),'ac7197e7c05706070bc93e9f4186d574ef92f4e5');
for(const p of ['favicon.svg','plataforma/salta-visual/SALTA-logo-oficial.svg'])assert.equal(git('rev-parse','HEAD:'+p),'bbcfd86224bac51875b564ec6769e0f83dc41498');
assert.equal(git('rev-parse','HEAD:scripts/verify-atelie-salta-v2-scope.mjs'),git('rev-parse',base+':scripts/verify-atelie-salta-v2-scope.mjs'));
const dir=mkdtempSync(join(tmpdir(),'salta-atelier-historical-'));
try{
 git('worktree','add','--detach',dir,historical);
 execFileSync(process.execPath,['scripts/verify-atelie-salta-v2-scope.mjs'],{cwd:dir,env:{...process.env,GITHUB_EVENT_NAME:'historical'},stdio:'inherit'});
}finally{try{git('worktree','remove','--force',dir)}finally{rmSync(dir,{recursive:true,force:true})}}
console.log('Atelier favicon-only scope PASS; historical guard unchanged and executed.');
