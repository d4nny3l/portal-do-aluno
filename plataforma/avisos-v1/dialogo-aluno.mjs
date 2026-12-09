// Apresentação isolada. Não carrega dados, escolhe destinatários nem está ligada ao Portal.
export function montarDialogoDeAvisos(root, { prefixo, fluxo, focoDeRetorno }) {
  if (!/^[a-z][a-z0-9_-]*$/u.test(prefixo) || typeof fluxo?.conteudoAtual !== 'function') {
    throw new TypeError('Informe um prefixo e o fluxo autorizado de Avisos.');
  }
  const doc = root.ownerDocument;
  function criar(tag, texto) {
    const el = doc.createElement(tag);
    if (texto !== undefined) el.textContent = texto;
    return el;
  }
  function botao(texto, classe, acao) {
    const el = criar('button', texto);
    el.type = 'button';
    el.className = classe;
    el.addEventListener('click', acao);
    return el;
  }
  const modal = criar('dialog');
  modal.className = 'aviso-v1-dialogo';
  const titulo = criar('h2');
  titulo.id = prefixo + '-titulo';
  titulo.tabIndex = -1;
  modal.setAttribute('aria-labelledby', titulo.id);
  const progresso = criar('p');
  progresso.className = 'aviso-v1-progresso';
  const meta = criar('p');
  meta.className = 'aviso-v1-meta';
  const texto = criar('p');
  texto.className = 'aviso-v1-texto';
  const status = criar('p');
  status.setAttribute('role', 'status');
  const acoes = criar('div');
  acoes.className = 'aviso-v1-acoes';
  let visivel = null, focoAnterior = null, encerrado = false;
  const anterior = botao('Anterior', 'aviso-v1-secundario', () => navegar(-1));
  const proximo = botao('Próximo', 'aviso-v1-secundario', () => navegar(1));
  const fecharBotao = botao('Fechar', 'aviso-v1-secundario', fechar);
  const confirmar = botao('Marcar como lido', 'aviso-v1-principal', async () => {
    if (encerrado || visivel === null) return;
    const id = visivel;
    const pendente = fluxo.confirmarLeitura(id);
    renderizar();
    try { await pendente; }
    catch { /* O adaptador é responsável por refletir falha no estado. */ }
    if (encerrado || !modal.open) return;
    renderizar();
    if (modal.open && visivel === id && !confirmar.disabled) confirmar.focus();
  });
  acoes.append(anterior, proximo, fecharBotao, confirmar);
  modal.append(progresso, titulo, meta, texto, status, acoes);
  modal.addEventListener('cancel', event => { event.preventDefault(); fechar(); });
  root.append(modal);

  function exibirFechado() {
    visivel = null;
    titulo.textContent = meta.textContent = texto.textContent = progresso.textContent = status.textContent = '';
    if (!modal.open) return;
    modal.close();
    const retorno = focoAnterior?.isConnected ? focoAnterior : focoDeRetorno;
    if (retorno?.isConnected) retorno.focus();
    focoAnterior = null;
  }
  function fechar() {
    fluxo.fechar();
    exibirFechado();
  }
  function navegar(sentido) {
    if (fluxo.navegar(sentido)) renderizar();
  }
  function renderizar() {
    if (encerrado) return;
    const estado = fluxo.estado();
    const item = estado?.aberto && fluxo.conteudoAtual();
    if (!item || typeof item.titulo !== 'string' || !item.titulo.trim() || typeof item.texto !== 'string') {
      exibirFechado();
      return;
    }
    const novo = estado.id !== visivel;
    visivel = estado.id;
    titulo.textContent = item.titulo;
    meta.textContent = [{ urgente: 'Urgente', importante: 'Importante', normal: 'Normal' }[item.prioridade], item.remetente].filter(x => typeof x === 'string' && x.trim()).join(' · ');
    texto.textContent = item.texto;
    progresso.textContent = 'Aviso ' + estado.posicao + ' de ' + estado.quantidadePendente;
    status.textContent = estado.confirmando ? 'Confirmando leitura…' : (estado.erro || '');
    anterior.disabled = estado.confirmando || estado.posicao <= 1;
    proximo.disabled = estado.confirmando || estado.posicao >= estado.quantidadePendente;
    confirmar.disabled = estado.confirmando;
    if (!modal.open) {
      focoAnterior = doc.activeElement === doc.body ? focoDeRetorno : doc.activeElement;
      modal.showModal();
    }
    if (novo) titulo.focus();
  }

  return Object.freeze({
    renderizar, fechar,
    desmontar() {
      if (encerrado) return;
      fechar();
      encerrado = true;
      modal.remove();
    },
  });
}
