// COR-E3-03: exact successor, with real immutable historical checkout evidence.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync,lstatSync,readlinkSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
export const E303_BASE='aa1c8faeef8003272b399679524f1ed1efd1c674';
const historical='65875ce5716bf6164c5b5bfd43545845372a82e2';
const self='scripts/verify-e3-03-scope.mjs';
const ciPredecessor='ff7f134ffde68907c2ef791a544e8f5d77aba5cb',ciPredecessorTree='1830b698d76a84786d39b81fa62158c966215970',ciPredecessorGuard='db98e8e16f426df9371add92164105052b121f95';
const ciPaths=Object.freeze(["scripts/verify-correction-local-scope.mjs",".github/workflows/test-design-salta-09.yml",".github/workflows/test-pilot-pages-isolated.yml","scripts/verify-cor-limpeza-browser.mjs","corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs","scripts/verify-e3-03-scope.mjs"]);
const ciComplementPredecessor='49c74bf6930248da1b4caec9e145171d8b3b57a4',ciComplementTree='b466426004108261f51847ec27e5eccba141de10',ciComplementGuard='7747c432ececd952951d8d048e248a62090e9e94';
const ciComplementPaths=Object.freeze(['assessments-service/tests/build.test.mjs',self]);
const pins=Object.freeze(/* PINS */{
  ".github/workflows/test-assessments-embedded.yml": "2f45fd8862624137fe39e6b342589c8438883493",
  ".github/workflows/test-e3-03.yml": "aaab9c521f215f11a1ef679af37246e4c50701b0",
  "assessments-service/build.mjs": "9679167a8211307ebc33ceb7088538e50331f523",
  "assessments-service/definition.mjs": "5d6e66d9f60773b080e5348b7f32d929c5527c39",
  "assessments-service/dependencies.json": "4e3f146a44b09ad78e32609df52d13d258b5c795",
  "assessments-service/integrity.mjs": "72c06e1b69ec42f04f26eb280287aa59e2c51266",
  "assessments-service/tests/build.test.mjs": "93b8774f4fd0cd285770c75a3ab30fb21c70433f",
  "assessments-service/tests/lifecycle-d1.integration.mjs": "09ce18615b82a9e9d05046b508fa3086abb4953d",
  "assessments-service/tests/multi-key-browser.mjs": "bf67e1482aa4d07c79f91f1304de80d1e65370f2",
  "assessments-service/tests/multi-key.test.mjs": "3a0c4257c9411e66b96d2a843ba35717fb567c86",
  "assessments-service/worker.mjs": "60b038c66caa5860844886c2fe7d13032b749b00",
  "corretor/v2/assessments/key-set.mjs": "3dd609282297284d1b296b8d24659521ebbe3a95",
  "corretor/v2/assessments/private-client.mjs": "d2420e9a62dfe210b3507eb02fd4c29bfa9b93d7",
  "corretor/v2/assessments/private-contract-adapter.mjs": "4da0d7bb21c9e262fed8f36718f45b8a01023ad6",
  "corretor/v2/assessments/private-library.mjs": "8889a04c47ebd949efee7684f45e9e7c288b3176",
  "corretor/v2/scan-safe/tests/protected-sources.test.mjs": "dcb01eef6979edcf1ed414b414c3262a3563c153",
  "docs/avaliacoes/COR_E3_KEY_SET.md": "4d8a476d0d44833fa13e2f2b5d23dbfcd64191a2",
  "plataforma/avaliacoes-biblioteca.mjs": "6b4524e69fd15ba79aee17b453fc57dd005109fd",
  "plataforma/corretor-gabaritos.mjs": "e738fa54ac4714cd4bdd69030eaa11f173802b24",
  "plataforma/corretor-v2.html": "7a87cece35c7affaa427b91de71b81c82cc23725",
  "plataforma/tests/avaliacoes-biblioteca-unificada.test.mjs": "c55a32fcb5670da4fc6924c0f41d4bd7ddf23c83",
  "plataforma/tests/design-salta-09.test.mjs": "95c5ee91d41763cca22ac370c23f08fc0254c1e4",
  "plataforma/tests/multi-key-private.test.mjs": "faffc0522953e3e538fecdc472378c07cf9caf51",
  "plataforma/tests/piloto-avaliacoes-isolado.test.mjs": "7f69e1e299f8f9ed81181d62cad737a4bff776cd",
  "scripts/verify-correction-local-scope.mjs": "2f06726d881f9b61bb42ea4e622f8cbc1c919c63",
  ".github/workflows/test-design-salta-09.yml": "aeeadd404f5f86d13abfe64ba605cfa5a9113122",
  ".github/workflows/test-pilot-pages-isolated.yml": "77ebbe88042ec4a91cb2c202d1efead4599a8dd0",
  "scripts/verify-cor-limpeza-browser.mjs": "e9a6eae7a2d840c396647f2618c58409cf0c9b1f",
  "corretor/v2/scan-safe/tests/correction-local-integrated-guard.test.mjs": "380cdfb0da265850c93518af733f79deee8e4cb6"
});
export function isE303(){try{if(git('rev-parse','HEAD')===E303_BASE)return false;execFileSync('git',['merge-base','--is-ancestor',E303_BASE,'HEAD'],{cwd:root,stdio:'ignore'});return true}catch{return false}}
export function assertE303Context(e){assert.equal(e?.pull_request?.number,180);assert.equal(e?.repository?.full_name,'d4nny3l/portal-do-aluno');assert.equal(e?.pull_request?.head?.ref,'codex/cor-e3-03');assert.equal(e?.pull_request?.head?.repo?.full_name,'d4nny3l/portal-do-aluno');assert.equal(e?.pull_request?.base?.repo?.full_name,'d4nny3l/portal-do-aluno');assert.equal(e?.pull_request?.base?.ref,'main');assert.equal(e?.pull_request?.base?.sha,E303_BASE);assert.equal(e?.pull_request?.head?.sha,git('rev-parse','HEAD'));}
export function verifyE303Matrix(matrix){
 const before=JSON.parse(git('show',E303_BASE+':assessments-service/dependencies.json')),after=structuredClone(matrix);
 assert.equal(after.stage,'cor-e3-03');assert.equal(after.integrationBase,E303_BASE);
 assert.match(after.expectedBundleSha256,/^[0-9a-f]{64}$/);assert.notEqual(after.expectedBundleSha256,before.expectedBundleSha256);
 delete after.stage;delete after.integrationBase;after.expectedBundleSha256=before.expectedBundleSha256;
 for(const path of ['assessments-service/definition.mjs','assessments-service/worker.mjs']){
  const a=after.inputs.find(r=>r.path===path),b=before.inputs.find(r=>r.path===path);assert.equal(a.comparison,'modified');assert.match(a.candidateBlob,/^[0-9a-f]{40}$/);assert.match(a.sha256,/^[0-9a-f]{64}$/);assert.equal(a.candidateBlob,git('hash-object',path));assert.equal(a.sha256,createHash('sha256').update(readFileSync(join(root,path))).digest('hex'));
  a.comparison=b.comparison;a.candidateBlob=b.candidateBlob;a.sha256=b.sha256;
 }
 assert.deepEqual(after,before);return true;
}

