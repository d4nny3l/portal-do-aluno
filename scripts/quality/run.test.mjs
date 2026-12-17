import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {assertRegressionsRetained,classify,report} from './run.mjs';

const execution=(counts,status=0)=>({status,stdout:Object.entries(counts).map(([label,n])=>'# '+label+' '+n).join('\n')});
const passed={tests:1,pass:1,fail:0,cancelled:0,skipped:0,todo:0};

test('classifica fontes únicas, integrações locais e guard histórico sem duplicar',()=>{
  const files=['docs/spec.md','plataforma/tests/portal.test.mjs','plataforma/tests/portal.test.mjs',
    'stats-worker/tests/diario.integration.mjs','assessments-service/tests/build.test.mjs'];
  const groups=classify(files);
  assert.deepEqual(groups.get('portal-e-atelie'),[files[1]]);
  assert.deepEqual(groups.get('integracoes-d1'),[files[3]]);
  assert.deepEqual(groups.get('guard-historico-de-avaliacoes'),[files[4]]);
  assert.equal([...groups.values()].flat().length,3);
});

test('classifica teste de fonte real do Diário exatamente uma vez, sem alterar os testes existentes',()=>{
  const existing='stats-worker/tests/diario.test.mjs';
  const added='scripts/quality/diario-source.test.mjs';
  const runner='scripts/quality/run.test.mjs';
  const groups=classify([added,existing,runner,added]);
  assert.deepEqual(groups.get('diario-e-estatisticas'),[added,existing]);
  assert.deepEqual(groups.get('orquestrador'),[runner]);
  assert.equal([...groups.values()].flat().length,3);
});

test('recusa novos arquivos de teste sem classificação em vez de ignorá-los',()=>{
  assert.throws(()=>classify(['modulo-novo/foo.test.mjs']),/Testes sem grupo revisado/);
});

test('não aprova execução vazia, incompleta ou resumo incompatível',()=>{
  assert.deepEqual(report(execution(passed)),{counts:passed,allowed:true,ok:true});
  assert.equal(report(execution({...passed,tests:0,pass:0})).ok,false);
  assert.equal(report(execution({...passed,tests:4})).ok,false);
  assert.equal(report({status:0,stdout:'no results'}).ok,false);
});

test('propaga falha funcional, erro de processo, cancelamento e saída não zero',()=>{
  assert.equal(report(execution({...passed,pass:0,fail:1})).ok,false);
  assert.equal(report(execution({...passed,pass:0,cancelled:1})).ok,false);
  assert.equal(report(execution(passed,1)).ok,false);
  assert.equal(report({...execution(passed),error:Error('process timeout')}).ok,false);
  assert.equal(report({...execution(passed),signal:'SIGTERM'}).ok,false);
});

test('excluir o arquivo de regressão após a correção não pode passar com a suíte verde',()=>{
  assert.doesNotThrow(()=>assertRegressionsRetained(['docs/antigo.md','plataforma/fixture.mjs']));
  assert.throws(()=>assertRegressionsRetained(['plataforma/tests/diario-grade-input.test.mjs']),/Arquivos de regressão removidos/);
  assert.throws(()=>assertRegressionsRetained(['stats-worker/tests/diario-d04.integration.mjs']),/diario-d04/);
});

test('uma execução Node verde que pula a regressão é reprovada pelo orquestrador',()=>{
  const temp=mkdtempSync(path.join(tmpdir(),'salta-quality-meta-'));
  const fixture=path.join(temp,'sample.test.mjs');
  const run=source=>{
    writeFileSync(fixture,"import { test } from 'node:test';\n"+source);
    const result=spawnSync(process.execPath,['--test','--test-reporter=tap',fixture],{encoding:'utf8',timeout:10_000,env:{PATH:process.env.PATH}});
    assert.equal(result.status,0,result.stderr);
    return result;
  };
  try {
    const good=run("test('comportamento preservado',()=>{});");
    assert.equal(report(good,'portal-e-atelie').ok,true);
    const skipped=run("test('controle',()=>{});test.skip('comportamento preservado');");
    assert.equal(report(skipped,'portal-e-atelie').ok,false);
    const todo=run("test('controle',()=>{});test.todo('bug recente não corrigido');");
    assert.equal(report(todo,'laboratorios-omr').ok,false);
    const existing=run("test('controle',()=>{});test.todo('folha muito pequena/distante — aprimorar com fotos reais rotuladas sem fabricar bolhas');");
    assert.equal(report(existing,'portal-e-atelie').ok,false);
    assert.equal(report(existing,'laboratorios-omr').ok,true);
  } finally {
    rmSync(temp,{recursive:true,force:true});
  }
});

test('Banco de Questões tem grupo próprio e não absorve serviços desconhecidos',()=>{
  const file='questoes-service/authenticated-catalog/app/tests/app.integration.test.mjs';
  const groups=classify([file,file]);
  assert.deepEqual(groups.get('banco-de-questoes'),[file]);
  assert.deepEqual([...groups.values()].flat(),[file]);
  assert.throws(()=>classify(['questoes-service/outro/worker.test.mjs']),/sem grupo revisado/);
});
