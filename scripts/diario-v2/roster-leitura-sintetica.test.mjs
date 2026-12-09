import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { criarLeitorRosterD36 } from './roster-leitura-sintetica.mjs';
import { receberListaPrevia } from '../../plataforma/diario-v2/previa-conciliacao.mjs';

const instante = 100;
const sessaoVerificada = { contaId: 'docente-a', contextoSessao: 'sessao-a' };
const destino = { instituicaoId: 'inst-a', turmaId: 'turma-1', espacoId: 'esp-a', componenteId: 'mat' };
const negado = { ok: false, codigo: 'indisponivel' };

function fixture(t, inicializar = () => {}) {
  const temp = mkdtempSync(join(tmpdir(), 'd36-roster-sintetico-'));
  const path = join(temp, 'sintetico.sqlite');
  const gravador = new DatabaseSync(path);
  gravador.exec(`
    CREATE TABLE d36_sessoes (conta_id TEXT, contexto_sessao TEXT, revogada INTEGER, expira_em INTEGER);
    CREATE TABLE d36_turmas (instituicao_id TEXT, turma_id TEXT, nome TEXT, revisao TEXT, ativo INTEGER);
    CREATE TABLE d36_permissoes (conta_id TEXT, instituicao_id TEXT, turma_id TEXT, espaco_id TEXT, componente_id TEXT, papel TEXT, acao TEXT, ativa INTEGER);
    CREATE TABLE d36_estudantes (instituicao_id TEXT, estudante_id TEXT, nome TEXT);
    CREATE TABLE d36_matriculas (instituicao_id TEXT, turma_id TEXT, estudante_id TEXT, matricula_externa TEXT, ativa INTEGER);
    INSERT INTO d36_sessoes VALUES
      ('docente-a','sessao-a',0,200), ('docente-b','sessao-b',0,200),
      ('docente-a','vencida',0,100), ('docente-a','revogada',1,200),
      ('visitante','sessao-v',0,200);
    INSERT INTO d36_turmas VALUES
      ('inst-a','turma-1','Turma sintética A','rev-a',1),
      ('inst-b','turma-1','Outra instituição','rev-b',1),
      ('inst-a','turma-2','Outra turma','rev-c',1),
      ('inst-a','vazia','Turma vazia','rev-vaz',1),
      ('inst-a','inativa','Turma inativa','rev-ina',0);
    INSERT INTO d36_permissoes VALUES
      ('docente-a','inst-a','turma-1','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','turma-1','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','vazia','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','inativa','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-a','inst-a','turma-2','esp-a','mat','professor','diario.roster.ler',0),
      ('docente-b','inst-b','turma-1','esp-a','mat','professor','diario.roster.ler',1),
      ('docente-b','inst-b','turma-1','esp-a','mat','professor','diario.roster.matricula.ler',1),
      ('docente-a','inst-a','turma-1','esp-b','mat','professor','diario.roster.matricula.ler',1),
      ('docente-a','inst-a','turma-1','esp-a','fis','professor','diario.roster.matricula.ler',1),
      ('visitante','inst-a','turma-1','esp-a','mat','visitante','diario.roster.ler',1);
    INSERT INTO d36_estudantes VALUES
      ('inst-a','est-1','Lia Sintética'), ('inst-b','est-1','Papel Sintético B'),
      ('inst-a','est-2','José Sintético'), ('inst-a','est-3','Fora da turma');
    INSERT INTO d36_matriculas VALUES
      ('inst-a','turma-1','est-1','0001',1), ('inst-b','turma-1','est-1','0009',1),
      ('inst-a','turma-1','est-2',null,0), ('inst-a','turma-2','est-3',null,1);
  `);
  inicializar(gravador);
  gravador.close();
  const antes = readFileSync(path);
  const db = new DatabaseSync(path, { readOnly: true });
  t.after(() => {
    db.close();
    try { assert.deepEqual(readFileSync(path), antes); } finally { rmSync(temp, { recursive: true, force: true }); }
  });
  const chamadas = [];
  const ler = criarLeitorRosterD36({ agora: () => instante, read: (sql, args) => {
    chamadas.push([sql, args]);
    return db.prepare(sql).all(...args);
  } });
  return { ler, chamadas, db };
}

test('escopo composto, uma consulta na base somente leitura e projeção recebida pela prévia', async t => {
  const { ler, chamadas, db } = fixture(t);
  assert.throws(() => db.exec('DELETE FROM d36_turmas'), /readonly/u);
  const resposta = await ler({ sessaoVerificada, destino });
  assert.deepEqual(resposta, { ok: true, envelope: {
    escopo: { ...sessaoVerificada, ...destino }, turmaNome: 'Turma sintética A', revisao: 'rev-a',
    estudantes: [{ id: 'est-1', nome: 'Lia Sintética', instituicaoId: 'inst-a', turmaId: 'turma-1' }],
  } });
  assert.equal(receberListaPrevia({ ...sessaoVerificada, ...destino }, resposta.envelope).estudantes.length, 1);
  assert.equal(chamadas.length, 1);
  assert.match(chamadas[0][0], /^\s*WITH autorizado AS/u);
  assert.deepEqual(chamadas[0][1], ['docente-a', 'sessao-a', 'inst-a', 'turma-1', instante, 'esp-a', 'mat']);
  const outra = await ler({ sessaoVerificada: { contaId: 'docente-b', contextoSessao: 'sessao-b' },
    destino: { ...destino, instituicaoId: 'inst-b' } });
  assert.deepEqual(outra.envelope.estudantes, [
    { id: 'est-1', nome: 'Papel Sintético B', instituicaoId: 'inst-b', turmaId: 'turma-1', matricula: '0009' },
  ]);
});

