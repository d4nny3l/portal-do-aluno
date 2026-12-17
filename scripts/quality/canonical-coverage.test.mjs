import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {normalizeV8,readV8,canonicalReport,verifyBranchLocations,functionCoverageMatrix} from './canonical-coverage.mjs';

function fixture(t){
  const root=mkdtempSync(path.join(tmpdir(),'dec65-canonical-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file='calc.mjs',text='export function calc(x){if(x){return 1;}return 2;}\n';
  writeFileSync(path.join(root,file),text);
  const sha256=createHash('sha256').update(text).digest('hex');
  return {root,file,text,manifest:new Map([[file,{sha256,blob:createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex'),physicalLines:2}]]),tracked:new Set([file])};
}
test('DEC65-A V8 conserva URL original e valida fonte e intervalos antes da consolidação',t=>{
  const {root,file,text,manifest}=fixture(t);
  const url=pathToFileURL(path.join(root,file)).href;
  const script={scriptId:'1',url,functions:[{functionName:'',isBlockCoverage:true,ranges:[{startOffset:0,endOffset:text.length,count:1}]}]};
  const p={result:[script,{...script,url:url+'?v=1'}]};
  const r=normalizeV8([p],root,manifest);
  assert.equal(r.normalized.length,2);
  assert.deepEqual(r.sourceEvidence[file].urls,[url,url+'?v=1']);
  assert.ok(r.normalized.every(p=>p.result[0].url===url));
  assert.throws(()=>normalizeV8([{result:[{...script,functions:[{...script.functions[0],ranges:[{startOffset:0,endOffset:text.length+1,count:1}]}]}]}],root,manifest),/extensão/);
  writeFileSync(path.join(root,file),text+' ');
  assert.throws(()=>normalizeV8([p],root,manifest),/blob divergente/);
});
test('DEC65-A LCOV canônico exercita ramos complementares de imports versionados sem somar denominadores',t=>{
  const {root,file,manifest,tracked}=fixture(t);
  const cli=process.env.SALTA_C8_CLI;
  assert.ok(cli,'SALTA_C8_CLI deve estar configurado; sem SKIP');
  function measure(both){
    const dir=path.join(root,both?'both':'one');mkdirSync(dir);
    const testFile=path.join(root,'case.test.mjs');
    writeFileSync(testFile,"import {test} from 'node:test';import {calc} from './calc.mjs';import {calc as other} from './calc.mjs?v=1';test('branch',()=>{calc(true);other("+(!both)+");});\n");
    const raw=path.join(dir,'raw');mkdirSync(raw);
    const lcov=path.join(dir,'native.info');
    const r=spawnSync(process.execPath,['--test','--experimental-test-coverage','--test-reporter=tap','--test-reporter-destination=stdout','--test-reporter=lcov','--test-reporter-destination='+lcov,testFile],{cwd:root,encoding:'utf8',timeout:15000,env:{PATH:process.env.PATH,NODE_V8_COVERAGE:raw}});
    assert.equal(r.status,0,r.stderr);
    const nativeLcov=readFileSync(lcov,'utf8');
    assert.equal([...nativeLcov.matchAll(/^SF:.*calc\.mjs$/gm)].length,2);
    const c=canonicalReport({processes:readV8(raw),root,manifest,tracked,nativeLcov,work:path.join(dir,'canonical'),cli});
    assert.equal(c.sourceEvidence[file].urls.length,2);
    assert.equal(c.records.size,1);
    return c.records.get(file);
  }
  const one=measure(false),both=measure(true);
  assert.ok(one.BRH<one.BRF,'um ramo deve permanecer não exercitado');
  assert.equal(both.BRH,both.BRF,'ramos complementares devem ser exercitados');
  assert.ok(both.BRF>=one.BRF,'não encolher denominador para simular cobertura');
});

test('DEC66-A detecta troca de hits entre ramos mesmo com os totais iguais',t=>{
  const {root,file,manifest}=fixture(t);
  const loc=(start,end)=>({start:{line:1,column:start},end:{line:1,column:end}});
  const data={[path.join(root,file)]:{branchMap:{0:{line:1,locations:[loc(0,5)]},1:{line:1,locations:[loc(5,10)]}},b:{0:[1],1:[0]}}};
  const lcov='SF:'+file+'\nBRDA:1,0,0,1\nBRDA:1,1,0,0\nend_of_record\n';
  assert.equal(verifyBranchLocations(lcov,data,root,manifest)[file].branches,2);
  assert.throws(()=>verifyBranchLocations(lcov.replace('1,0,0,1','1,0,0,0').replace('1,1,0,0','1,1,0,1'),data,root,manifest),/identidade/);
  data[path.join(root,file)].branchMap[1].locations=[loc(0,5)];
  assert.throws(()=>verifyBranchLocations(lcov,data,root,manifest),/repetida/);
});

test('DEC66-A matriz de funções não confunde fonte ausente com função não exercitada',t=>{
  const {root,file,manifest}=fixture(t);
  manifest.set('other.mjs',{sha256:'0'.repeat(64),blob:'0'.repeat(40),physicalLines:1});
  const loc={start:{line:1,column:0},end:{line:1,column:5}};
  const j={[path.join(root,file)]:{fnMap:{0:{name:'a',loc},1:{name:'b',loc}},f:{0:1,1:0}}};
  const m=functionCoverageMatrix(j,root,manifest);
  assert.deepEqual(m.domains['outros-js-rastreados'],{measuredFiles:1,unmeasuredFiles:1,covered:1,total:2});
  assert.equal(m.files[file].functions[1].status,'MEASURED_UNEXERCISED');
  assert.equal(m.files['other.mjs'].functions,null);
  delete j[path.join(root,file)].f[1];
  assert.throws(()=>functionCoverageMatrix(j,root,manifest),/sem identidade/);
});

test('DEC66-A preserva coordenada c8 de início no limite entre linhas sem confundi-la com coluna zero',t=>{
  const {root,file,manifest}=fixture(t);
  const loc=column=>({start:{line:2,column},end:{line:2,column:0}});
  const j={[path.join(root,file)]:{branchMap:{0:{line:2,locations:[loc(-1)]},1:{line:2,locations:[loc(0)]}},b:{0:[1],1:[0]}}};
  const raw='SF:'+file+'\nBRDA:2,0,0,1\nBRDA:2,1,0,0\nend_of_record\n';
  const v=verifyBranchLocations(raw,j,root,manifest)[file];
  assert.equal(v.locations,2);
  assert.equal(v.boundaryStarts,1);
  j[path.join(root,file)].branchMap[0].locations=[loc(-2)];
  assert.throws(()=>verifyBranchLocations(raw,j,root,manifest),/posição inválida/);
  j[path.join(root,file)].branchMap[0].locations=[{start:{line:1,column:-1},end:{line:1,column:0}}];
  assert.throws(()=>verifyBranchLocations(raw,j,root,manifest),/posição inválida/);
});
