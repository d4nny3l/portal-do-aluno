import assert from 'node:assert/strict';
import test from 'node:test';
import { criarConfirmacaoSintetica } from './confirmacao-sintetica.mjs';

const destino = { instituicaoId: 'i', turmaId: 't' };
const sessao = { contaId: 'p', contextoSessao: 's' };
const acoes = ['revisar-nome-d36', 'confirmar-nome-d36', 'ler-matricula-d36'];
const estudante = (id, nome, extras = {}) => ({ id, nome, instituicaoId: 'i', codigoSalta: id + '-codigo',
  original: nome, notas: [0, null, 9], presencas: ['F', 'P'], vistos: [true], correcoes: ['r'], publicacoes: ['versao-1'], ...extras });
const vinculo = (estudanteId, recorte = destino) => ({ ...recorte, estudanteId, ativo: true });

function cenario(alterar = () => {}) {
  let tempo = 10;
  const outraInstituicao = { instituicaoId: 'z', turmaId: 't' };
  const fixture = {
    turmas: [destino, outraInstituicao, { instituicaoId: 'i', turmaId: 'outra' }].map(escopo => ({ ...escopo, ativa: true, revisao: 'r1' })),
    sessoes: [sessao, { contaId: 'p', contextoSessao: 'nova' }, { contaId: 'q', contextoSessao: 'sq' }]
      .map(s => ({ ...s, revogada: false, venceEm: 20 })),
    concessoes: acoes.flatMap(acao => [destino, outraInstituicao]
      .map(escopo => ({ ...escopo, contaId: 'p', acao, ativa: true }))),
    estudantes: [estudante('x', 'Lia L.', { matricula: '001' }), estudante('y', 'Rui R.'),
      estudante('a', 'Sol Dias'), estudante('x', 'Lia Lima', { instituicaoId: 'z' })],
    vinculos: [vinculo('x'), vinculo('y'), vinculo('a'), vinculo('x', outraInstituicao)],
    historico: [{ evento: 'anterior' }],
  };
  alterar(fixture);
  return { ...criarConfirmacaoSintetica(fixture, () => tempo), avancar: () => { tempo = 20; } };
}
const pedido = (r, ...escolhas) => ({ snapshotId: r.snapshotId, confirmado: true,
  escolhas: escolhas.map(([linha, estudanteId]) => ({ linha, estudanteId })) });

test('prévia sem efeito e confirmação parcial deliberada, sem renomear não escolhidos, ausentes ou outra instituição', () => {
  const api = cenario();
  const antes = api.inspecionarFixture();
  const r = api.revisar(sessao, destino, '001\tLia Luz\nRui Reis\nNina Paz');
  assert.deepEqual(r.previa.linhas.map(x => x.estado), ['sugestao', 'sugestao', 'novo-sem-vinculo']);
  assert.deepEqual(r.previa.ausentesDaLista.map(x => x.id), ['a']);
  assert.deepEqual(api.inspecionarFixture(), antes);
  assert.equal(api.confirmar(sessao, destino, { ...pedido(r, [1, 'x']), confirmado: false }).estado, 'confirmacao-invalida');
  assert.equal(api.confirmar(sessao, destino, pedido(r)).estado, 'confirmacao-invalida');
  assert.deepEqual(api.inspecionarFixture(), antes);
  assert.deepEqual(api.confirmar(sessao, destino, pedido(r, [1, 'x'])), { estado: 'confirmado', alteracoes: 1 });
  const depois = api.inspecionarFixture();
  assert.notEqual(depois.turmas[0].revisao, antes.turmas[0].revisao);
  assert.deepEqual(depois, { ...antes, turmas: [{ ...antes.turmas[0], revisao: depois.turmas[0].revisao }, ...antes.turmas.slice(1)],
    estudantes: [{ ...antes.estudantes[0], nome: 'Lia Luz' }, ...antes.estudantes.slice(1)],
    historico: [...antes.historico, { ...destino, contaId: 'p', estudanteId: 'x', de: 'Lia L.', para: 'Lia Luz' }] });
});

test('recibo idempotente, lote equivalente fora de ordem, reimportação inalterada e confirmação concorrente obsoleta', () => {
  const api = cenario();
  const r = api.revisar(sessao, destino, 'Lia Luz\nRui Reis');
  const concorrente = api.revisar(sessao, destino, 'Lia Lima');
  const salvo = api.confirmar(sessao, destino, pedido(r, [1, 'x'], [2, 'y']));
  assert.deepEqual(salvo, { estado: 'confirmado', alteracoes: 2 });
  const depois = api.inspecionarFixture();
  assert.deepEqual(api.confirmar(sessao, destino, pedido(r, [2, 'y'], [1, 'x'])), salvo);
  assert.equal(api.confirmar(sessao, destino, pedido(r, [1, 'x'])).estado, 'conflito-confirmacao');
  assert.equal(api.confirmar(sessao, destino, pedido(concorrente, [1, 'x'])).estado, 'revisao-desatualizada');
  const reimportacao = api.revisar(sessao, destino, 'Lia Luz\nRui Reis');
  assert.deepEqual(api.confirmar(sessao, destino, pedido(reimportacao, [1, 'x'], [2, 'y'])), { estado: 'confirmado', alteracoes: 0 });
  assert.deepEqual(api.inspecionarFixture(), depois);
});

