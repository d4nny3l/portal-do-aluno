import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { preverConciliacao } from '../../plataforma/diario-v2/conciliacao.mjs';
import { criarLeitorRosterD36 } from './roster-leitura-sintetica.mjs';
import { receberListaPrevia } from '../../plataforma/diario-v2/previa-conciliacao.mjs';
import { confirmarNomeSQLiteSintetico } from './confirmacao-sqlite-sintetica.mjs';

const sessao = { contaId: 'prof', contextoSessao: 'verificada-1' };
const destino = { instituicaoId: 'i', turmaId: 't', espacoId: 'sala-1', componenteId: 'mat' };
const schema = `
  CREATE TABLE prova_turma(instituicao TEXT NOT NULL, id TEXT NOT NULL, revisao TEXT NOT NULL, ativa INTEGER NOT NULL,
    PRIMARY KEY(instituicao,id));
  CREATE TABLE prova_estudante(instituicao TEXT NOT NULL, id TEXT NOT NULL, nome TEXT NOT NULL, matricula TEXT,
    codigo TEXT NOT NULL, PRIMARY KEY(instituicao,id));
  CREATE TABLE prova_vinculo(instituicao TEXT NOT NULL, turma TEXT NOT NULL, estudante TEXT NOT NULL, ativa INTEGER NOT NULL,
    PRIMARY KEY(instituicao,turma,estudante), FOREIGN KEY(instituicao,estudante) REFERENCES prova_estudante(instituicao,id),
    FOREIGN KEY(instituicao,turma) REFERENCES prova_turma(instituicao,id));
  CREATE TABLE prova_academico(instituicao TEXT NOT NULL, estudante TEXT NOT NULL, tipo TEXT NOT NULL, valor TEXT,
    PRIMARY KEY(instituicao,estudante,tipo), FOREIGN KEY(instituicao,estudante) REFERENCES prova_estudante(instituicao,id));
  CREATE TABLE prova_snapshot(id TEXT PRIMARY KEY NOT NULL, conta TEXT NOT NULL, sessao TEXT NOT NULL,
    instituicao TEXT NOT NULL, turma TEXT NOT NULL, espaco TEXT NOT NULL, componente TEXT NOT NULL,
    revisao TEXT NOT NULL, previa TEXT NOT NULL);
  CREATE TABLE prova_recibo(snapshot TEXT PRIMARY KEY NOT NULL REFERENCES prova_snapshot(id), assinatura TEXT NOT NULL,
    alteracoes INTEGER NOT NULL);
  CREATE TABLE prova_historico(snapshot TEXT NOT NULL REFERENCES prova_snapshot(id), instituicao TEXT NOT NULL, turma TEXT NOT NULL,
    estudante TEXT NOT NULL, conta TEXT NOT NULL, anterior TEXT NOT NULL, novo TEXT NOT NULL,
    PRIMARY KEY(snapshot,estudante), FOREIGN KEY(instituicao,estudante) REFERENCES prova_estudante(instituicao,id));
  CREATE TABLE prova_grant(conta TEXT NOT NULL, sessao TEXT NOT NULL, instituicao TEXT NOT NULL, turma TEXT NOT NULL,
    espaco TEXT NOT NULL, componente TEXT NOT NULL, acao TEXT NOT NULL, revogada INTEGER NOT NULL, vence_em INTEGER NOT NULL);
  INSERT INTO prova_turma VALUES ('i','t','r1',1), ('i','outra','r2',1), ('z','t','r1',1);
  INSERT INTO prova_estudante VALUES ('i','x','Lia L.','0001','cod-x'),('i','y','Rui R.',NULL,'cod-y'),
    ('i','a','Eva Paz',NULL,'cod-a'),('z','x','Lia Lima','0001','cod-z');
  INSERT INTO prova_vinculo VALUES ('i','t','x',1),('i','t','y',1),('i','t','a',1),('z','t','x',1);
  INSERT INTO prova_academico VALUES ('i','x','zero','0'),('i','x','pendente',NULL),('i','x','presenca','F'),
    ('i','x','visto','sim'),('i','x','correcao','origem-1'),('i','x','publicacao','rev-1'),('z','x','nota','9');
  INSERT INTO prova_grant VALUES ('prof','verificada-1','i','t','sala-1','mat','confirmar-nome-d36',0,20),
    ('prof','nova','i','t','sala-1','mat','confirmar-nome-d36',0,20),('prof','verificada-1','i','outra','sala-1','mat','confirmar-nome-d36',0,20),
    ('prof','verificada-1','z','t','sala-1','mat','confirmar-nome-d36',0,20),('outro','s3','i','t','sala-1','mat','confirmar-nome-d36',0,20);
`;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'd36-sqlite-'));
  const arquivo = join(dir, 'prova.sqlite');
  let db = new DatabaseSync(arquivo);
  db.exec(schema);
  let instante = 10;
  const autorizar = (tx, e) => tx.isTransaction && !!tx.prepare(`SELECT 1 FROM prova_grant
    WHERE conta = ? AND sessao = ? AND instituicao = ? AND turma = ? AND espaco = ? AND componente = ? AND acao = ? AND revogada = 0 AND vence_em > ?`)
    .get(e.contaId,e.contextoSessao,e.instituicaoId,e.turmaId,e.espacoId,e.componenteId,e.acao,instante);
  t.after(() => { if (db.isOpen) db.close(); rmSync(dir, { recursive: true, force: true }); });
  return {
    get db() { return db; },
    abrirPar(opcoes = {}) { return new DatabaseSync(arquivo, { timeout: 0, ...opcoes }); },
    reabrir() { db.close(); db = new DatabaseSync(arquivo); },
    expirar() { instante = 20; },
    confirmar(p, s = sessao, d = destino, porta = autorizar) { return confirmarNomeSQLiteSintetico(db, porta, s, d, p); },
    preparar(id, colagem) {
      const estudantes = db.prepare(`SELECT e.id, e.nome, e.matricula, v.instituicao AS instituicaoId, v.turma AS turmaId
        FROM prova_estudante e JOIN prova_vinculo v ON e.instituicao = v.instituicao AND e.id = v.estudante
        WHERE v.instituicao = 'i' AND v.turma = 't' AND v.ativa = 1`).all();
      const previa = preverConciliacao({ escopo: destino, estudantes, colagem });
      db.prepare(`INSERT INTO prova_snapshot VALUES (?, 'prof', 'verificada-1', 'i', 't', 'sala-1', 'mat',
        (SELECT revisao FROM prova_turma WHERE instituicao='i' AND id='t'), ?)`).run(id, JSON.stringify(previa));
      return previa;
    },
    estado() {
      return ['estudante', 'vinculo', 'academico', 'turma', 'historico', 'recibo', 'snapshot', 'grant'].map(tabela =>
        db.prepare('SELECT * FROM prova_' + tabela + ' ORDER BY rowid').all().map(x => ({ ...x })));
    },
  };
}
const escolhas = (snapshotId, entradas = [[1, 'x']]) => ({
  snapshotId, confirmado: true, escolhas: entradas.map(([linha, estudanteId]) => ({ linha, estudanteId })),
});

