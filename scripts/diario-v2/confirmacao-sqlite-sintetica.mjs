import { randomUUID } from 'node:crypto';

// Prova local; não provisiona tabelas, abre banco, lê credenciais ou aceita autoridade do cliente.
const id = v => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 160;
const campos = (v, ks) => v && typeof v === 'object' &&
  Object.keys(v).length === ks.length && ks.every(k => Object.hasOwn(v, k));
const resultado = estado => ({ estado });

function normalizar(pedido) {
  if (!campos(pedido, ['snapshotId', 'confirmado', 'escolhas']) || !id(pedido.snapshotId) ||
      pedido.confirmado !== true || !Array.isArray(pedido.escolhas) ||
      pedido.escolhas.length < 1 || pedido.escolhas.length > 500) return null;
  const linhas = new Set(), alunos = new Set(), pares = [];
  for (const e of pedido.escolhas) {
    if (!campos(e, ['linha', 'estudanteId']) || !Number.isSafeInteger(e.linha) || e.linha < 1 ||
        !id(e.estudanteId) || linhas.has(e.linha) || alunos.has(e.estudanteId)) return null;
    linhas.add(e.linha);
    alunos.add(e.estudanteId);
    pares.push([e.linha, e.estudanteId]);
  }
  return pares.sort((a, b) => a[0] - b[0]);
}

/** A porta local recebe a mesma conexão sob transação e um contexto verificado
 *  pelo servidor. Ela é síncrona, somente leitura e independente do pedido de rename.
 *  Os snapshots são gerados pelo servidor; esta função jamais os cria ou atualiza.
 */
export function confirmarNomeSQLiteSintetico(db, autorizar, sessaoVerificada, destino, pedido) {
  const argumentos = normalizar(pedido);
  if (!argumentos) return resultado('confirmacao-invalida');
  const { contaId, contextoSessao } = sessaoVerificada ?? {};
  const { instituicaoId, turmaId, espacoId, componenteId } = destino ?? {};
  if (![contaId, contextoSessao, instituicaoId, turmaId, espacoId, componenteId].every(id)) return resultado('indisponivel');
  const snapshotId = pedido.snapshotId;
  const assinatura = JSON.stringify(argumentos);
  let iniciou = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    iniciou = true;
    const resposta = executar();
    db.exec(resposta.estado === 'confirmado' ? 'COMMIT' : 'ROLLBACK');
    return resposta;
  } catch {
    if (iniciou && db.isTransaction) db.exec('ROLLBACK');
    return resultado('falha-transacional');
  }

  function executar() {
    const escopo = { contaId, contextoSessao, instituicaoId, turmaId, espacoId, componenteId, acao: 'confirmar-nome-d36' };
    if (autorizar(db, escopo) !== true) return resultado('indisponivel');
    const snapshot = db.prepare(`SELECT revisao, previa FROM prova_snapshot
      WHERE id = ? AND conta = ? AND sessao = ? AND instituicao = ? AND turma = ? AND espaco = ? AND componente = ?`)
      .get(snapshotId, contaId, contextoSessao, instituicaoId, turmaId, espacoId, componenteId);
    if (!snapshot) return resultado('indisponivel');
    const turma = db.prepare('SELECT revisao FROM prova_turma WHERE instituicao = ? AND id = ? AND ativa = 1')
      .get(instituicaoId, turmaId);
    if (!turma) return resultado('indisponivel');
    const recibo = db.prepare('SELECT assinatura, alteracoes FROM prova_recibo WHERE snapshot = ?').get(snapshotId);
    if (recibo) return recibo.assinatura === assinatura
      ? { estado: 'confirmado', alteracoes: recibo.alteracoes } : resultado('conflito-confirmacao');
    if (snapshot.revisao !== turma.revisao) return resultado('revisao-desatualizada');
    const previa = JSON.parse(snapshot.previa);
    if (previa.escopo?.instituicaoId !== instituicaoId || previa.escopo?.turmaId !== turmaId ||
        previa.listaAptaParaAnalisarAusencias !== true) return resultado('revisao-necessaria');
    const linhas = new Map(previa.linhas.map(l => [l.linha, l]));
    const lerPessoa = db.prepare('SELECT nome, matricula FROM prova_estudante WHERE instituicao = ? AND id = ?');
    const lerVinculo = db.prepare(`SELECT turma, ativa FROM prova_vinculo
      WHERE instituicao = ? AND estudante = ? LIMIT 2`);
    const lerMatriculaAlheia = db.prepare(`SELECT 1 FROM prova_estudante WHERE instituicao = ?
      AND matricula = ? AND id <> ? LIMIT 1`);
    const atualizar = db.prepare('UPDATE prova_estudante SET nome = ? WHERE instituicao = ? AND id = ? AND nome = ?');
    const historico = db.prepare(`INSERT INTO prova_historico(snapshot, instituicao, turma, estudante, conta, anterior, novo)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    let alteracoes = 0;
    for (const [linha, estudanteId] of argumentos) {
      const oficial = linhas.get(linha);
      if (oficial?.estado !== 'sugestao' || oficial.candidatos.length !== 1 ||
          oficial.candidatos[0].id !== estudanteId) return resultado('revisao-necessaria');
      const vinculos = lerVinculo.all(instituicaoId, estudanteId);
      if (vinculos.length !== 1 || vinculos[0].ativa !== 1 || vinculos[0].turma !== turmaId) {
        return resultado('revisao-necessaria');
      }
      const pessoa = lerPessoa.get(instituicaoId, estudanteId);
      if (!pessoa || pessoa.nome !== oficial.candidatos[0].nome ||
          (oficial.matricula && pessoa.matricula && oficial.matricula !== pessoa.matricula) ||
          (oficial.matricula && lerMatriculaAlheia.get(instituicaoId, oficial.matricula, estudanteId))) {
        return resultado('revisao-necessaria');
      }
      if (pessoa.nome === oficial.nome) continue;
      if (atualizar.run(oficial.nome, instituicaoId, estudanteId, pessoa.nome).changes !== 1) {
        return resultado('revisao-desatualizada');
      }
      historico.run(snapshotId, instituicaoId, turmaId, estudanteId, contaId, pessoa.nome, oficial.nome);
      alteracoes++;
    }
    if (alteracoes && db.prepare('UPDATE prova_turma SET revisao = ? WHERE instituicao = ? AND id = ? AND revisao = ?')
      .run(randomUUID(), instituicaoId, turmaId, snapshot.revisao).changes !== 1) return resultado('revisao-desatualizada');
    db.prepare('INSERT INTO prova_recibo(snapshot, assinatura, alteracoes) VALUES (?, ?, ?)')
      .run(snapshotId, assinatura, alteracoes);
    return { estado: 'confirmado', alteracoes };
  }
}
