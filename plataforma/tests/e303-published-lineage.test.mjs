import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {appendFileSync,chmodSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import testRunner from 'node:test';
import {assertE303Context,verifyE303Scope} from '../../scripts/verify-e3-03-scope.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const protectedPath='plataforma/corretor-v2.html';
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const run=(cwd,env=process.env)=>spawnSync(process.execPath,['--input-type=module','-e',
 "import {verifyE303Scope} from './scripts/verify-e3-03-scope.mjs'; if(verifyE303Scope()!==true)process.exitCode=1"
],{cwd,env,encoding:'utf8'});
const failed=(result,message)=>{
 assert.equal(result.error,undefined);
 assert.notEqual(result.status,0,result.stdout);
 assert.match(result.stderr,message);
};
testRunner('E303 published-lineage guard accepts this real successor and retains strict #180 context',()=>{
 assert.equal(verifyE303Scope(),true);
 assert.throws(()=>assertE303Context({pull_request:{number:181}}));
 assert.throws(()=>assertE303Context({pull_request:{number:180,head:{ref:'codex/cor-e3-03'}}}));
});
testRunner('E303 nominal #180 metadata cannot select the published lane',()=>{
 const dir=mkdtempSync(join(tmpdir(),'salta-e303-nominal-'));
 try{
  const eventPath=join(dir,'negative-event.json');
  const env={...process.env,GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'pull_request',GITHUB_EVENT_PATH:eventPath};
  for(const pull_request of [{number:180,head:{ref:'fix/other'}},{number:182,head:{ref:'codex/cor-e3-03'}}]){
   writeFileSync(eventPath,JSON.stringify({pull_request}));
   failed(run(root,env),/E303 CI complement exact candidate parent/);
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});
testRunner('E303 published-lineage guard rejects committed, indexed, local, mode and untracked protected changes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'salta-e303-published-'));
 const cwd=join(dir,'candidate');
 let added=false;
 try{
  const head=git(root,'rev-parse','HEAD');
  git(root,'worktree','add','--detach',cwd,head);added=true;
  assert.equal(run(cwd).status,0);
  const file=join(cwd,protectedPath);
  appendFileSync(file,'\n<!-- synthetic guard regression fixture -->\n');
  failed(run(cwd),/E303 published protected worktree bytes changed/);
  git(cwd,'add','--',protectedPath);
  failed(run(cwd),/E303 published protected index bytes or modes changed/);
  git(cwd,'-c','user.name=SALTA synthetic test','-c','user.email=synthetic@example.invalid','-c','core.hooksPath=/dev/null','commit','-m','Synthetic guard fixture');
  failed(run(cwd),/E303 published protected HEAD bytes or modes changed/);
  git(cwd,'reset','--hard',head);
  chmodSync(file,0o755);
  failed(run(cwd),/E303 published protected worktree mode changed/);
  chmodSync(file,0o644);
  const extra=join(cwd,'corretor/v2/e303-synthetic-untracked.txt');
  writeFileSync(extra,'synthetic');
  failed(run(cwd),/E303 published protected non-ignored untracked path/);
  rmSync(extra);
  assert.equal(run(cwd).status,0);
  // Keep the new checker file in this disposable checkout, but move it to
  // the pre-E3 base: a copy of the checker cannot create published ancestry.
  const checker='scripts/verify-e3-03-scope.mjs';
  const implementation=readFileSync(join(cwd,checker));
  git(cwd,'checkout','--detach','aa1c8faeef8003272b399679524f1ed1efd1c674');
  writeFileSync(join(cwd,checker),implementation);
  failed(run(cwd),/E303 authorized base ancestry/);
 }finally{
  try{if(added)git(root,'worktree','remove','--force',cwd)}
  finally{rmSync(dir,{recursive:true,force:true})}
 }
});
