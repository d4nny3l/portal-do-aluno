import { randomUUID } from 'node:crypto';
import { preverConciliacao } from '../../plataforma/diario-v2/conciliacao.mjs';

const chave = (...partes) => JSON.stringify(partes);
const id = valor => typeof valor === 'string' && valor.trim() === valor && valor.length > 0 && valor.length <= 160;
const exato = (valor, campos) => valor && typeof valor === 'object' &&
  Object.keys(valor).length === campos.length && campos.every(campo => Object.hasOwn(valor, campo));
const falha = estado => ({ estado });

/**
 * Ensaio em um único processo, com autoridade e estado exclusivamente fictícios.
 * sessaoVerificada é resolvida pela porta de sessão do servidor, nunca pelo cliente.
 * A única operação escrita aqui é confirmar o nome oficial de um estudante existente.
 */
export function criarConfirmacaoSintetica(fixture, agora) {
  let banco = { estado: structuredClone(fixture), recibos: new Map() };
  const revisoes = new Map();

  function autorizar(sessaoVerificada, destino) {
    const { estado } = banco;
    const { contaId, contextoSessao } = sessaoVerificada ?? {};
    const { instituicaoId, turmaId } = destino ?? {};
    if (![contaId, contextoSessao, instituicaoId, turmaId].every(id)) return null;
    const instante = agora();
    if (!Number.isSafeInteger(instante)) return null;
    const sessao = estado.sessoes.find(s => s.contaId === contaId && s.contextoSessao === contextoSessao);
    const turma = estado.turmas.find(t => t.instituicaoId === instituicaoId && t.turmaId === turmaId && t.ativa === true);
    const temPermissao = acao => estado.concessoes.some(g => g.contaId === contaId &&
      g.instituicaoId === instituicaoId && g.turmaId === turmaId && g.acao === acao && g.ativa === true);
    if (!turma || !sessao || sessao.revogada !== false || !Number.isSafeInteger(sessao.venceEm) ||
        sessao.venceEm <= instante || !temPermissao('revisar-nome-d36') ||
        !temPermissao('confirmar-nome-d36') || !temPermissao('ler-matricula-d36')) return null;
    return { turma, escopo: chave(contaId, contextoSessao, instituicaoId, turmaId), instituicaoId, turmaId, contaId };
  }

  function revisar(sessaoVerificada, destino, colagem) {
    const acesso = autorizar(sessaoVerificada, destino);
    if (!acesso) return falha('indisponivel');
    const { turma, escopo, instituicaoId, turmaId } = acesso;
    const { estado } = banco;
    const candidatos = estado.vinculos.filter(v => v.instituicaoId === instituicaoId && v.turmaId === turmaId && v.ativo === true);
    try {
      const estudantes = candidatos.map(({ estudanteId }) => {
        const pessoa = estado.estudantes.find(e => e.instituicaoId === instituicaoId && e.id === estudanteId);
        return { instituicaoId, turmaId, id: estudanteId, nome: pessoa?.nome, matricula: pessoa?.matricula };
      });
      const previa = preverConciliacao({ escopo: { instituicaoId, turmaId }, estudantes, colagem });
      const snapshotId = randomUUID();
      revisoes.set(snapshotId, { escopo, revisao: turma.revisao, previa });
      return structuredClone({ estado: 'revisado', snapshotId, previa });
    } catch {
      return falha('indisponivel');
    }
  }

  function confirmar(sessaoVerificada, destino, pedido) {
    const acesso = autorizar(sessaoVerificada, destino);
    if (!acesso) return falha('indisponivel');
    if (!exato(pedido, ['snapshotId', 'confirmado', 'escolhas']) || pedido.confirmado !== true ||
        !id(pedido.snapshotId) || !Array.isArray(pedido.escolhas) || !pedido.escolhas.length ||
        pedido.escolhas.length > 500) return falha('confirmacao-invalida');

    const snapshot = revisoes.get(pedido.snapshotId);
    if (!snapshot || snapshot.escopo !== acesso.escopo) return falha('indisponivel');
    const linhas = new Set(), estudantes = new Set(), escolhas = [];
    for (const escolha of pedido.escolhas) {
      if (!exato(escolha, ['linha', 'estudanteId']) || !Number.isSafeInteger(escolha.linha) || escolha.linha < 1 ||
          !id(escolha.estudanteId) || linhas.has(escolha.linha) || estudantes.has(escolha.estudanteId)) {
        return falha('confirmacao-invalida');
      }
      linhas.add(escolha.linha);
      estudantes.add(escolha.estudanteId);
      escolhas.push([escolha.linha, escolha.estudanteId]);
    }
    escolhas.sort((a, b) => a[0] - b[0]);
    const assinatura = JSON.stringify(escolhas);
    const recebido = banco.recibos.get(pedido.snapshotId);
    if (recebido) return recebido.assinatura === assinatura ? { ...recebido.resposta } : falha('conflito-confirmacao');
    if (snapshot.revisao !== acesso.turma.revisao) return falha('revisao-desatualizada');
    if (!snapshot.previa.listaAptaParaAnalisarAusencias) return falha('revisao-necessaria');

    // Valida em uma cópia privada. Nenhum caminho de recusa publica parte do lote.
    const proximo = structuredClone(banco.estado);
    let alteracoes = 0;
    for (const [linha, estudanteId] of escolhas) {
      const oficial = snapshot.previa.linhas.find(r => r.linha === linha);
      if (oficial?.estado !== 'sugestao' || oficial.candidatos.length !== 1 ||
          oficial.candidatos[0].id !== estudanteId) return falha('revisao-necessaria');
      // Identidade institucional é compartilhada. Esta prova não renomeia quem já possui
      // histórico/vínculo também em outra turma, sem política de escopo homologada.
      const vinculos = proximo.vinculos.filter(v => v.instituicaoId === acesso.instituicaoId && v.estudanteId === estudanteId);
      if (vinculos.length !== 1 || !vinculos[0].ativo || vinculos[0].turmaId !== acesso.turmaId) {
        return falha('revisao-necessaria');
      }
      const pessoa = proximo.estudantes.find(e => e.instituicaoId === acesso.instituicaoId && e.id === estudanteId);
      if (!pessoa || (oficial.matricula && pessoa.matricula && oficial.matricula !== pessoa.matricula) ||
          (oficial.matricula && proximo.estudantes.some(e => e.instituicaoId === acesso.instituicaoId &&
             e.id !== estudanteId && e.matricula === oficial.matricula))) return falha('revisao-necessaria');
      if (pessoa.nome === oficial.nome) continue;
      proximo.historico.push({ instituicaoId: acesso.instituicaoId, turmaId: acesso.turmaId,
        contaId: acesso.contaId, estudanteId, de: pessoa.nome, para: oficial.nome });
      pessoa.nome = oficial.nome;
      alteracoes++;
    }
    if (alteracoes > 0) {
      proximo.turmas.find(t => t.instituicaoId === acesso.instituicaoId && t.turmaId === acesso.turmaId).revisao = randomUUID();
    }
    const resposta = { estado: 'confirmado', alteracoes };
    // Ponto único de commit síncrono da prova. Não modela concorrência de rede ou recuperação de processo.
    const recibos = new Map(banco.recibos).set(pedido.snapshotId, { assinatura, resposta });
    banco = { estado: proximo, recibos };
    return { ...resposta };
  }

  return { revisar, confirmar, inspecionarFixture: () => structuredClone(banco.estado) };
}
