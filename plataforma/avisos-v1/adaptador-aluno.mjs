import { criarSessaoDeAvisos } from './sessao-aluno.mjs';

// Interface candidata, apenas para fixture. A porta é vinculada ao acesso pelo
// chamador. Seu contexto de autorização e o armazenamento não são definidos aqui.
const prioridades = new Set(['urgente', 'importante', 'normal']);
const idValido = id => Number.isSafeInteger(id) && id > 0;
const versaoValida = valor => typeof valor === 'string' && valor.trim() === valor && valor.length > 0 && valor.length <= 120;

function adaptarLista(resposta) {
  if (resposta?.ok !== true || !Array.isArray(resposta.avisos)) return null;
  const registros = new Map();
  for (const item of resposta.avisos) {
    if (!idValido(item?.id) || registros.has(item.id)
      || !versaoValida(item.versaoDeLeitura) || !versaoValida(item.versaoDoConteudo)
      || !prioridades.has(item.prioridade) || typeof item.lido !== 'boolean') return null;
    // Conteúdo, quando presente, vem do mesmo envelope que autoriza a ocorrência
    // e suas versões. Não buscar texto por identificador em cache de outro acesso.
    const conteudo = typeof item.titulo === 'string' && item.titulo.trim()
      && typeof item.texto === 'string'
      ? Object.freeze({ titulo: item.titulo, texto: item.texto,
          prioridade: item.prioridade, remetente: typeof item.remetente === 'string' ? item.remetente : null })
      : null;
    registros.set(item.id, Object.freeze({
      id: item.id, versaoDeLeitura: item.versaoDeLeitura,
      versaoDoConteudo: item.versaoDoConteudo,
      priority: item.prioridade, is_read: item.lido, conteudo,
    }));
  }
  return registros;
}

// Cada id representa uma ocorrência, não a série. A versão de leitura muda
// quando o professor invalida leituras existentes; edição sem reset preserva-a.
export function criarAdaptadorDeAvisos() {
  const sessao = criarSessaoDeAvisos();
  let contexto = null;
  return Object.freeze({
    abrirAcesso(porta) {
      const ticket = sessao.novoAcesso();
      const atual = {};
      contexto = atual;
      let registros = null, carregando = false;
      return Object.freeze({
        async carregar() {
          if (contexto !== atual) return 'ignorada';
          if (registros || carregando) return 'ja-solicitada';
          carregando = true;
          try {
            const resposta = await porta.listar();
            if (contexto !== atual) return 'ignorada';
            const dados = adaptarLista(resposta);
            if (!dados || !sessao.receber(ticket, [...dados.values()])) return 'indisponivel';
            registros = dados;
            return 'carregada';
          } catch {
            return contexto === atual ? 'indisponivel' : 'ignorada';
          } finally {
            carregando = false;
          }
        },
        fechar() { if (contexto === atual) sessao.fechar(); },
        navegar(sentido) { return contexto === atual && sessao.navegar(sentido); },
        estado() { return contexto === atual ? sessao.estado() : null; },
        conteudoAtual() {
          if (contexto !== atual) return null;
          const estado = sessao.estado();
          return estado.aberto ? registros?.get(estado.id)?.conteudo ?? null : null;
        },
        async confirmarLeitura(id) {
          if (contexto !== atual) return 'ignorada';
          const item = registros?.get(id);
          const intencao = item && sessao.solicitarConfirmacao(id);
          if (!intencao) return 'ignorada';
          const pedido = Object.freeze({
            id, versaoDeLeitura: item.versaoDeLeitura, versaoDoConteudo: item.versaoDoConteudo,
          });
          let resultado = null;
          try {
            const recibo = await porta.confirmar(pedido);
            if (contexto !== atual) return 'ignorada';
            if (recibo?.ok === true && recibo.marked === 1 && recibo.id === pedido.id
              && recibo.versaoDeLeitura === pedido.versaoDeLeitura && versaoValida(recibo.versaoDoConteudo)) {
              if (recibo.versaoDoConteudo === pedido.versaoDoConteudo) {
                resultado = 'confirmada';
              } else {
                // A edição pode preservar um recibo histórico. Não o atribuir ao
                // conteúdo atual: reconciliar só com uma consulta autorizada.
                const resposta = await porta.listar();
                if (contexto !== atual) return 'ignorada';
                const corrente = adaptarLista(resposta)?.get(id);
                if (corrente?.is_read === true && corrente.versaoDeLeitura === pedido.versaoDeLeitura
                  && corrente.versaoDoConteudo === pedido.versaoDoConteudo) resultado = 'reconciliada';
              }
            }
          } catch {
            if (contexto !== atual) return 'ignorada';
          }
          const transicao = sessao.concluirConfirmacao(intencao, resultado ? { ok: true, marked: 1 } : null);
          return transicao === 'confirmada' ? resultado : transicao;
        },
      });
    },
    encerrarAcesso() { contexto = null; sessao.limpar(); },
  });
}
