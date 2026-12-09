// Prova isolada do contrato D36. Não é importada pelo Worker ou pelo portal.
// As tabelas nomeadas abaixo pertencem somente à fixture do ensaio.

const lerTurma = `
WITH autorizado AS (
  SELECT t.instituicao_id, t.turma_id, t.nome, t.revisao,
         EXISTS (
           SELECT 1 FROM d36_permissoes p
           WHERE p.conta_id = ?1 AND p.instituicao_id = t.instituicao_id
             AND p.turma_id = t.turma_id AND p.espaco_id = ?6 AND p.componente_id = ?7
             AND p.papel = 'professor'
             AND p.acao = 'diario.roster.matricula.ler' AND p.ativa = 1
         ) AS pode_ler_matricula
  FROM d36_turmas t
  WHERE t.instituicao_id = ?3 AND t.turma_id = ?4 AND t.ativo = 1
    AND EXISTS (
      SELECT 1 FROM d36_sessoes s
      WHERE s.conta_id = ?1 AND s.contexto_sessao = ?2
        AND s.revogada = 0 AND s.expira_em > ?5
    )
    AND EXISTS (
      SELECT 1 FROM d36_permissoes p
      WHERE p.conta_id = ?1 AND p.instituicao_id = t.instituicao_id
        AND p.turma_id = t.turma_id AND p.espaco_id = ?6 AND p.componente_id = ?7
             AND p.papel = 'professor'
        AND p.acao = 'diario.roster.ler' AND p.ativa = 1
    )
)
SELECT a.instituicao_id, a.turma_id, a.nome AS turma_nome, a.revisao,
       m.estudante_id, e.nome AS estudante_nome,
       CASE WHEN a.pode_ler_matricula THEN m.matricula_externa ELSE NULL END AS matricula_externa
FROM autorizado a
LEFT JOIN (
  d36_matriculas m LEFT JOIN d36_estudantes e
    ON e.instituicao_id = m.instituicao_id AND e.estudante_id = m.estudante_id
) ON m.instituicao_id = a.instituicao_id AND m.turma_id = a.turma_id AND m.ativa = 1
ORDER BY m.estudante_id
LIMIT 501`;

const identificador = x => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(x);
const texto = x => typeof x === 'string' && x.trim() !== '';
const autorizado = (attrs, keys) => keys.every(key => identificador(attrs?.[key]));
const indisponivel = () => ({ ok: false, codigo: 'indisponivel' });

/**
 * A única porta de banco é read(statement, params), de uma credencial/adaptador
 * read-only. Relógio e sessão são fornecidos no servidor, nunca pelo navegador.
 * A sessão precisa ter sido verificada para o pedido pela infraestrutura de Auth;
 * o SELECT revalida, no mesmo snapshot, sessão e autorização exata por
 * espaço, instituição, turma, componente e ação. Cada projeção de matrícula
 * exige autorização no mesmo recorte; esta fixture não define a API de produção.
 */
export function criarLeitorRosterD36({ read, agora }) {
  if (typeof read !== 'function' || typeof agora !== 'function') throw new TypeError('Leitura e relógio do servidor são obrigatórios.');
  return async function lerRoster({ sessaoVerificada, destino } = {}) {
    if (!autorizado(sessaoVerificada, ['contaId', 'contextoSessao']) ||
        !autorizado(destino, ['instituicaoId', 'turmaId', 'espacoId', 'componenteId'])) return indisponivel();
    const { contaId, contextoSessao } = sessaoVerificada;
    const { instituicaoId, turmaId, espacoId, componenteId } = destino;
    try {
      const instante = agora();
      if (!Number.isSafeInteger(instante) || instante < 0) return indisponivel();
      const rows = await read(lerTurma, [contaId, contextoSessao, instituicaoId, turmaId, instante, espacoId, componenteId]);
      if (!Array.isArray(rows) || !rows.length || rows.length > 500) return indisponivel();
      const [cabecalho] = rows;
      if (!texto(cabecalho?.turma_nome) || !identificador(cabecalho?.revisao)) return indisponivel();
      const estudantes = [];
      const ids = new Set();
      for (const row of rows) {
        if (!row || row.instituicao_id !== instituicaoId || row.turma_id !== turmaId ||
            row.revisao !== cabecalho.revisao || row.turma_nome !== cabecalho.turma_nome) return indisponivel();
        if (row.estudante_id === null && row.estudante_nome === null && row.matricula_externa === null && rows.length === 1) continue;
        if (!identificador(row.estudante_id) || ids.has(row.estudante_id) || !texto(row.estudante_nome) ||
            (row.matricula_externa !== null && !texto(row.matricula_externa))) return indisponivel();
        ids.add(row.estudante_id);
        const estudante = { id: row.estudante_id, nome: row.estudante_nome, instituicaoId, turmaId };
        if (row.matricula_externa !== null) estudante.matricula = row.matricula_externa;
        estudantes.push(estudante);
      }
      return { ok: true, envelope: { escopo: { contaId, contextoSessao, instituicaoId, turmaId, espacoId, componenteId },
        turmaNome: cabecalho.turma_nome, revisao: cabecalho.revisao, estudantes } };
    } catch {
      // Não revelar existência da turma, nomes ou erro interno.
      return indisponivel();
    }
  };
}
