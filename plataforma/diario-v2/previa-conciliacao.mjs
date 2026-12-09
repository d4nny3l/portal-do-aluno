import { preverConciliacao } from './conciliacao.mjs';

const camposEscopo = ['contaId', 'contextoSessao', 'espacoId', 'instituicaoId', 'turmaId', 'componenteId'];
const presente = valor => typeof valor === 'string' && valor.trim() !== '';
const fraseIndisponivel = 'A lista autorizada desta turma está indisponível.';
const status = {
  cabecalho: 'Cabeçalho (não é estudante)', invalido: 'Linha inválida',
  revisar: 'Revisão necessária', sugestao: 'Correspondência sugerida',
  'novo-sem-vinculo': 'Sem correspondência; possível novo estudante',
};
const motivos = {
  'cabecalho-fora-da-primeira-linha': 'O cabeçalho deve vir na primeira linha.',
  'separador-nao-suportado-use-tabulacao': 'Use um nome por linha ou colunas separadas por tabulação.',
  'rotulo-de-coluna-sem-cabecalho-reconhecido': 'A linha contém rótulos de coluna fora de um cabeçalho reconhecido.',
  'colunas-invalidas': 'Confira as colunas da linha.',
  'nome-ou-matricula-invalidos': 'Confira o nome e a matrícula.',
  'nome-repetido-na-lista': 'Nome repetido na lista.',
  'matricula-repetida-na-lista': 'Matrícula repetida na lista.',
  'matricula-em-outro-cadastro': 'Matrícula associada a outro cadastro.',
  'multiplos-candidatos': 'Mais de um cadastro corresponde.',
  'candidato-em-multiplas-linhas': 'O mesmo cadastro aparece em mais de uma linha.',
};
const criterio = {
  'nome-literal': 'nome igual', 'nome-normalizado': 'nome equivalente sem acentos ou pontuação',
  'nome-parcial-ou-abreviado': 'nome parcial ou abreviado',
};

/**
 * Aceita um envelope mínimo entregue por uma futura chamadora autorizada.
 * O contrato de tela exige conta, contexto de sessão (referência não secreta),
 * espaço, instituição, turma, componente, revisão opaca e registros que já pertençam ao escopo.
 * Comparar esses campos não substitui autorização ou isolamento no servidor.
 */
export function receberListaPrevia(escopoAtual, envelope) {
  if (!camposEscopo.every(campo => presente(escopoAtual?.[campo]) &&
      envelope?.escopo?.[campo] === escopoAtual[campo]) ||
      !presente(envelope?.revisao) || !Array.isArray(envelope?.estudantes) ||
      !Object.hasOwn(envelope, 'turmaNome') || !presente(envelope.turmaNome)) {
    throw new TypeError(fraseIndisponivel);
  }
  const escopo = { instituicaoId: escopoAtual.instituicaoId, turmaId: escopoAtual.turmaId };
  if (envelope.estudantes.length > 500) throw new TypeError(fraseIndisponivel);
  const estudantes = Array.from(envelope.estudantes, row => ({
    id: row?.id, nome: row?.nome, matricula: row?.matricula,
    instituicaoId: row?.instituicaoId, turmaId: row?.turmaId,
  }));
  try { preverConciliacao({ escopo, estudantes, colagem: '' }); }
  catch { throw new TypeError(fraseIndisponivel); }
  return { escopo, estudantes, revisao: envelope.revisao, turmaNome: envelope.turmaNome };
}

