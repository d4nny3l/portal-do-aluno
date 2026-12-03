// Avisos V1 (DEC-001/002/007/008/023): núcleo de sessão do estudante.
// Não autoriza nem persiste a leitura. Só recebe a lista já autorizada pelo portal.
const ordens = new Map([['urgente', 0], ['importante', 1], ['normal', 2]]);
const idValido = id => Number.isSafeInteger(id) && id > 0;
const naoLido = status => status === false || status === 0 || status === '0';

export function selecionarPendencias(avisos) {
  if (!Array.isArray(avisos)) return { pendencias: [], ordenacao: 'indisponivel' };
  const frequencia = new Map();
  for (const aviso of avisos) {
    if (idValido(aviso?.id)) frequencia.set(aviso.id, (frequencia.get(aviso.id) ?? 0) + 1);
  }
  const pendencias = avisos
    .filter(aviso => idValido(aviso?.id) && frequencia.get(aviso.id) === 1 && naoLido(aviso.is_read));
  if (!pendencias.every(aviso => ordens.has(aviso.priority))) {
    return { pendencias: pendencias.map(aviso => aviso.id), ordenacao: 'origem-sem-prioridade-confirmada' };
  }
  return {
    pendencias: pendencias.sort((a, b) => ordens.get(a.priority) - ordens.get(b.priority)).map(aviso => aviso.id),
    ordenacao: 'prioridade',
  };
}

export function criarSessaoDeAvisos() {
  let acesso = null, carregado = false, aberto = false, posicao = 0;
  let fila = [], emConfirmacao = null, erro = null, ordenacao = 'indisponivel';
  function limpar() {
    acesso = null; carregado = false; aberto = false; posicao = 0;
    fila = []; emConfirmacao = null; erro = null; ordenacao = 'indisponivel';
  }
  return Object.freeze({
    novoAcesso() {
      limpar();
      acesso = Object.freeze({});
      return acesso;
    },
    limpar,
    receber(ticket, avisos) {
      if (ticket !== acesso || acesso === null || carregado || !Array.isArray(avisos)) return false;
      carregado = true;
      const resultado = selecionarPendencias(avisos);
      fila = resultado.pendencias;
      ordenacao = resultado.ordenacao;
      aberto = fila.length > 0 && ordenacao === 'prioridade';
      return true;
    },
    fechar() {
      aberto = false;
      erro = null;
    },
    navegar(sentido) {
      if (!aberto || emConfirmacao || (sentido !== -1 && sentido !== 1)) return false;
      const proxima = posicao + sentido;
      if (proxima < 0 || proxima >= fila.length) return false;
      posicao = proxima; erro = null;
      return true;
    },
    solicitarConfirmacao(id) {
      if (!aberto || emConfirmacao || fila[posicao] !== id) return null;
      erro = null;
      emConfirmacao = Object.freeze({ id });
      return emConfirmacao;
    },
    concluirConfirmacao(intent, recibo) {
      if (emConfirmacao === null || intent !== emConfirmacao) return 'ignorada';
      emConfirmacao = null;
      if (recibo?.ok !== true || recibo.marked !== 1) {
        if (aberto) erro = 'Não foi possível confirmar a leitura. Tente novamente.';
        return 'nao-confirmada';
      }
      // O adaptador encaminha apenas o recibo da requisição unitária correspondente.
      fila = fila.filter(id => id !== intent.id);
      posicao = Math.min(posicao, Math.max(0, fila.length - 1));
      if (fila.length === 0) aberto = false;
      return 'confirmada';
    },
    estado() {
      return { aberto, id: aberto ? fila[posicao] : null, quantidadePendente: fila.length,
        posicao: aberto ? posicao + 1 : null, ordenacao, confirmando: emConfirmacao !== null, erro };
    },
  });
}
