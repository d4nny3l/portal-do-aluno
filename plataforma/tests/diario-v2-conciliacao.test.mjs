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

test('cabeçalho só na primeira linha significativa e nunca é aluno ou motivo de ausência', () => {
  const alunoCadastrado = aluno('a', 'Lia Luz');
  const valida = previa([alunoCadastrado], '\r\nMatrícula\tNome\r\n0005\tLia Luz');
  assert.deepEqual(valida.linhas.map(x => [x.linha, x.estado]), [[2, 'cabecalho'], [3, 'sugestao']]);
  assert.equal(valida.listaAptaParaAnalisarAusencias, true);
  assert.deepEqual(valida.ausentesDaLista, []);
  assert.deepEqual(previa([alunoCadastrado], 'Nome do aluno').linhas.map(x => x.estado), ['cabecalho']);
  assert.equal(previa([alunoCadastrado], 'Nome do aluno').listaAptaParaAnalisarAusencias, false);
  const tardio = previa([alunoCadastrado], 'Outra Pessoa\nNome do aluno');
  assert.equal(tardio.linhas[1].estado, 'invalido');
  assert.deepEqual(tardio.linhas[1].motivos, ['cabecalho-fora-da-primeira-linha']);
  assert.deepEqual(tardio.ausentesDaLista, []);
});

test('CSV e listas com formato desconhecido não criam aluno nem declaram ausentes', () => {
  const r = previa([aluno('a', 'Lia Luz')], 'Nº;Matrícula;Nome\n01;0005;Lia Luz\nLia, Luz\n01 0005 Lia Luz');
  assert.deepEqual(r.linhas.map(x => x.estado), ['cabecalho', 'invalido', 'invalido', 'invalido']);
  assert.deepEqual(r.linhas[1].motivos, ['separador-nao-suportado-use-tabulacao']);
  assert.equal(r.listaAptaParaAnalisarAusencias, false);
  assert.deepEqual(r.ausentesDaLista, []);
});

test('reconhece cabeçalhos de discente; rótulo em posição de matrícula não é dado', () => {
  const cadastro = [aluno('a', 'Lia Luz')];
  const cabecalhos = ['MATRÍCULA\tNome do Discente', 'Nome do Discente', 'Nome completo da discente'];
  for (const cabecalho of cabecalhos) {
    const r = previa(cadastro, cabecalho + '\nLia Luz');
    assert.deepEqual(r.linhas.map(row => row.estado), ['cabecalho', 'sugestao']);
    assert.equal(r.listaAptaParaAnalisarAusencias, true);
  }
  const r = previa(cadastro, 'Matrícula\tColuna do documento\nNúmero de chamada\tLia Luz\n01\tMatrícula\tLia Luz');
  assert.deepEqual(r.linhas.map(row => row.estado), ['invalido', 'invalido', 'invalido']);
  assert.ok(r.linhas.every(row => row.motivos.includes('rotulo-de-coluna-sem-cabecalho-reconhecido')));
  assert.deepEqual(r.ausentesDaLista, []);
  assert.deepEqual(previa(cadastro, 'Marina Lima').linhas.map(row => row.estado), ['novo-sem-vinculo']);
});

test('acentos, hífens, apóstrofos e abreviações têm sintaxe válida', () => {
  const r = previa([
    aluno('a', 'Ana‑Lúcia D’Ávila'), aluno('b', 'J. P. Nascimento'), aluno('c', "Lívia D'Oliveira"),
  ], "Ana-Lúcia D’Ávila\nJoão Pedro Nascimento\nLívia D'Oliveira");
  assert.deepEqual(r.linhas.map(x => x.estado), ['sugestao', 'sugestao', 'sugestao']);
});

test('rejeita um lote acima de qualquer limite antes de produzir prévia parcial', () => {
  const a = aluno('a', 'Lia Luz');
  const casos = [
    'A'.repeat(256 * 1024 + 1), '\n'.repeat(1000),
    'A'.repeat(1025), ('Lia Luz\n').repeat(501),
  ];
  for (const colagem of casos) assert.throws(() => previa([a], colagem), RangeError);
  const turmaGrande = Array.from({ length: 501 }, (_, index) => aluno(String(index), 'Lia'));
  assert.throws(() => previa(turmaGrande, 'Lia'), RangeError);
  assert.equal(lerListaOficial('Nome\n' + ('Lia\n').repeat(500)).length, 501);
});

