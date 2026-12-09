import assert from 'node:assert/strict';
import test from 'node:test';
import { receberListaPrevia } from '../diario-v2/previa-conciliacao.mjs';

const escopo = Object.freeze({ contaId: 'conta-ficticia', contextoSessao: 'contexto-ficticio', instituicaoId: 'escola-a', turmaId: 'turma-a', espacoId: 'espaco-a', componenteId: 'mat' });
const estudante = Object.freeze({ id: 'estudante-a', nome: 'Lia Fictícia', instituicaoId: 'escola-a',
  turmaId: 'turma-a', notas: [0], codigo: '1110000' });
const envelope = Object.freeze({ escopo, turmaNome: 'Turma sintética', revisao: 'versao-1', estudantes: [estudante] });

test('recebe envelope exato e copia apenas dados necessários à prévia', () => {
  const lista = receberListaPrevia(escopo, envelope);
  assert.deepEqual(lista, {
    escopo: { instituicaoId: 'escola-a', turmaId: 'turma-a' }, revisao: 'versao-1',
    turmaNome: 'Turma sintética',
    estudantes: [{ id: 'estudante-a', nome: 'Lia Fictícia', matricula: undefined, instituicaoId: 'escola-a', turmaId: 'turma-a' }],
  });
  assert.notEqual(lista.estudantes[0], estudante);
});

test('não aceita troca de conta, sessão, instituição, turma ou falta de revisão', () => {
  for (const campo of Object.keys(escopo)) {
    assert.throws(() => receberListaPrevia({ ...escopo, [campo]: 'outro' }, envelope), /indisponível/u);
  }
  assert.throws(() => receberListaPrevia(escopo, { ...envelope, revisao: null }), /indisponível/u);
  assert.throws(() => receberListaPrevia(escopo, undefined), /indisponível/u);
});

test('não aceita resposta legada, alunos de outra turma ou duplicação de IDs', () => {
  assert.throws(() => receberListaPrevia(escopo, { alunos: [{ id: 1, class_id: 2, name: 'Lia' }] }), /indisponível/u);
  assert.throws(() => receberListaPrevia(escopo, { ...envelope, estudantes: [{ ...estudante, turmaId: 'turma-b' }] }), /indisponível/u);
  assert.throws(() => receberListaPrevia(escopo, { ...envelope, estudantes: [estudante, estudante] }), /indisponível/u);
  assert.deepEqual(receberListaPrevia(escopo, { ...envelope, estudantes: [] }).estudantes, []);
});

test('não aceita lista de outro espaço ou componente da mesma turma, nem escopo antigo incompleto', () => {
  for (const campo of ['espacoId', 'componenteId']) {
    const outro = { ...envelope, escopo: { ...escopo, [campo]: 'outro' } };
    assert.throws(() => receberListaPrevia(escopo, outro), /indisponível/u);
    assert.throws(() => receberListaPrevia(escopo, { ...envelope, escopo: { ...escopo, [campo]: undefined } }), /indisponível/u);
    assert.throws(() => receberListaPrevia({ ...escopo, [campo]: undefined }, envelope), /indisponível/u);
  }
});