test('nome, autoria, versão e recibo sobrevivem ao fechar/reabrir sem alterar outros registros', t => {
  const f = fixture(t);
  const previa = f.preparar('s1', '0001\tLia Luz\nRui Reis\nNina Paz');
  assert.deepEqual(previa.ausentesDaLista.map(a => a.id), ['a']);
  f.preparar('stale', 'Lia Lima');
  const antes = f.estado();
  const pedido = escolhas('s1', [[2,'y'],[1,'x']]);
  assert.deepEqual(f.confirmar({ ...pedido, confirmado: false }), { estado: 'confirmacao-invalida' });
  assert.deepEqual(f.estado(), antes);
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 2 });
  f.reabrir();
  const depois = f.estado();
  assert.deepEqual(depois[0], antes[0].map(e => e.instituicao !== 'i' ? e :
    { ...e, nome: { x:'Lia Luz', y:'Rui Reis' }[e.id] ?? e.nome }));
  for (const i of [1,2,6,7]) assert.deepEqual(depois[i], antes[i]);
  assert.notEqual(depois[3][0].revisao, antes[3][0].revisao);
  assert.deepEqual(depois[3].slice(1), antes[3].slice(1));
  assert.deepEqual(depois[4], [['x','Lia L.','Lia Luz'],['y','Rui R.','Rui Reis']].map(([estudante,anterior,novo]) =>
    ({ snapshot: 's1', instituicao: 'i', turma: 't', estudante, conta: 'prof', anterior, novo })));
  assert.deepEqual(depois[5], [{ snapshot:'s1', assinatura:'[[1,"x"],[2,"y"]]', alteracoes:2 }]);
  assert.deepEqual(f.confirmar(escolhas('s1', [[1,'x'],[2,'y']])), { estado: 'confirmado', alteracoes: 2 });
  assert.equal(f.confirmar(escolhas('s1')).estado, 'conflito-confirmacao');
  assert.equal(f.confirmar(escolhas('stale')).estado, 'revisao-desatualizada');
  assert.deepEqual(f.estado(), depois);
  f.preparar('novo-snapshot', 'Lia Luz\nRui Reis');
  assert.deepEqual(f.confirmar(escolhas('novo-snapshot')), { estado: 'confirmado', alteracoes: 0 });
  assert.deepEqual(f.estado()[4], depois[4]);
});