const published='ee047bfe506ce3830199574765b743400b47e245';
const audited='e9ad2b060b38da3388f0274069481f03e4dbee54';
const publishedTree='49903f111734ae95764e120eb00ddedf153d88c4';
const archivedGuard='8093476274a100213cfe38038c5d2bb0bfe214f8';
// Freeze all permanent protected trees (including their historical test exceptions)
// plus the nominal E3 paths. Apply only the versioned transitions below.
const publishedProtected=Object.freeze([...new Set([
 ...Object.keys(pins),'plataforma/salta-visual/corretor.css','corretor/v2','laboratorio',
 'auth-worker','stats-worker','assessments-service','plataforma/corretor-v2.css',
 'plataforma/avaliacoes-biblioteca.css'
])]);
const publishedGit=(...args)=>execFileSync('git',['--no-replace-objects',...args],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:16_000_000});
const recs=output=>output.split('\0').filter(Boolean);
function onPublishedLineage(){
 try{publishedGit('merge-base','--is-ancestor',published,'HEAD');return true}
 catch(error){if(error.status===1)return false;throw error}
}
// DEC77-A (#233, PR #234): exact post-publication transitions, never a
// path exemption. Historical pins and the nominal PR #180 lane stay intact.
const dec77a=Object.freeze([
 Object.freeze({path:'stats-worker/worker.js',
  before:'b313daa6e73f91039f308ac44ec31222680eb195',after:'deef12b71ec7bd67fb4f4eddaa466229f637df2c'}),
 Object.freeze({path:'corretor/v2/scan-safe/tests/protected-sources.test.mjs',
  before:'dcb01eef6979edcf1ed414b414c3262a3563c153',after:'7e3a0abaa2d32bf6f5b9b79f851df9c8fbfba466'})
]);
// DEC83: an ordered transition from the exact DEC77-A tree. Never an exemption.
const dec83=Object.freeze([
 Object.freeze({path:'auth-worker/worker.js',before:'66d2c111f0ba2faff8079e8a5b36d4c3462e47ca',after:'0137ef980e1ce470ef898a0ab8e3cf904d7933d6'}),
 Object.freeze({path:'auth-worker/wrangler.toml',before:'a31402793fa8e9da86cfbdf9718ef78f8757e00f',after:'dc87f58570def8fef0bc0c9359bcb9c3ef5e2085'}),
 Object.freeze({path:'stats-worker/worker.js',before:'deef12b71ec7bd67fb4f4eddaa466229f637df2c',after:'2d5ccbd2131f2b0dc6d8faca81963decae6a62de'}),
 Object.freeze({path:'stats-worker/wrangler.toml',before:'be05e804f654afd7b6ebe9da7aeb1b4aafdc50b9',after:'ef34e45aeb4ba17603f39297e2e6a889b9ead75f'}),
 Object.freeze({path:'corretor/v2/scan-safe/tests/protected-sources.test.mjs',before:'7e3a0abaa2d32bf6f5b9b79f851df9c8fbfba466',after:'7f700fc10600051a28e524624881d12af7ee8043'})
]);
function maintainedTree(archived){
 const expected=[...archived];
 for(const {path,before,after} of [...dec77a,...dec83]){
  const index=expected.indexOf('100644 blob '+before+'\t'+path);
  assert.notEqual(index,-1,'E303 maintenance historical entry missing: '+path);
  expected[index]='100644 blob '+after+'\t'+path;
 }
 return expected;
}
function verifyPublishedScope(){
 const head=publishedGit('rev-parse','HEAD').trim();
 assert.equal(publishedGit('rev-list','--parents','-n','1',published).trim(),[published,E303_BASE,audited].join(' '),'E303 exact published merge parents');
 for(const revision of [published,audited]){
  assert.equal(publishedGit('rev-parse',revision+'^{tree}').trim(),publishedTree,'E303 exact archived tree');
  assert.equal(publishedGit('rev-parse',revision+':'+self).trim(),archivedGuard,'E303 exact archived guard');
 }
 const tree=(revision,paths)=>recs(publishedGit('ls-tree','-r','-z',revision,'--',...paths));
 const baseline=maintainedTree(tree(published,publishedProtected));
 assert.deepEqual(tree(head,publishedProtected),baseline,'E303 published protected HEAD bytes or modes changed');
 const current=[...baseline,...tree(head,[self])];
 const indexExpected=current.map(entry=>{
  const [metadata,path]=splitEntry(entry);
  const [mode,kind,blob]=metadata.split(' ');
  assert.equal(kind,'blob','E303 published protected path must be a tracked file: '+path);
  return `${mode} ${blob} 0\t${path}`;
 }).sort();
 assert.equal(tree(head,[self]).length,1,'E303 published checker must be tracked');
 const index=recs(publishedGit('ls-files','--stage','-z','--',...publishedProtected,self)).sort();
 assert.deepEqual(index,indexExpected,'E303 published protected index bytes or modes changed');
 // Keep historical Git cleanliness semantics: ignored dependency/build artifacts are not source.
 assert.deepEqual(recs(publishedGit('ls-files','--others','--exclude-standard','-z','--',...publishedProtected,self)),[],'E303 published protected non-ignored untracked path');
 const realRoot=realpathSync(root);
 for(const entry of current){
  const [metadata,path]=splitEntry(entry);
  const [mode,,blob]=metadata.split(' ');
  const file=join(root,path);
  assert.equal(realpathSync(join(file,'..')),join(realRoot,path,'..'),'E303 published protected parent path changed: '+path);
  const stat=lstatSync(file);
  const actualMode=stat.isSymbolicLink()?'120000':(stat.isFile()?((stat.mode&0o100)?'100755':'100644'):null);
  assert.equal(actualMode,mode,'E303 published protected worktree mode changed: '+path);
  if(path===self)assert.equal(mode,'100644','E303 published checker mode changed');
  const bytes=stat.isSymbolicLink()?readlinkSync(file,{encoding:'buffer'}):readFileSync(file);
  const actualBlob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.equal(actualBlob,blob,'E303 published protected worktree bytes changed: '+path);
 }
 verifyE303Matrix(JSON.parse(readFileSync(join(root,'assessments-service/dependencies.json'),'utf8')));
 return true;
}
function splitEntry(entry){
 const sep=entry.indexOf('\t');
 return [entry.slice(0,sep),entry.slice(sep+1)];
}
function isPr180Event(){
 if(process.env.GITHUB_EVENT_NAME!=='pull_request'&&process.env.GITHUB_EVENT_NAME!=='pull_request_target')return false;
 const e=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 return e?.number===180||e?.pull_request?.number===180||e?.pull_request?.head?.ref==='codex/cor-e3-03';
}

