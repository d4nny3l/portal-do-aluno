import { criarSessaoDeAvisos } from './sessao-aluno.mjs';

// Interface candidata, apenas para fixture. A porta é vinculada ao acesso pelo
// chamador. Seu contexto de autorização e o armazenamento não são definidos aqui.
const prioridades = new Set(['urgente', 'importante', 'normal']);
const idValido = id => Number.isSafeInteger(id) && id > 0;
const versaoValida = valor => typeof valor === 'string' && valor.trim() === valor && valor.length > 0;

function adaptarLista(resposta) {
  if (resposta?.ok !== true || !Array.isArray(resposta.avisos)) return null;
  const registros = new Map();
  for (const item of resposta.avisos) {
    if (!idValido(item?.id) || registros.has(item.id)
      || !versaoValida(item.versaoDeLeitura)
      || !prioridades.has(item.prioridade) || typeof item.lido !== 'boolean') return null;
    registros.set(item.id, Object.freeze({
      id: item.id, versaoDeLeitura: item.versaoDeLeitura,
      priority: item.prioridade, is_read: item.lido,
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
        async confirmarLeitura(id) {
          if (contexto !== atual) return 'ignorada';
          const item = registros?.get(id);
          const intencao = item && sessao.solicitarConfirmacao(id);
          if (!intencao) return 'ignorada';
          const pedido = Object.freeze({ id, versaoDeLeitura: item.versaoDeLeitura });
          let valido = false;
          try {
            const recibo = await porta.confirmar(pedido);
            if (contexto !== atual) return 'ignorada';
            valido = recibo?.ok === true && recibo.marked === 1 && recibo.id === pedido.id
              && recibo.versaoDeLeitura === pedido.versaoDeLeitura;
          } catch {
            if (contexto !== atual) return 'ignorada';
          }
          return sessao.concluirConfirmacao(intencao, valido ? { ok: true, marked: 1 } : null);
        },
      });
    },
    encerrarAcesso() { contexto = null; sessao.limpar(); },
  });
}
