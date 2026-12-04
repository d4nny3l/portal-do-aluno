import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify,report} from './run.mjs';

const execution=(counts,status=0)=>({status,stdout:Object.entries(counts).map(([label,n])=>'# '+label+' '+n).join('\n')});
const passed={tests:3,pass:1,fail:0,cancelled:0,skipped:1,todo:1};

test('classifica fontes únicas, integrações locais e guard histórico sem duplicar',()=>{
  const files=['docs/spec.md','plataforma/tests/portal.test.mjs','plataforma/tests/portal.test.mjs',
    'stats-worker/tests/diario.integration.mjs','assessments-service/tests/build.test.mjs'];
  const groups=classify(files);
  assert.deepEqual(groups.get('portal-e-atelie'),[files[1]]);
  assert.deepEqual(groups.get('integracoes-d1'),[files[3]]);
  assert.deepEqual(groups.get('guard-historico-de-avaliacoes'),[files[4]]);
  assert.equal([...groups.values()].flat().length,3);
});

test('recusa novos arquivos de teste sem classificação em vez de ignorá-los',()=>{
  assert.throws(()=>classify(['modulo-novo/foo.test.mjs']),/Testes sem grupo revisado/);
});

test('não aprova execução vazia, incompleta ou resumo incompatível',()=>{
  assert.deepEqual(report(execution(passed)),{counts:passed,ok:true});
  assert.equal(report(execution({...passed,tests:2,pass:0})).ok,false);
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