export function montarPainelPrevia(root, id) {
  if (!/^[a-z][a-z0-9_-]*$/i.test(id)) throw new TypeError('Informe um prefixo único para os rótulos do painel.');
  const doc = root.ownerDocument;
  function elemento(tag, texto) {
    const node = doc.createElement(tag);
    if (texto != null) node.textContent = texto;
    return node;
  }
  const painel = elemento('section');
  painel.className = 'd36-previa';
  const titulo = elemento('h2', 'Prévia de conciliação');
  titulo.id = id + '-titulo';
  painel.setAttribute('aria-labelledby', titulo.id);
  const contexto = elemento('p');
  const form = elemento('form');
  const rotulo = elemento('label', 'Lista oficial');
  const instrucao = elemento('p', 'Cole um nome por linha. Para colar matrícula e nome, separe as colunas por tabulação.');
  instrucao.id = id + '-instrucao';
  const entrada = elemento('textarea');
  entrada.id = id + '-lista';
  entrada.rows = 5;
  entrada.spellcheck = false;
  entrada.setAttribute('autocomplete', 'off');
  entrada.setAttribute('aria-describedby', instrucao.id);
  rotulo.htmlFor = entrada.id;
  const botoes = elemento('div');
  botoes.className = 'd36-previa-acoes';
  const revisar = elemento('button', 'Conferir lista');
  revisar.type = 'submit';
  const limpar = elemento('button', 'Limpar lista');
  limpar.type = 'button';
  botoes.append(revisar, limpar);
  form.append(rotulo, instrucao, entrada, botoes);
  const anuncio = elemento('p');
  anuncio.setAttribute('role', 'status');
  const saida = elemento('div');
  painel.append(titulo, contexto, form, anuncio, saida);
  root.replaceChildren(painel);
  let lista;
  let geracao = 0;

  function ocultar() {
    lista = undefined;
    entrada.value = '';
    form.hidden = true;
    contexto.textContent = '';
    saida.replaceChildren();
    anuncio.textContent = fraseIndisponivel;
  }
  function esquecer() {
    geracao++;
    ocultar();
  }
  function mudarContexto(escopoAtual) {
    esquecer();
    const vez = geracao;
    const esperado = Object.fromEntries(camposEscopo.map(campo => [campo, escopoAtual?.[campo]]));
    // A chamadora cria a entrega quando começa o carregamento, não quando ele termina.
    // A→B→A continua com uma geração nova, mesmo que todos os IDs voltem a coincidir.
    let entregue = false;
    return envelope => {
      if (vez !== geracao || entregue) return false;
      ocultar();
      try { lista = receberListaPrevia(esperado, envelope); }
      catch { return false; }
      entregue = true;
      contexto.textContent = lista.turmaNome + ' · Nenhuma alteração é gravada nesta prévia.';
      form.hidden = false;
      anuncio.textContent = '';
      return true;
    };
  }
  function limparResultado() {
    saida.replaceChildren();
    anuncio.textContent = '';
  }
  entrada.addEventListener('input', limparResultado);
  limpar.addEventListener('click', () => {
    entrada.value = '';
    limparResultado();
    anuncio.textContent = 'Lista e prévia apagadas.';
    entrada.focus();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    limparResultado();
    if (!lista) return;
    try {
      if (!entrada.value.trim()) {
        anuncio.textContent = 'Cole a lista oficial para conferir.';
        return;
      }
      const previa = preverConciliacao({ colagem: entrada.value, escopo: lista.escopo, estudantes: lista.estudantes });
      const linhas = elemento('ol');
      for (const row of previa.linhas) {
        const li = elemento('li');
        li.append(elemento('strong', 'Linha ' + row.linha + ': ' + status[row.estado]));
        if (row.nome && row.estado !== 'invalido') li.append(elemento('p', row.nome));
        if (row.motivos.length && row.estado !== 'cabecalho') {
          li.append(elemento('p', row.motivos.map(code => motivos[code] ?? 'Confira a linha.').join(' ')));
        }
        if (row.candidatos.length) {
          const candidatos = elemento('ul');
          for (const c of row.candidatos) candidatos.append(elemento('li', c.nome + ' (' + criterio[c.criterio] + ')'));
          li.append(candidatos);
        }
        linhas.append(li);
      }
      saida.append(elemento('h3', 'Resultado da conferência'), linhas);
      if (previa.listaAptaParaAnalisarAusencias && previa.ausentesDaLista.length) {
        const ausentes = elemento('ul');
        for (const row of previa.ausentesDaLista) ausentes.append(elemento('li', row.nome));
        saida.append(elemento('h3', 'Cadastros sem correspondência nesta lista'), ausentes);
      }
      if (!previa.listaAptaParaAnalisarAusencias) saida.append(elemento('p', 'Não foi possível avaliar os cadastros sem correspondência. Confira a lista.'));
      anuncio.textContent = 'Conferência concluída. Nenhum vínculo foi criado.';
    } catch (error) {
      anuncio.textContent = error instanceof RangeError ? error.message : 'Não foi possível conferir a lista.';
    }
  });
  esquecer();
  return { mudarContexto, esquecer };
}
