import test from 'node:test';
import assert from 'node:assert/strict';
import { criarServicoDeLeituraSintetico } from '../../avisos-service/leituras-sinteticas.mjs';

function fixture() {
  let relogio = 20;
  const token = Object.freeze({}), tokenB = Object.freeze({});
  const escopo = { instituicaoId: 'inst-a', professorId: 'doc-a' };
  const sessao = { alunoId: 'sentinela-a', escopos: [escopo], revogada: false, expiraEm: 90 };
  const criar = (id, delta = {}) => ({
    id, ...escopo, destinatarios: ['sentinela-a'], estado: 'publicada', publicadaEm: 10,
    venceEm: 70, versaoDeLeitura: 'l1', versaoDoConteudo: 'c1', prioridade: 'urgente',
    ...delta,
  });
  const ocorrencias = [criar(101),
    criar(102, { prioridade: 'normal' }),
    criar(103, { instituicaoId: 'inst-b' }),
    criar(104, { professorId: 'doc-b' }),
    criar(105, { destinatarios: ['sentinela-b'] }),
    criar(106, { estado: 'arquivada' }),
    criar(107, { publicadaEm: 21 }),
    criar(108, { venceEm: 20 }),
  ];
  const sessoes = new Map([[token, sessao], [tokenB, { ...sessao, alunoId: 'sentinela-b' }]]);
  const servico = criarServicoDeLeituraSintetico({ consultarFixture: () => ({ sessoes, ocorrencias }),
    agora: () => relogio });
  return { token, tokenB, sessao, ocorrencias, sessoes, servico, porta: servico.vincularAcessoDeFixture(token),
    criar, tempo: valor => { relogio = valor; } };
}

const pedido = (id = 101, versaoDeLeitura = 'l1', versaoDoConteudo = 'c1') =>
  ({ id, versaoDeLeitura, versaoDoConteudo });

test('lista só ocorrências ativas e recebidas no escopo docente/institucional do aluno, sem escrita', () => {
  const f = fixture();
  const antes = structuredClone(f.ocorrencias);
  const esperado = { ok: true, avisos: [
    { ...pedido(), prioridade: 'urgente', lido: false },
    { ...pedido(102), prioridade: 'normal', lido: false },
  ] };
  assert.deepEqual(f.porta.listar(), esperado);
  assert.deepEqual(f.servico.vincularAcessoDeFixture(f.token).listar(), esperado);
  assert.deepEqual(f.servico.vincularAcessoDeFixture(f.tokenB).listar().avisos.map(x => x.id), [105]);
  assert.deepEqual(f.ocorrencias, antes);
  assert.deepEqual(f.servico.inspecionarRecibosDeFixture(), []);
});

test('pedido unitário confirmado pode ser reentregue após perda da resposta sem duplicar recibo', async () => {
  const f = fixture();
  const resultados = await Promise.all([0, 1, 2].map(() => Promise.resolve().then(() => f.porta.confirmar(pedido()))));
  const recibo = { ...pedido(), ok: true, marked: 1, confirmadoEm: 20 };
  assert.deepEqual(resultados, [recibo, recibo, recibo]);
  f.tempo(28);
  assert.deepEqual(f.porta.confirmar(pedido()), recibo);
  assert.deepEqual(f.porta.listar().avisos.map(x => [x.id,x.lido]), [[101,true],[102,false],[107,false]]);
  assert.deepEqual(f.servico.inspecionarRecibosDeFixture(), [recibo]);
  assert.deepEqual(f.porta.confirmar(pedido(102)), { ...pedido(102), ok: true, marked: 1, confirmadoEm: 28 });
  assert.equal(f.servico.inspecionarRecibosDeFixture().length, 2);
});

test('revalida sessão, escopo, estado e vencimento no clique, inclusive antes de reapresentar um recibo', () => {
  for (const invalidar of [f => { f.sessao.revogada = true; }, f => f.tempo(90),
    f => { f.sessao.escopos = []; }, f => { f.ocorrencias[0].estado = 'arquivada'; },
    f => f.tempo(70)]) {
    const f = fixture();
    assert.equal(f.porta.confirmar(pedido()).ok, true);
    invalidar(f);
    assert.equal(f.porta.confirmar(pedido()).erro, 'indisponivel');
    assert.ok(!f.porta.listar().avisos?.some(x => x.id === 101));
    assert.equal(f.servico.inspecionarRecibosDeFixture().length, 1);
  }
});

test('recusa credencial desconhecida, destinatário externo, pedido coletivo e versões implícitas', () => {
  const f = fixture();
  const semAcesso = f.servico.vincularAcessoDeFixture({});
  assert.deepEqual(semAcesso.listar(), { ok: false, erro: 'indisponivel' });
  const invalidados = [pedido(103), pedido(104), pedido(105), pedido(106), pedido(107), pedido(108),
    { ...pedido(), alunoId: 'sentinela-b' }, [pedido()], { id: 101, versaoDeLeitura: 'l1' }];
  for (const caso of invalidados) assert.deepEqual(f.porta.confirmar(caso), { ok: false, erro: 'indisponivel' });
  assert.deepEqual(f.servico.inspecionarRecibosDeFixture(), []);
});

test('distingue edição preservada da renovação; leitura aponta à revisão efetivamente confirmada', () => {
  const f = fixture();
  const antes = f.porta.confirmar(pedido());
  f.ocorrencias[0].versaoDoConteudo = 'c2';
  assert.deepEqual(f.porta.listar().avisos[0], { ...pedido(101, 'l1', 'c2'), prioridade: 'urgente', lido: true });
  assert.deepEqual(f.porta.confirmar(pedido()), antes);
  assert.deepEqual(f.porta.confirmar(pedido(101, 'l1', 'c2')), antes);
  f.ocorrencias[0].versaoDeLeitura = 'l2';
  assert.deepEqual(f.porta.listar().avisos[0], { ...pedido(101, 'l2', 'c2'), prioridade: 'urgente', lido: false });
  assert.deepEqual(f.porta.confirmar(pedido()), { ok: false, erro: 'versao-desatualizada' });
  f.tempo(29);
  const depois = f.porta.confirmar(pedido(101, 'l2', 'c2'));
  assert.deepEqual(depois, { ...pedido(101, 'l2', 'c2'), ok: true, marked: 1, confirmadoEm: 29 });
  assert.deepEqual(f.servico.inspecionarRecibosDeFixture(), [antes, depois]);
});

test('não registra revisão diferente da consultada nem aceita origem ambígua/sem prioridade', () => {
  const f = fixture();
  const visto = f.porta.listar().avisos[0];
  f.ocorrencias[0].versaoDoConteudo = 'c2';
  assert.equal(f.porta.confirmar(pedido(visto.id, visto.versaoDeLeitura, visto.versaoDoConteudo)).erro,
    'versao-desatualizada');
  f.ocorrencias[0].prioridade = null;
  assert.equal(f.porta.listar().ok, false);
  assert.equal(f.porta.confirmar(pedido(101, 'l1', 'c2')).ok, false);
  f.ocorrencias[0].prioridade = 'normal';
  f.ocorrencias.push(f.criar(101));
  assert.equal(f.porta.listar().ok, false);
  assert.deepEqual(f.servico.inspecionarRecibosDeFixture(), []);
});
