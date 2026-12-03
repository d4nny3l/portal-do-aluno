import assert from 'node:assert/strict';
import test from 'node:test';
import { lerListaOficial, preverConciliacao } from '../diario-v2/conciliacao.mjs';

const escopo = { instituicaoId: 'escola-sintetica', turmaId: 'turma-sintetica' };
const aluno = (id, nome, extra = {}) => ({ ...escopo, id, nome, ...extra });
const previa = (estudantes, colagem) => preverConciliacao({ escopo, estudantes, colagem });

test('reconhece nomes, numeração pontuada e colunas tabuladas sem descartar zeros', () => {
  assert.deepEqual(lerListaOficial('\ufeffJoana Sá\r\n\r\n02 - Davi Reis\n0005\tLia Luz\n07\t0008\tÍris Melo\r10) Alan D’Ávila'), [
    { linha: 1, nome: 'Joana Sá', matricula: null, chamada: null },
    { linha: 3, nome: 'Davi Reis', matricula: null, chamada: '02' },
    { linha: 4, nome: 'Lia Luz', matricula: '0005', chamada: null },
    { linha: 5, nome: 'Íris Melo', matricula: '0008', chamada: '07' },
    { linha: 6, nome: 'Alan D’Ávila', matricula: null, chamada: '10' },
  ]);
});

test('cinco cadastros, seis linhas: sugestões, homônimos, ausentes e novos são apenas prévia', () => {
  const estudantes = [
    aluno('est-1', 'Ana M. Rocha', { codigo: '0000001', notas: Object.freeze([0, 8]), presenca: true }),
    aluno('est-2', 'José Tavares'),
    aluno('est-3', 'José Tavares'),
    aluno('est-4', 'Rui Lopes'),
    aluno('est-5', 'Lia'),
  ].map(Object.freeze);
  const lista = '05. Lia de Souza\n04. Ana Maria Rocha\n11. José Tavares\n12. Jose Tavares\n6. Bia Almeida\n7. Noé Dias';
  Object.freeze(estudantes);
  const resultado = previa(estudantes, lista);
  assert.deepEqual(resultado.linhas.map(row => [row.estado, row.candidatos.map(c => c.id)]), [
    ['sugestao', ['est-5']], ['sugestao', ['est-1']],
    ['revisar', ['est-2', 'est-3']], ['revisar', ['est-2', 'est-3']],
    ['novo-sem-vinculo', []], ['novo-sem-vinculo', []],
  ]);
  assert.equal(resultado.linhas[1].candidatos[0].criterio, 'nome-parcial-ou-abreviado');
  assert.deepEqual(resultado.linhas[2].motivos, [
    'nome-repetido-na-lista', 'multiplos-candidatos', 'candidato-em-multiplas-linhas',
  ]);
  assert.deepEqual(resultado.ausentesDaLista, [{ id: 'est-4', nome: 'Rui Lopes' }]);
  assert.equal(resultado.linhas[1].vinculo, undefined);
  assert.equal(resultado.linhas[1].candidatos[0].codigo, undefined);
  assert.deepEqual(estudantes[0].notas, [0, 8]);
  assert.deepEqual(previa(estudantes, lista), resultado);
});

test('chamada e ordenação não determinam vínculos, e um cadastro presente em duas linhas exige revisão', () => {
  const estudantes = [aluno('a', 'Maria A. Souza')];
  const resultado = previa(estudantes, '9. Maria Alice Souza\n1. Maria Ana Souza');
  assert.deepEqual(resultado.linhas.map(x => x.estado), ['revisar', 'revisar']);
  assert.ok(resultado.linhas.every(x => x.motivos.includes('candidato-em-multiplas-linhas')));
  assert.deepEqual(previa(estudantes, '1. Maria Ana Souza\n9. Maria Alice Souza').linhas.map(
    x => x.candidatos[0].id), ['a', 'a']);
});

test('matrícula não identifica aluno, mas sua colisão precisa ser revisada', () => {
  const estudantes = [aluno('a', 'Irene', { matricula: '0005' }), aluno('b', 'Ivo')];
  const resultado = previa(estudantes, '0005\tIvo\n0005\tLia\n051\tIrene Silva');
  assert.deepEqual(resultado.linhas.map(x => x.estado), ['revisar', 'revisar', 'sugestao']);
  assert.deepEqual(resultado.linhas[0].candidatos.map(c => c.id), ['b']);
  assert.deepEqual(resultado.linhas[1].candidatos, []);
  assert.deepEqual(resultado.linhas[1].motivos, ['matricula-repetida-na-lista', 'matricula-em-outro-cadastro']);
});

test('nomes completos não são trocados por semelhança nem reordenados por heurística', () => {
  const estudantes = [aluno('a', 'Lia Mendes Silva'), aluno('b', 'João Reis')];
  const resultado = previa(estudantes, 'Lia Silva Mendes\nJoão Reiz\nJOAO REIS');
  assert.deepEqual(resultado.linhas.map(x => x.estado), ['novo-sem-vinculo', 'novo-sem-vinculo', 'sugestao']);
  assert.equal(resultado.linhas[2].candidatos[0].criterio, 'nome-normalizado');
});

test('linha inválida não pode virar aluno e lista vazia não determina ausentes', () => {
  const estudantes = [aluno('a', 'Lia')];
  assert.deepEqual(previa(estudantes, '\r\n').ausentesDaLista, []);
  const r = previa(estudantes, '12345\n01\t\t\tLia');
  assert.deepEqual(r.linhas.map(row => row.estado), ['invalido', 'invalido']);
  assert.deepEqual(r.ausentesDaLista, []);
  const mista = previa(estudantes, 'Noé Dias\n01\t\t\tLia');
  assert.equal(mista.listaAptaParaAnalisarAusencias, false);
  assert.deepEqual(mista.ausentesDaLista, []);
});

test('primeira inicial só propõe se outra palavra completa validar a comparação', () => {
  const r = previa([aluno('a', 'M. Reis'), aluno('b', 'M. R.')], 'Maria dos Reis');
  assert.deepEqual(r.linhas[0].candidatos, [
    { id: 'a', nome: 'M. Reis', criterio: 'nome-parcial-ou-abreviado' },
  ]);
});

test('rejeita misturar instituições, turmas ou IDs internos duplicados', () => {
  for (const extra of [{ instituicaoId: 'outra' }, { turmaId: 'outra' }]) {
    assert.throws(() => previa([aluno('a', 'Lia'), aluno('b', 'Maria', extra)], 'Lia'), /escopo/u);
  }
  assert.throws(() => previa([aluno('a', 'Lia'), aluno('a', 'Maria')], 'Lia'), /repetido/u);
});
