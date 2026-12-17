import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseLcov,summarizeCoverage,coverageGaps,sourceDomain,diagnoseCoverage,coverageEvidence,sourceManifest} from './coverage-report.mjs';
const root=process.cwd();
const tracked=new Set(['plataforma/sample.mjs','plataforma/other.mjs','stats-worker/sample.js','plataforma/tests/sample.test.mjs']);
const rec=(file,lf,lh,bf,bh)=>'SF:'+file+'\nLF:'+lf+'\nLH:'+lh+'\nBRF:'+bf+'\nBRH:'+bh+'\nend_of_record\n';
test('cobertura usa contagens ponderadas, não médias de percentuais, e exclui testes',()=>{
  const parsed=parseLcov(rec('plataforma/sample.mjs',10,8,4,2)+rec('plataforma/other.mjs',30,3,0,0)+rec('plataforma/tests/sample.test.mjs',90,90,90,90),root,tracked);
  assert.deepEqual(summarizeCoverage(parsed)['portal-e-atelie'],{files:2,lines:{covered:11,total:40,percent:27.5},branches:{covered:2,total:4,percent:50}});
  assert.deepEqual(coverageGaps(tracked,new Set(parsed.keys()))['diario-e-estatisticas'],{tracked:1,measured:0,unmeasured:['stats-worker/sample.js']});
  assert.equal(sourceDomain('stats-worker/vendor/a.js'),null);
});
test('recusa LCOV ausente, truncado, duplicado ou impossível',()=>{
  for (const data of ['', 'SF:plataforma/sample.mjs\nLF:1',rec('plataforma/sample.mjs',1,2,0,0),rec('plataforma/sample.mjs',1,1,1,2),rec('plataforma/sample.mjs',1,1,0,0).repeat(2)]) assert.throws(()=>parseLcov(data,root,tracked),/LCOV/);
});
test('ramificações sem denominador são não aplicáveis, não 100%',()=>{
  const report=summarizeCoverage(parseLcov(rec('stats-worker/sample.js',1,1,0,0),root,tracked));
  assert.equal(report['diario-e-estatisticas'].branches.percent,null);
});
test('Node gera LCOV real e identifica ramo não exercitado em fonte sintética',()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'salta-cov-fixture-'));
  try {
    writeFileSync(path.join(dir,'calc.mjs'),'export const calc = flag => flag ? 2 : 3;\n');
    writeFileSync(path.join(dir,'calc.test.mjs'),"import {test} from 'node:test';import assert from 'node:assert/strict';import {calc} from './calc.mjs';test('ramo',()=>assert.equal(calc(true),2));\n");
    const out=path.join(dir,'coverage.info');
    const run=spawnSync(process.execPath,['--test','--experimental-test-coverage','--test-reporter=tap','--test-reporter-destination=stdout','--test-reporter=lcov','--test-reporter-destination='+out,'calc.test.mjs'],{cwd:dir,encoding:'utf8',timeout:15000,env:{PATH:process.env.PATH}});
    assert.equal(run.status,0,run.stderr);
    const parsed=parseLcov(readFileSync(out,'utf8'),dir,new Set(['calc.mjs','calc.test.mjs']));
    assert.equal(parsed.size,1);
    assert.ok(parsed.get('calc.mjs').BRH<parsed.get('calc.mjs').BRF);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('combina somente inventários detalhados idênticos, por união de linhas e ramos',()=>{
  const one='SF:plataforma/sample.mjs\nDA:1,1\nDA:2,0\nLF:2\nLH:1\nBRDA:1,0,0,1\nBRDA:1,0,1,0\nBRF:2\nBRH:1\nend_of_record\n';
  const two=one.replace('DA:1,1','DA:1,0').replace('DA:2,0','DA:2,1').replace('BRDA:1,0,0,1','BRDA:1,0,0,0').replace('BRDA:1,0,1,0','BRDA:1,0,1,1');
  assert.deepEqual(parseLcov(one+two,root,tracked).get('plataforma/sample.mjs'),{file:'plataforma/sample.mjs',LF:2,LH:2,BRF:2,BRH:2});
  assert.throws(()=>parseLcov(one+two.replace('BRDA:1,0,1,1','BRDA:2,0,1,1'),root,tracked),/identidade/);
  assert.throws(()=>parseLcov(one.replace('LH:1','LH:2'),root,tracked),/incompatível/);
});
test('reporter sem resumo de ramos só aceita inventário sem ramos e não inventa percentual',()=>{
  const data='SF:stats-worker/sample.js\nDA:1,1\nLF:1\nLH:1\nend_of_record\n';
  assert.equal(summarizeCoverage(parseLcov(data,root,tracked))['diario-e-estatisticas'].branches.percent,null);
  assert.throws(()=>parseLcov(data.replace('end_of_record','BRF:1\nend_of_record'),root,tracked),/LCOV/);
});

test('diagnóstico une linhas sem somar denominadores e não inventa ramos únicos',()=>{
  const a='SF:plataforma/sample.mjs\nDA:1,1\nDA:2,0\nLF:2\nLH:1\nBRDA:1,0,0,1\nBRF:1\nBRH:1\nend_of_record\n';
  const b='SF:plataforma/sample.mjs\nDA:1,0\nDA:2,1\nLF:2\nLH:1\nBRDA:1,0,0,0\nBRDA:2,1,0,1\nBRF:2\nBRH:1\nend_of_record\n';
  const d=diagnoseCoverage({one:a,two:b},root,tracked).domains['portal-e-atelie'];
  assert.deepEqual(d.lines,{covered:2,total:2,percent:100});
  assert.deepEqual(d.branchObservations,{covered:2,total:3,percent:66.67});
  assert.equal(d.branchUnique,null);
  assert.deepEqual(d.ambiguousBranchFiles,['plataforma/sample.mjs']);
  assert.deepEqual(d.unmeasured,['plataforma/other.mjs']);
  // The strict parser remains unchanged: ambiguous identities still fail.
  assert.throws(()=>parseLcov(a+b,root,tracked),/identidade/);
});
test('diagnóstico não trata LCOV malformado nem fontes não exercitadas como cobertura',()=>{
  const r=diagnoseCoverage({bad:'SF:plataforma/sample.mjs\nDA:1,1\nLF:2\nLH:1\nBRF:0\nBRH:0\nend_of_record\n'},root,tracked);
  assert.equal(r.status,'PARTIAL_INVALID_RECORDS');
  assert.equal(r.errors.length,1);
  assert.equal(r.domains['portal-e-atelie'].measured,0);
  assert.equal(r.domains['portal-e-atelie'].lines.percent,null);
});

test('DEC64-A identifica fontes e conserva denominadores mesmo com inventários de ramos diferentes',()=>{
  const file='plataforma/sample.mjs', other='plataforma/other.mjs';
  const manifest=new Map([[file,{blob:'a'.repeat(40),sha256:'b'.repeat(64),physicalLines:2}],[other,{blob:'c'.repeat(40),sha256:'d'.repeat(64),physicalLines:3}]]);
  const a='SF:'+file+'\nDA:1,1\nDA:2,0\nLF:2\nLH:1\nBRDA:1,0,0,1\nBRF:1\nBRH:1\nend_of_record\n';
  const b='SF:'+file+'\nDA:1,0\nDA:2,1\nLF:2\nLH:1\nBRDA:1,0,0,0\nBRDA:2,1,0,1\nBRF:2\nBRH:1\nend_of_record\n';
  const report=coverageEvidence({first:a,second:b},root,new Set([file,other]),manifest);
  assert.equal(report.status,'LINES_VALID_BRANCH_IDENTITY_PENDING');
  const d=report.domains['portal-e-atelie'];
  assert.deepEqual(d.lines,{covered:2,total:2,percent:100});
  assert.deepEqual(d.branchObservations,{covered:2,total:3,percent:66.67});
  assert.equal(d.branchUnique,null);
  assert.equal(d.unmeasured,1);
  assert.equal(report.perFile[file].blob,'a'.repeat(40));
  assert.throws(()=>parseLcov(a+b,root,new Set([file])),/identidade/);
  const invalid=coverageEvidence({first:a,second:b.replace('DA:2,1','DA:3,1')},root,new Set([file,other]),manifest);
  assert.equal(invalid.status,'INVALID_RECORDS');
  assert.equal(invalid.perFile[file].status,'INVALID_RECORD');
  assert.equal(invalid.domains['portal-e-atelie'].lines.total,0);
});