test('não revela ausência, permissão negada, outra instituição/turma, revogação ou expiração', async t => {
  const { ler, chamadas } = fixture(t);
  const pedidos = [
    { sessaoVerificada, destino: { ...destino, instituicaoId: 'inst-b' } },
    { sessaoVerificada, destino: { ...destino, turmaId: 'turma-2' } },
    { sessaoVerificada, destino: { ...destino, turmaId: 'ignorada' } },
    { sessaoVerificada, destino: { ...destino, turmaId: 'inativa' } },
    { sessaoVerificada, destino: { ...destino, espacoId: 'esp-b' } },
    { sessaoVerificada, destino: { ...destino, componenteId: 'fis' } },
    { sessaoVerificada: { ...sessaoVerificada, contextoSessao: 'revogada' }, destino },
    { sessaoVerificada: { ...sessaoVerificada, contextoSessao: 'vencida' }, destino },
    { sessaoVerificada: { ...sessaoVerificada, contextoSessao: 'sessao-b' }, destino },
    { sessaoVerificada: { contaId: 'visitante', contextoSessao: 'sessao-v' }, destino },
  ];
  for (const pedido of pedidos) assert.deepEqual(await ler(pedido), negado);
  assert.equal(chamadas.length, pedidos.length);
  assert.deepEqual(await ler({ destino: { ...destino, ...sessaoVerificada } }), negado);
  assert.equal(chamadas.length, pedidos.length);
});

test('não consulta sem espaço/componente e separa a permissão de matrícula da lista', async t => {
  const { ler, chamadas } = fixture(t, db => db.exec(
    "INSERT INTO d36_permissoes VALUES ('docente-a','inst-a','turma-1','esp-b','mat','professor','diario.roster.ler',1)"
  ));
  for (const campo of ['espacoId', 'componenteId']) {
    assert.deepEqual(await ler({ sessaoVerificada, destino: { ...destino, [campo]: undefined } }), negado);
  }
  assert.equal(chamadas.length, 0);
  const semMatricula = await ler({ sessaoVerificada, destino });
  const comMatricula = await ler({ sessaoVerificada, destino: { ...destino, espacoId: 'esp-b' } });
  assert.equal(semMatricula.envelope.escopo.espacoId, 'esp-a');
  assert.equal(semMatricula.envelope.escopo.componenteId, 'mat');
  assert.equal(Object.hasOwn(semMatricula.envelope.estudantes[0], 'matricula'), false);
  assert.equal(comMatricula.envelope.escopo.espacoId, 'esp-b');
  assert.equal(comMatricula.envelope.estudantes[0].matricula, '0001');
});

test('turma vazia autorizada produz envelope válido, sem inventar matrícula', async t => {
  const { ler } = fixture(t);
  const vazia = { ...destino, turmaId: 'vazia' };
  const resultado = await ler({ sessaoVerificada, destino: vazia });
  assert.deepEqual(resultado.envelope.estudantes, []);
  assert.equal(resultado.envelope.revisao, 'rev-vaz');
  assert.deepEqual(receberListaPrevia({ ...sessaoVerificada, ...vazia }, resultado.envelope).estudantes, []);
});

test('não retorna resultado parcial se o vínculo não tiver estudante no mesmo escopo', async t => {
  const { ler } = fixture(t, db => db.exec("INSERT INTO d36_matriculas VALUES ('inst-a','turma-1','orfa','1000',1)"));
  assert.deepEqual(await ler({ sessaoVerificada, destino }), negado);
});

test('não retorna resultado parcial ao exceder o limite de 500 matrículas', async t => {
  const { ler } = fixture(t, db => {
    const pessoas = db.prepare("INSERT INTO d36_estudantes VALUES ('inst-a',?,?)");
    const matriculas = db.prepare("INSERT INTO d36_matriculas VALUES ('inst-a','turma-1',?,null,1)");
    for (let i = 0; i < 500; i++) {
      pessoas.run('s-'+i, 'Nome Sintético');
      matriculas.run('s-'+i);
    }
  });
  assert.deepEqual(await ler({ sessaoVerificada, destino }), negado);
});

test('erros e respostas incoerentes da porta são saneados', async () => {
  for (const read of [
    async () => { throw new Error('erro interno'); },
    async () => [{ instituicao_id: 'inst-b', turma_id: 'turma-1', turma_nome: 'Nome', revisao: 'rev' }],
    async () => [{ instituicao_id: 'inst-a', turma_id: 'turma-1', turma_nome: 'Nome', revisao: 'rev',
      estudante_id: null, estudante_nome: 'Não é uma linha vazia íntegra', matricula_externa: null }],
  ]) {
    const ler = criarLeitorRosterD36({ read, agora: () => instante });
    assert.deepEqual(await ler({ sessaoVerificada, destino }), negado);
  }
});