test('erro SQL na criação do recibo desfaz todos os nomes, histórico e revisão, inclusive após reabrir', t => {
  const f = fixture(t);
  f.preparar('s1', 'Lia Luz\nRui Reis');
  const antes = f.estado();
  f.db.exec(`CREATE TRIGGER falha_prova BEFORE INSERT ON prova_recibo
    BEGIN SELECT RAISE(ABORT, 'simulação de falha no recibo'); END;`);
  const pedido = escolhas('s1', [[1,'x'],[2,'y']]);
  assert.deepEqual(f.confirmar(pedido), { estado: 'falha-transacional' });
  assert.equal(f.db.isTransaction, false);
  f.reabrir();
  assert.deepEqual(f.estado(), antes);
  f.db.exec('DROP TRIGGER falha_prova');
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 2 });
});

test('recusa última ação ambígua ou nova sem publicar parcial; não aceita nome do pedido', t => {
  const f = fixture(t);
  f.db.exec(`INSERT INTO prova_estudante VALUES ('i','h','Rui R.',NULL,'cod-h');
    INSERT INTO prova_vinculo VALUES ('i','t','h',1)`);
  const previa = f.preparar('s1', 'Lia Luz\nRui Reis\nNina Paz');
  assert.equal(previa.linhas[1].estado, 'revisar');
  const antes = f.estado();
  assert.equal(f.confirmar(escolhas('s1', [[1,'x'],[2,'y']])).estado, 'revisao-necessaria');
  assert.equal(f.confirmar(escolhas('s1', [[1,'x'],[3,'a']])).estado, 'revisao-necessaria');
  const adulterado = escolhas('s1');
  adulterado.escolhas[0].nome = 'Nome arbitrário';
  assert.equal(f.confirmar(adulterado).estado, 'confirmacao-invalida');
  assert.deepEqual(f.estado(), antes);
});

test('autoriza dentro da transação e recusa replay em qualquer outro escopo, após revogação ou expiração', t => {
  const f = fixture(t);
  f.preparar('s1','Lia Luz');
  const pedido = escolhas('s1');
  assert.equal(f.confirmar(pedido, sessao, destino, () => Promise.resolve(true)).estado, 'indisponivel');
  assert.equal(f.confirmar(pedido).estado, 'confirmado');
  f.reabrir();
  for (const [s, d] of [
    [{ ...sessao, contextoSessao:'nova' }, destino], [{ contaId:'outro', contextoSessao:'s3' },destino],
    [sessao, { ...destino, turmaId:'outra' }], [sessao, { ...destino, instituicaoId:'z' }],
  ]) assert.equal(f.confirmar(pedido,s,d).estado,'indisponivel');
  f.db.exec("UPDATE prova_grant SET revogada=1 WHERE sessao='verificada-1'");
  assert.equal(f.confirmar(pedido).estado,'indisponivel');
  f.db.exec("UPDATE prova_grant SET revogada=0");
  f.expirar();
  assert.equal(f.confirmar(pedido).estado,'indisponivel');
});

