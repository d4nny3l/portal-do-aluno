// Modelo de contrato server-side, exclusivamente sintético e sem consumidor.
// Não importa Worker, Auth, D1, KV ou rotas. Dossiê #165: DEC-001/002/005/006/016/018/019/020/022/023.
const prioridades = new Set(['urgente', 'importante', 'normal']);
const chave = (...dados) => JSON.stringify(dados);
const inteiro = x => Number.isSafeInteger(x) && x >= 0;
const id = x => inteiro(x) && x > 0;
const identificador = x => typeof x === 'string' && x.length > 0 && x.length <= 120 && x === x.trim();
const indisponivel = () => ({ ok: false, erro: 'indisponivel' });
const desatualizado = () => ({ ok: false, erro: 'versao-desatualizada' });

/**
 * consultarFixture() is a synchronous snapshot from the synthetic test server.
 * The receipt critical section never yields: current scope, lifecycle, version
 * and first write are checked together. This models, but does not implement,
 * a durable transaction or multi-isolate concurrency.
 */
export function criarServicoDeLeituraSintetico({ consultarFixture, agora }) {
  const recibos = new Map();

  function contexto(token) {
    if (typeof token !== 'object' || token === null) return null;
    const instante = agora();
    const dados = consultarFixture();
    const sessao = dados.sessoes.get(token);
    if (!inteiro(instante) || !sessao || sessao.revogada !== false || !inteiro(sessao.expiraEm)
      || instante >= sessao.expiraEm || !identificador(sessao.alunoId)
      || !Array.isArray(sessao.escopos)) return null;
    return { alunoId: sessao.alunoId, escopos: sessao.escopos, instante, ocorrencias: dados.ocorrencias };
  }

  function disponiveis(ctx) {
    if (!Array.isArray(ctx.ocorrencias)) return null;
    const visiveis = new Map();
    for (const aviso of ctx.ocorrencias) {
      if (!aviso || !ctx.escopos.some(escopo => escopo?.instituicaoId === aviso.instituicaoId
        && escopo.professorId === aviso.professorId) || !identificador(aviso.instituicaoId)
        || !identificador(aviso.professorId) || !Array.isArray(aviso.destinatarios)
        || !aviso.destinatarios.includes(ctx.alunoId)
        || aviso.estado !== 'publicada' || !inteiro(aviso.publicadaEm)
        || aviso.publicadaEm > ctx.instante
        || (aviso.venceEm !== null && (!inteiro(aviso.venceEm) || ctx.instante >= aviso.venceEm))) continue;
      if (!id(aviso.id) || !identificador(aviso.versaoDeLeitura)
        || !identificador(aviso.versaoDoConteudo) || !prioridades.has(aviso.prioridade)
        || visiveis.has(aviso.id)) return null;
      visiveis.set(aviso.id, aviso);
    }
    return visiveis;
  }

  function reciboChave(ctx, aviso) {
    return chave(aviso.instituicaoId, aviso.professorId, ctx.alunoId, aviso.id, aviso.versaoDeLeitura);
  }

  return Object.freeze({
    vincularAcessoDeFixture(token) {
      return Object.freeze({
        listar() {
          const ctx = contexto(token);
          const avisos = ctx && disponiveis(ctx);
          if (!avisos) return indisponivel();
          return { ok: true, avisos: [...avisos.values()].map(aviso => ({
            id: aviso.id,
            versaoDeLeitura: aviso.versaoDeLeitura,
            versaoDoConteudo: aviso.versaoDoConteudo,
            prioridade: aviso.prioridade,
            lido: recibos.has(reciboChave(ctx, aviso)),
          })) };
        },
        confirmar(pedido) {
          const ctx = contexto(token);
          const avisos = ctx && disponiveis(ctx);
          // Não aceitar segundo destinatário, versão implícita, operação coletiva ou campos extras.
          if (!avisos || !pedido || !id(pedido.id)
            || !identificador(pedido.versaoDeLeitura) || !identificador(pedido.versaoDoConteudo)
            || Object.keys(pedido).length !== 3 || !['id', 'versaoDeLeitura', 'versaoDoConteudo']
              .every(campo => Object.hasOwn(pedido, campo))) return indisponivel();
          const aviso = avisos.get(pedido.id);
          if (!aviso) return indisponivel();
          if (aviso.versaoDeLeitura !== pedido.versaoDeLeitura) return desatualizado();
          const k = reciboChave(ctx, aviso);
          const existente = recibos.get(k);
          // Retry do pedido já efetivado retorna o mesmo recibo, ainda sob escopo e validade.
          if (existente?.versaoDoConteudo === pedido.versaoDoConteudo) return existente;
          if (aviso.versaoDoConteudo !== pedido.versaoDoConteudo) return desatualizado();
          // Ao preservar leituras, não atribuir o recibo antigo ao conteúdo novo.
          if (existente) return existente;
          const recibo = Object.freeze({
            ok: true, marked: 1, id: aviso.id, versaoDeLeitura: aviso.versaoDeLeitura,
            versaoDoConteudo: aviso.versaoDoConteudo, confirmadoEm: ctx.instante,
          });
          recibos.set(k, recibo);
          return recibo;
        },
      });
    },
    inspecionarRecibosDeFixture: () => [...recibos.values()],
  });
}
