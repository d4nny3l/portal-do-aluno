// SQLite descartável para o ensaio local de navegador. Não define API produtiva.
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

module.exports = async function respostasDoRoster() {
  const { criarLeitorRosterD36 } = await import('./roster-leitura-sintetica.mjs');
  const temp = mkdtempSync(join(tmpdir(), 'd36-navegador-'));
  const arquivo = join(temp, 'lista.sqlite');
  const sessaoVerificada = { contaId: 'docente-fixture', contextoSessao: 'sessao-fixture' };
  const recorte = { instituicaoId: 'escola-fixture', espacoId: 'espaco-fixture', componenteId: 'matematica-fixture' };
  try {
    const db = new DatabaseSync(arquivo);
    try {
      db.exec(`
        CREATE TABLE d36_sessoes (conta_id TEXT, contexto_sessao TEXT, revogada INTEGER, expira_em INTEGER);
        CREATE TABLE d36_turmas (instituicao_id TEXT, turma_id TEXT, nome TEXT, revisao TEXT, ativo INTEGER);
        CREATE TABLE d36_permissoes (conta_id TEXT, instituicao_id TEXT, turma_id TEXT, espaco_id TEXT, componente_id TEXT, papel TEXT, acao TEXT, ativa INTEGER);
        CREATE TABLE d36_estudantes (instituicao_id TEXT, estudante_id TEXT, nome TEXT);
        CREATE TABLE d36_matriculas (instituicao_id TEXT, turma_id TEXT, estudante_id TEXT, matricula_externa TEXT, ativa INTEGER);
        INSERT INTO d36_sessoes VALUES ('docente-fixture','sessao-fixture',0,200);
      `);
      for (const [id, aluno] of [['11', 'Lia Exemplo'], ['22', 'Rui Exemplo']]) {
        const { instituicaoId, espacoId, componenteId } = recorte;
        db.prepare('INSERT INTO d36_turmas VALUES(?,?,?,?,1)').run(instituicaoId, id, 'Cadastro sintético ' + id, 'rev-' + id);
        db.prepare('INSERT INTO d36_permissoes VALUES(?,?,?,?,?,\'professor\',\'diario.roster.ler\',1)').run(sessaoVerificada.contaId, instituicaoId, id, espacoId, componenteId);
        db.prepare('INSERT INTO d36_estudantes VALUES(?,?,?)').run(instituicaoId, 'interno-' + id, aluno);
        db.prepare('INSERT INTO d36_matriculas VALUES(?,?,?,?,1)').run(instituicaoId, id, 'interno-' + id, '00' + id);
      }
    } finally { db.close(); }
    const original = readFileSync(arquivo);
    const leitura = new DatabaseSync(arquivo, { readOnly: true });
    try {
      const ler = criarLeitorRosterD36({ agora: () => 100, read: (sql, args) => leitura.prepare(sql).all(...args) });
      const respostas = {};
      for (const turmaId of ['11','22']) {
        const destino = { ...recorte, turmaId };
        const resposta = await ler({ sessaoVerificada, destino });
        assert.equal(resposta.ok, true);
        assert.equal(resposta.envelope.estudantes.length, 1);
        assert.equal(Object.hasOwn(resposta.envelope.estudantes[0], 'matricula'), false);
        respostas[turmaId] = resposta.envelope;
      }
      for (const chave of ['instituicaoId', 'espacoId', 'componenteId']) {
        const resposta = await ler({ sessaoVerificada, destino: { ...recorte, turmaId: '11', [chave]: 'fora-do-recorte' } });
        assert.deepEqual(resposta, { ok: false, codigo: 'indisponivel' });
      }
      return respostas;
    } finally {
      leitura.close();
      assert.deepEqual(readFileSync(arquivo), original);
    }
  } finally { rmSync(temp, { recursive: true, force: true }); }
};