test('defesa adicional: alteração nominal sem atualizar a revisão e vínculo de outra turma bloqueiam', t => {
  const f = fixture(t);
  f.preparar('s1', 'Lia Luz');
  f.db.exec("UPDATE prova_estudante SET nome='Lia Lima' WHERE instituicao='i' AND id='x'");
  assert.equal(f.confirmar(escolhas('s1')).estado,'revisao-necessaria');
  f.preparar('s2', 'Lia Lima');
  f.db.exec("INSERT INTO prova_vinculo VALUES ('i','outra','x',0)");
  assert.equal(f.confirmar(escolhas('s2')).estado,'revisao-necessaria');
  assert.equal(f.estado()[5].length,0);
});

test('escritor concorrente não causa gravação parcial; nova tentativa aplica uma vez', t => {
  const f = fixture(t);
  f.preparar('s1', 'Lia Luz');
  const pedido = escolhas('s1');
  const antes = f.estado();
  const par = f.abrirPar();
  try {
    par.exec('BEGIN IMMEDIATE');
    assert.equal(f.confirmar(pedido).estado, 'falha-transacional');
    assert.equal(f.db.isTransaction, false);
    par.exec('ROLLBACK');
  } finally { par.close(); }
  assert.deepEqual(f.estado(), antes);
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 1 });
  f.reabrir();
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 1 });
  assert.equal(f.estado()[4].length, 1);
});

test('confirmação e recibo exigem o espaço e o componente exatos da prévia', t => {
  const f = fixture(t);
  f.preparar('s1', 'Lia Luz');
  const pedido = escolhas('s1');
  const alternativas = [
    { ...destino, espacoId: 'sala-2' }, { ...destino, componenteId: 'geo' },
  ];
  // Concessões válidas para outros recortes não substituem o recorte do snapshot.
  const grant = f.db.prepare('INSERT INTO prova_grant VALUES(?,?,?,?,?,?,?,?,?)');
  for (const contexto of alternativas) {
    grant.run(sessao.contaId, sessao.contextoSessao, contexto.instituicaoId, contexto.turmaId,
      contexto.espacoId, contexto.componenteId, 'confirmar-nome-d36', 0, 20);
  }
  const antes = f.estado();
  for (const contexto of [{ ...destino, espacoId: undefined }, { ...destino, componenteId: undefined }, ...alternativas]) {
    assert.equal(f.confirmar(pedido, sessao, contexto).estado, 'indisponivel');
  }
  assert.deepEqual(f.estado(), antes);
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 1 });
  f.reabrir();
  const depois = f.estado();
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 1 });
  for (const contexto of alternativas) assert.equal(f.confirmar(pedido, sessao, contexto).estado, 'indisponivel');
  assert.deepEqual(f.estado(), depois);
});

