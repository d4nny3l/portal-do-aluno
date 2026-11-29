// Owner-authorized favicon-only change; historical DESIGN-05 guard preserved.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const base='a152633e4b481006cde84cadb95f6b629a0eb52f',historical='f57e6131e6593e3c62f03be90af636a3742ab891';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const show=(rev,p)=>execFileSync('git',['show',rev+':'+p],{encoding:'utf8'});
const read=p=>readFileSync(p,'utf8');
git('merge-base','--is-ancestor',base,'HEAD');
assert.deepEqual(git('diff','--no-renames','--name-only',base,'HEAD').split('\n').sort(),[".github/workflows/test-atelie-salta-v2.yml",".github/workflows/test-design-salta-07.yml","plataforma/atelie-salta.html","plataforma/tests/atelie-salta-v2.test.mjs","plataforma/tests/atelie-salta-v3.test.mjs","plataforma/tests/atelie-salta-v4.test.mjs","plataforma/tests/atelie-salta-v5.test.mjs","scripts/verify-atelie-salta-favicon-scope.mjs","scripts/verify-atelie-salta-v2-03-browser.mjs","scripts/verify-atelie-salta-v2-04-browser.mjs","scripts/verify-atelie-salta-v2-05-browser.mjs"]);
git('diff','--check',base,'HEAD');
assert.equal(git('diff','--name-only','HEAD'),'');
assert.equal(git('diff','--cached','--name-only','HEAD'),'');
if(process.env.GITHUB_EVENT_NAME==='pull_request'){
 const e=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 assert.equal(e.pull_request.head.sha,git('rev-parse','HEAD'));
 assert.equal(e.pull_request.head.ref,'fix/atelie-official-favicon');
 assert.equal(e.pull_request.base.ref,'main');
}
const from="./atelie-salta-v2-favicon-c.svg",to="../favicon.svg",fromRe="\\.\\/atelie-salta-v2-favicon-c\\.svg",toRe="\\.\\.\\/favicon\\.svg";
for(const p of ["plataforma/atelie-salta.html","plataforma/tests/atelie-salta-v2.test.mjs","plataforma/tests/atelie-salta-v3.test.mjs","plataforma/tests/atelie-salta-v4.test.mjs","plataforma/tests/atelie-salta-v5.test.mjs","scripts/verify-atelie-salta-v2-03-browser.mjs","scripts/verify-atelie-salta-v2-04-browser.mjs","scripts/verify-atelie-salta-v2-05-browser.mjs"]){
 const src=show(base,p),a=p.includes('.test.mjs')?fromRe:from,b=p.includes('.test.mjs')?toRe:to;
 assert.equal(src.split(a).length,2,p+' single change');
 assert.equal(read(p),src.replace(a,b),p+' exact reference/assertion change');
}
assert.equal(read('.github/workflows/test-atelie-salta-v2.yml'),show(base,'.github/workflows/test-atelie-salta-v2.yml').replaceAll('node scripts/verify-atelie-salta-v2-scope.mjs','node scripts/verify-atelie-salta-favicon-scope.mjs'));
assert.equal(read('.github/workflows/test-design-salta-07.yml'),show('fd07174c0b3024a7b02ddfb1603bc9f615cf0149','.github/workflows/test-design-salta-07.yml'));
for(const p of ['favicon.svg','plataforma/salta-visual/SALTA-logo-oficial.svg'])assert.equal(git('rev-parse','HEAD:'+p),'bbcfd86224bac51875b564ec6769e0f83dc41498');
assert.equal(git('rev-parse','HEAD:scripts/verify-atelie-salta-v2-scope.mjs'),git('rev-parse',base+':scripts/verify-atelie-salta-v2-scope.mjs'));
const dir=mkdtempSync(join(tmpdir(),'salta-atelier-historical-'));
try{
 git('worktree','add','--detach',dir,historical);
 execFileSync(process.execPath,['scripts/verify-atelie-salta-v2-scope.mjs'],{cwd:dir,env:{...process.env,GITHUB_EVENT_NAME:'historical'},stdio:'inherit'});
}finally{try{git('worktree','remove','--force',dir)}finally{rmSync(dir,{recursive:true,force:true})}}
console.log('Atelier favicon-only scope PASS; historical guard unchanged and executed.');
