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
  assert.equal(digest(readFileSync(join(root,'scripts/verify-e3-03-scope.mjs'))),
    '73cb14b7e9bd749b8e421b64fbf76c23e219493fc9dd1f0f2496fd2d7e1377af');
  const previous=git(root,'show','ee047bfe506ce3830199574765b743400b47e245:stats-worker/worker.js');
  assert.equal(digest(previous),'0cb758af08663d3b745709ee8f0668a5a0ebebd4f411204056a524e5235a8df3');
  const actual=readFileSync(join(root,'stats-worker/worker.js'));
  assert.equal(digest(actual),'3821eb684344e68f741dfc3e61dd4fa335a5b2f2ab07bfb11f7e4aa24beb5fe0');
  assert.deepEqual(actual,Buffer.from(previous.toString().replace(
    'nome:turma.name},ocorrencias},request);','nome:turma.name},ocorrencias:occurrences},request);')));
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
    for(const file of ['stats-worker/worker.js','corretor/v2/scan-safe/tests/protected-sources.test.mjs']){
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