test('cadastro SQLite → prévia da colagem → confirmação deliberada → recibo persistente', async t => {
  const f = fixture(t);
  // Apenas para o ensaio: duas portas compartilham as mesmas identidades e revisão.
  f.db.exec(`
    CREATE VIEW d36_sessoes AS SELECT DISTINCT conta AS conta_id, sessao AS contexto_sessao,
      revogada, vence_em AS expira_em FROM prova_grant;
    CREATE VIEW d36_turmas AS SELECT instituicao AS instituicao_id, id AS turma_id, nome, revisao, ativa AS ativo
      FROM (SELECT *, 'Turma ' || id AS nome FROM prova_turma);
    CREATE VIEW d36_permissoes AS SELECT conta AS conta_id, instituicao AS instituicao_id, turma AS turma_id,
      espaco AS espaco_id, componente AS componente_id, 'professor' AS papel, 'diario.roster.ler' AS acao,
      1 AS ativa FROM prova_grant WHERE acao='ler-roster' AND revogada=0;
    CREATE VIEW d36_estudantes AS SELECT instituicao AS instituicao_id, id AS estudante_id, nome FROM prova_estudante;
    CREATE VIEW d36_matriculas AS SELECT v.instituicao AS instituicao_id, v.turma AS turma_id,
      v.estudante AS estudante_id, e.matricula AS matricula_externa, v.ativa
      FROM prova_vinculo v JOIN prova_estudante e ON e.instituicao=v.instituicao AND e.id=v.estudante;
    INSERT INTO prova_grant VALUES ('prof','verificada-1','i','t','sala-1','mat','ler-roster',0,20);
  `);
  const antes = f.estado();
  const dbLeitura = f.abrirPar({ readOnly: true });
  const ler = criarLeitorRosterD36({ agora: () => 10, read: (sql, args) => dbLeitura.prepare(sql).all(...args) });
  let lista;
  try {
    const resposta = await ler({ sessaoVerificada: sessao, destino });
    assert.equal(resposta.ok, true);
    lista = receberListaPrevia({ ...sessao, ...destino }, resposta.envelope);
    assert.deepEqual(lista.estudantes.map(a => a.nome), ['Eva Paz','Lia L.','Rui R.']);
    assert.ok(lista.estudantes.every(a => a.matricula === undefined));
  } finally { dbLeitura.close(); }
  const previa = preverConciliacao({ escopo: lista.escopo, estudantes: lista.estudantes, colagem: 'Lia Luz' });
  assert.deepEqual(f.estado(), antes);
  assert.equal(previa.linhas[0].estado, 'sugestao');

  // Snapshot sob controle da fixture; não é API nem política de retenção.
  f.db.prepare('INSERT INTO prova_snapshot VALUES(?,?,?,?,?,?,?,?,?)').run(
    's-integrado', sessao.contaId, sessao.contextoSessao, destino.instituicaoId, destino.turmaId,
    destino.espacoId, destino.componenteId, lista.revisao, JSON.stringify(previa));
  const pedido = escolhas('s-integrado');
  assert.deepEqual(f.confirmar({ ...pedido, confirmado: false }), { estado: 'confirmacao-invalida' });
  assert.deepEqual(f.estado().slice(0, 6), antes.slice(0, 6));
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 1 });
  f.reabrir();
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 1 });
  const depois = f.estado();
  assert.equal(depois[0].find(a => a.instituicao==='i' && a.id==='x').nome, 'Lia Luz');
  assert.deepEqual(depois[1], antes[1]);
  assert.deepEqual(depois[2], antes[2]);
  assert.equal(depois[4].length, 1);
  assert.equal(depois[5].length, 1);
});

test('colagem malformada não confirma nem a linha válida; corrigir a lista permite nova confirmação', t => {
  const f = fixture(t);
  const colar = linhas => ['Matrícula\tNome do Discente', ...linhas].join('\r\n');
  const incompleta = f.preparar('incompleta', colar(['0001\tLia Luz', '0002;Rui Reis']));
  assert.deepEqual(incompleta.linhas.map(linha => linha.estado), ['cabecalho', 'sugestao', 'invalido']);
  assert.equal(incompleta.listaAptaParaAnalisarAusencias, false);
  assert.deepEqual(incompleta.ausentesDaLista, []);
  const antesDaRecusa = f.estado();
  assert.deepEqual(f.confirmar(escolhas('incompleta', [[2, 'x']])), { estado: 'revisao-necessaria' });
  f.reabrir();
  assert.deepEqual(f.estado(), antesDaRecusa);

  const corrigida = f.preparar('corrigida', colar(['0001\tLia Luz', '0002\tRui Reis']));
  assert.deepEqual(corrigida.linhas.map(linha => linha.estado), ['cabecalho', 'sugestao', 'sugestao']);
  const antesDaConfirmacao = f.estado();
  const pedido = escolhas('corrigida', [[2, 'x'], [3, 'y']]);
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 2 });
  f.reabrir();
  const depois = f.estado();
  assert.deepEqual(depois[0], antesDaConfirmacao[0].map(pessoa => pessoa.instituicao === 'i'
    ? { ...pessoa, nome: { x: 'Lia Luz', y: 'Rui Reis' }[pessoa.id] ?? pessoa.nome } : pessoa));
  for (const i of [1, 2, 6, 7]) assert.deepEqual(depois[i], antesDaConfirmacao[i]);
  assert.deepEqual(depois[4].map(h => [h.snapshot, h.estudante]), [['corrigida', 'x'], ['corrigida', 'y']]);
  assert.deepEqual(depois[5].map(r => [r.snapshot, r.alteracoes]), [['corrigida', 2]]);
  assert.deepEqual(f.confirmar(pedido), { estado: 'confirmado', alteracoes: 2 });
  assert.deepEqual(f.estado(), depois);
});
