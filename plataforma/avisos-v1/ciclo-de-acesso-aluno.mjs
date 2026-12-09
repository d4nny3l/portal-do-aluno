// Integração candidata: o portal deve chamar somente após autorizar a ficha.
// A porta nasce com esse acesso; jamais reaproveitar porta ou dados de outra ficha.
import { criarAdaptadorDeAvisos } from './adaptador-aluno.mjs';
import { montarDialogoDeAvisos } from './dialogo-aluno.mjs';

export function criarCicloDeAvisosDoAluno(raiz, { prefixo, focoDeRetorno }) {
  const adaptador = criarAdaptadorDeAvisos();
  let acesso = null;
  let painel = null;

  function encerrarAcesso() {
    acesso = null;
    adaptador.encerrarAcesso();
    painel?.desmontar();
    painel = null;
  }

  async function iniciarAcessoAutorizado(porta) {
    encerrarAcesso();
    if (typeof porta?.listar !== 'function' || typeof porta?.confirmar !== 'function') {
      return 'indisponivel';
    }
    const fluxo = adaptador.abrirAcesso(porta);
    acesso = fluxo;
    const resultado = await fluxo.carregar();
    if (acesso !== fluxo) return 'ignorada';
    if (resultado !== 'carregada' || !fluxo.estado()?.aberto || !fluxo.conteudoAtual()) {
      return resultado;
    }
    painel = montarDialogoDeAvisos(raiz, { prefixo, focoDeRetorno, fluxo });
    painel.renderizar();
    return resultado;
  }

  return Object.freeze({ iniciarAcessoAutorizado, encerrarAcesso });
}