test('rejeita misturar instituições, turmas ou IDs internos duplicados', () => {
  for (const extra of [{ instituicaoId: 'outra' }, { turmaId: 'outra' }]) {
    assert.throws(() => previa([aluno('a', 'Lia'), aluno('b', 'Maria', extra)], 'Lia'), /escopo/u);
  }
  assert.throws(() => previa([aluno('a', 'Lia'), aluno('a', 'Maria')], 'Lia'), /repetido/u);
});

test('cabeçalho explícito de chamada não transforma posição em matrícula', () => {
  const cadastro = [aluno('a', 'Lia Luz'), aluno('b', 'Joana Sá', { matricula: '0005' })];
  const r = previa(cadastro, '\uFEFF\nNº de chamada\tNome do aluno\n0005\tLia Luz');
  assert.deepEqual(r.linhas.map(l => [l.linha, l.estado, l.chamada, l.matricula]), [
    [2, 'cabecalho', null, null], [3, 'sugestao', '0005', null],
  ]);
  assert.deepEqual(r.linhas[1].candidatos.map(c => c.id), ['a']);
  assert.deepEqual(r.ausentesDaLista.map(a => a.id), ['b']);
});

test('em chamada tabulada, campo não numérico ou formato misturado invalida a linha', () => {
  const r = previa([aluno('a', 'Lia Luz')], 'Chamada\tNome\nAB-123\tJoana Sá\nLia Luz');
  assert.deepEqual(r.linhas.map(l => l.estado), ['cabecalho', 'invalido', 'invalido']);
  assert.equal(r.listaAptaParaAnalisarAusencias, false);
  assert.deepEqual(r.ausentesDaLista, []);
  const [_, registro] = lerListaOficial('Matrícula\tNome\nAB-123\tJoana Sá');
  assert.equal(registro.matricula, 'AB-123');
  assert.equal(registro.chamada, null);
});

test('cabeçalho de três colunas não aceita transformar chamada em matrícula quando falta uma coluna', () => {
  const r = previa([aluno('a', 'Lia Luz'), aluno('b', 'Rui Reis')], [
    'Nº de chamada\tMatrícula\tNome do Discente',
    '01\t0005\tLia Luz',
    '02\t\tRui Reis',
    '03\tBia Melo',
    'Nina Sá',
  ].join('\r\n'));
  assert.deepEqual(r.linhas.map(l => [l.estado, l.chamada, l.matricula]), [
    ['cabecalho', null, null],
    ['sugestao', '01', '0005'],
    ['sugestao', '02', null],
    ['invalido', null, null],
    ['invalido', null, null],
  ]);
  assert.ok(r.linhas.slice(3).every(l => l.motivos.includes('colunas-invalidas')));
  assert.equal(r.listaAptaParaAnalisarAusencias, false);
  assert.deepEqual(r.ausentesDaLista, []);
});


test('cabeçalho de chamada com vírgula ou ponto e vírgula não muda posição para matrícula', () => {
  for (const separador of [';', ',']) {
    const cadastro = [aluno('a', 'Lia Luz'), aluno('b', 'Joana Sá', { matricula: '0005' })];
    const duas = previa(cadastro, ['Chamada' + separador + 'Nome', '0005\tLia Luz'].join('\n'));
    assert.deepEqual(duas.linhas.map(l => l.estado), ['cabecalho', 'sugestao']);
    assert.equal(duas.linhas[1].chamada, '0005');
    assert.equal(duas.linhas[1].matricula, null);

    const tres = previa(cadastro, [
      ['Chamada', 'Matrícula', 'Nome'].join(separador),
      '0005\tLia Luz',
      '0006\t0011\tJoana Sá'
    ].join('\n'));
    assert.deepEqual(tres.linhas.map(l => l.estado), ['cabecalho', 'invalido', 'sugestao']);
    assert.equal(tres.linhas[1].matricula, null);
    assert.ok(tres.linhas[1].motivos.includes('colunas-invalidas'));
    assert.equal(tres.listaAptaParaAnalisarAusencias, false);
    assert.deepEqual(tres.ausentesDaLista, []);
  }
});
