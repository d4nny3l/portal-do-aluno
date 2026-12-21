import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {appendFileSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {compareReferences} from './visual-contract.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=(cwd,...args)=>execFileSync('git',['--no-replace-objects',...args],{cwd,stdio:'pipe'});

test('DEC77-A: verificador revisado e fonte de frequência têm identidade independente',()=>{
  assert.equal(digest(git(root,'show','0f7da9c863afc656f992660fbf4d32adeb4c0bec:scripts/verify-e3-03-scope.mjs')),
    '73cb14b7e9bd749b8e421b64fbf76c23e219493fc9dd1f0f2496fd2d7e1377af');
  const previous=git(root,'show','ee047bfe506ce3830199574765b743400b47e245:stats-worker/worker.js');
  assert.equal(digest(previous),'0cb758af08663d3b745709ee8f0668a5a0ebebd4f411204056a524e5235a8df3');
  const actual=git(root,'show','0f7da9c863afc656f992660fbf4d32adeb4c0bec:stats-worker/worker.js');
  assert.equal(digest(actual),'3821eb684344e68f741dfc3e61dd4fa335a5b2f2ab07bfb11f7e4aa24beb5fe0');
  assert.deepEqual(actual,Buffer.from(previous.toString().replace(
    'nome:turma.name},ocorrencias},request);','nome:turma.name},ocorrencias:occurrences},request);')));
});

test('DEC83: independent SHA-256 of every maintained object and guard',()=>{
  const expected={
    'auth-worker/worker.js':'551b9ff0927c6a116ac7d086f1afa4a212440b2fad6484a9881593e105f90c1f',
    'auth-worker/wrangler.toml':'ad40a8d134e0b68e277587913e37aebd5c6df8230e7a428bd7c7341ad2dd5175',
    'stats-worker/worker.js':'598228ab5461cf8b9e10e49a1a2a83e366d19c86c169c1a566ce62f2ab4f80c1',
    'stats-worker/wrangler.toml':'5bf5784ec509f29b4fdd11636eba431356acfa555bd40a81b6312b8c2d625364',
    'corretor/v2/scan-safe/tests/protected-sources.test.mjs':'c3d02940eb352d8563ca3958bd32f08e1de5fb7524c5e7316ddd660ff5ff2e70',
    'scripts/verify-e3-03-scope.mjs':'e11b8fce35288cbbccc1494f437d25d5a614eb87c69b5b6b41cb52bd5c5c585f',
  };
  for(const [path,sha] of Object.entries(expected)){
    assert.equal(digest(readFileSync(join(root,path))),sha,path);
    assert.equal(digest(git(root,'show','HEAD:'+path)),sha,path);
  }
});

test('DEC77-A: somente B substitui A entre as 20 referências homologadas',()=>{
  const ref=JSON.parse(readFileSync(new URL('./visual-references.json',import.meta.url)));
  const key='chromium-390-professor-login';
  assert.equal(ref.status,'approved');
  assert.equal(ref.hashes[key],'c97a79dc02f40706d3938c41db7a66b68eec1b8c94cf0ef9417b4240f49ecdf9');
  const old={...ref.hashes,[key]:'16e738021d9d0f0226721e7d2e658ee873b179f15073fe693d03a4ed7ab99eb6'};
  assert.equal(digest(JSON.stringify(Object.entries(old).sort())),
    '870c0071801a793e5155689d50e38b483c31e5cc854322711ac69702f5374726');
  assert.deepEqual(compareReferences(ref,old),{status:'MISMATCH',compared:20,mismatches:[key]});
});

test('DEC77-A: rejeita edição adicional nos dois arquivos, inclusive após commit',()=>{
  const dir=mkdtempSync(join(tmpdir(),'salta-dec77a-'));
  const cwd=join(dir,'candidate');
  const run=()=>spawnSync(process.execPath,['--input-type=module','-e',
    "import {verifyE303Scope} from './scripts/verify-e3-03-scope.mjs'; verifyE303Scope()"
  ],{cwd,encoding:'utf8'});
  const reject=pattern=>{
    const result=run();
    assert.equal(result.status,1);
    assert.match(result.stderr,pattern);
  };
  let added=false;
  try{
    const head=git(root,'rev-parse','HEAD').toString().trim();
    git(root,'worktree','add','--detach',cwd,head);
    added=true;
    assert.equal(run().status,0);
    for(const file of ['auth-worker/worker.js', 'auth-worker/wrangler.toml', 'stats-worker/worker.js', 'stats-worker/wrangler.toml', 'corretor/v2/scan-safe/tests/protected-sources.test.mjs']){
      appendFileSync(join(cwd,file),'\n// contraprova sintética DEC77-A\n');
      reject(/E303 published protected worktree bytes changed/);
      git(cwd,'add','--',file);
      reject(/E303 published protected index bytes or modes changed/);
      git(cwd,'-c','user.name=SALTA synthetic','-c','user.email=test@example.invalid',
        '-c','core.hooksPath=/dev/null','commit','-m','Synthetic DEC77-A mutation');
      reject(/E303 published protected HEAD bytes or modes changed/);
      git(cwd,'reset','--hard',head);
      assert.equal(run().status,0);
    }
  }finally{
    try{if(added)git(root,'worktree','remove','--force',cwd)}
    finally{rmSync(dir,{recursive:true,force:true})}
  }
});