test('falha na última ação não grava a primeira, não emite recibo nem consome revisão', () => {
  const api = cenario(f => {
    f.estudantes.push(estudante('h', 'Rui R.'));
    f.vinculos.push(vinculo('h'));
  });
  const antes = api.inspecionarFixture();
  const r = api.revisar(sessao, destino, 'Lia Luz\nRui Reis');
  assert.equal(r.previa.linhas[1].estado, 'revisar');
  assert.equal(api.confirmar(sessao, destino, pedido(r, [1, 'x'], [2, 'y'])).estado, 'revisao-necessaria');
  assert.deepEqual(api.inspecionarFixture(), antes);
  assert.deepEqual(api.confirmar(sessao, destino, pedido(r, [1, 'x'])), { estado: 'confirmado', alteracoes: 1 });
});

test('snapshot não aceita data do cliente, linha nova, matrícula dupla, linha inválida nem dupla escolha', () => {
  const api = cenario(f => f.estudantes.push(estudante('oculto', 'Teo Céu', { matricula: '999' })));
  const antes = api.inspecionarFixture();
  const r = api.revisar(sessao, destino, '999\tLia Luz\nNina Paz');
  r.previa.linhas[0].nome = 'Lia adulterada';
  const confirmacao = pedido(r, [1, 'x']);
  assert.equal(api.confirmar(sessao, destino, confirmacao).estado, 'revisao-necessaria');
  assert.equal(api.confirmar(sessao, destino, pedido(r, [2, 'a'])).estado, 'revisao-necessaria');
  assert.equal(api.confirmar(sessao, destino, pedido(r, [1, 'x'], [2, 'x'])).estado, 'confirmacao-invalida');
  assert.equal(api.confirmar(sessao, destino, { ...confirmacao, escolhas: [{ linha: 1, estudanteId: 'x', nome: 'Outro' }] }).estado, 'confirmacao-invalida');
  const invalida = api.revisar(sessao, destino, 'Lia Luz\n01;133;Nina Paz');
  assert.equal(api.confirmar(sessao, destino, pedido(invalida, [1, 'x'])).estado, 'revisao-necessaria');
  assert.deepEqual(api.inspecionarFixture(), antes);
});

test('isola conta, turma, instituição e geração de sessão também para recibo após expiração', () => {
  const api = cenario();
  const r = api.revisar(sessao, destino, 'Lia Luz');
  const p = pedido(r, [1, 'x']);
  for (const [s, d] of [[{ contaId: 'p', contextoSessao: 'nova' }, destino],
    [{ contaId: 'q', contextoSessao: 'sq' }, destino],
    [sessao, { instituicaoId: 'z', turmaId: 't' }], [sessao, { instituicaoId: 'i', turmaId: 'outra' }]]) {
    assert.equal(api.confirmar(s, d, p).estado, 'indisponivel');
  }
  assert.equal(api.confirmar(sessao, destino, p).estado, 'confirmado');
  api.avancar();
  assert.equal(api.confirmar(sessao, destino, p).estado, 'indisponivel');
  assert.equal(api.revisar(sessao, destino, 'Rui Reis').estado, 'indisponivel');
});

test('recusa sessão revogada, permissão apenas de leitura, matrícula invisível e identidade com histórico em outra turma', () => {
  for (const ajuste of [
    f => { f.sessoes[0].revogada = true; },
    f => { f.concessoes = f.concessoes.filter(x => x.acao !== 'confirmar-nome-d36'); },
    f => { f.concessoes = f.concessoes.filter(x => x.acao !== 'ler-matricula-d36'); },
  ]) assert.equal(cenario(ajuste).revisar(sessao, destino, 'Lia Luz').estado, 'indisponivel');

  const api = cenario(f => { f.vinculos.push({ ...vinculo('x', { ...destino, turmaId: 'outra' }), ativo: false }); });
  const antes = api.inspecionarFixture();
  const r = api.revisar(sessao, destino, 'Lia Luz');
  assert.equal(api.confirmar(sessao, destino, pedido(r, [1, 'x'])).estado, 'revisao-necessaria');
  assert.deepEqual(api.inspecionarFixture(), antes);
});