export function verifyE303Scope(){
 if(onPublishedLineage()&&!isPr180Event())return verifyPublishedScope();
 assert.ok(isE303(),'E303 authorized base ancestry');
 assert.equal(git('rev-parse',ciPredecessor+'^{tree}'),ciPredecessorTree,'E303 CI exact predecessor tree');
 assert.equal(git('rev-parse',ciPredecessor+':'+self),ciPredecessorGuard,'E303 CI exact predecessor guard');
 assert.equal(git('rev-list','--parents','-n','1',ciComplementPredecessor),ciComplementPredecessor+' '+ciPredecessor,'E303 CI exact historical candidate parent');
 assert.deepEqual(git('diff','--no-renames','--name-only',ciPredecessor,ciComplementPredecessor).split('\n').filter(Boolean).sort(),[...ciPaths].sort(),'E303 CI exact historical incremental delta');
 assert.equal(git('rev-parse',ciComplementPredecessor+'^{tree}'),ciComplementTree,'E303 CI complement exact predecessor tree');
 assert.equal(git('rev-parse',ciComplementPredecessor+':'+self),ciComplementGuard,'E303 CI complement exact predecessor guard');
 assert.equal(git('rev-list','--parents','-n','1','HEAD'),git('rev-parse','HEAD')+' '+ciComplementPredecessor,'E303 CI complement exact candidate parent');
 assert.deepEqual(git('diff','--no-renames','--name-only',ciComplementPredecessor,'HEAD').split('\n').filter(Boolean).sort(),[...ciComplementPaths].sort(),'E303 CI complement exact incremental delta');
 if(process.env.GITHUB_ACTIONS){assert.equal(process.env.GITHUB_EVENT_NAME,'pull_request');assertE303Context(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')));}
 const paths=git('diff','--name-only',E303_BASE,'HEAD').split('\n').filter(Boolean).sort();assert.deepEqual(paths,[...Object.keys(pins),self].sort(),'E303 exact delta');
 assert.equal(git('status','--porcelain','--untracked-files=all'),'','E303 clean candidate');
 for(const [path,pin] of Object.entries({...pins,[self]:git('rev-parse','HEAD:'+self)})){
  assert.equal(git('rev-parse','HEAD:'+path),pin,'E303 HEAD '+path);assert.equal(git('rev-parse',':'+path),pin,'E303 index '+path);assert.equal(git('hash-object',path),pin,'E303 worktree '+path);assert.equal(git('ls-tree','HEAD','--',path).split(' ')[0],'100644');assert.ok(lstatSync(join(root,path)).isFile());
 }
 verifyE303Matrix(JSON.parse(readFileSync(join(root,'assessments-service/dependencies.json'),'utf8')));return true;
}
let historicalEvidence;
export function e303HistoricalEvidence(){
 if(historicalEvidence)return structuredClone(historicalEvidence);
 const dir=mkdtempSync(join(tmpdir(),'salta-e303-history-')),checkout=join(dir,'approved');
 try{
  assert.equal(git('rev-parse',E303_BASE+'^2'),historical);assert.equal(git('rev-parse',E303_BASE+'^{tree}'),git('rev-parse',historical+'^{tree}'));
  execFileSync('git',['worktree','add','--detach',checkout,historical],{cwd:root,stdio:'pipe'});
  const uri=pathToFileURL(join(checkout,'scripts/verify-correction-local-scope.mjs')).href;
  const script=`import {collectCorrectionLocalIntegratedEvidence,assertCorrectionLocalIntegratedEvidence} from ${JSON.stringify(uri)};const e=collectCorrectionLocalIntegratedEvidence();assertCorrectionLocalIntegratedEvidence(e);process.stdout.write(JSON.stringify(e));`;
  historicalEvidence=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script],{cwd:checkout,encoding:'utf8',maxBuffer:30_000_000}));
  return structuredClone(historicalEvidence);
 }finally{try{execFileSync('git',['worktree','remove',checkout],{cwd:root,stdio:'pipe'})}finally{rmSync(dir,{recursive:true,force:true});}}
}
