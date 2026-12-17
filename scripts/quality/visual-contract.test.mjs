import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareReferences,expectedKeys} from './visual-contract.mjs';
const captures=Object.fromEntries(expectedKeys.map(k=>[k,'a'.repeat(64)]));
test('referências ainda não homologadas nunca contam como comparação aprovada',()=>{
  assert.deepEqual(compareReferences({status:'pending',hashes:{}},captures),{status:'PENDING_OWNER_APPROVAL',compared:0,mismatches:[]});
});
test('inventário obrigatório rejeita ausência de captura e de referência',()=>{
  const incomplete={...captures};delete incomplete[expectedKeys[0]];
  assert.throws(()=>compareReferences({status:'pending',hashes:{}},incomplete),/Inventário de capturas/);
  assert.throws(()=>compareReferences({status:'approved',approvedSource:'registro de teste',hashes:incomplete},captures),/Inventário homologado/);
});
test('diferença em uma captura homologada é detectada e não altera a referência',()=>{
  const ref={status:'approved',approvedSource:'registro de teste',hashes:{...captures}};
  assert.equal(compareReferences(ref,captures).status,'MATCH');
  const changed={...captures,[expectedKeys[0]]:'b'.repeat(64)};
  assert.deepEqual(compareReferences(ref,changed),{status:'MISMATCH',compared:20,mismatches:[expectedKeys[0]]});
  assert.equal(ref.hashes[expectedKeys[0]],'a'.repeat(64));
});
test('homologação exige origem explícita, hashes válidos e inventário completo',()=>{
  assert.throws(()=>compareReferences({status:'approved',hashes:captures},captures),/Origem/);
  assert.throws(()=>compareReferences({status:'pending',hashes:captures},captures),/pendente/);
  assert.throws(()=>compareReferences({status:'approved',approvedSource:'teste',hashes:{...captures,[expectedKeys[0]]:'bad'}},captures));
});
