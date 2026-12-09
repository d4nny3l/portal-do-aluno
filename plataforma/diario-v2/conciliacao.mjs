// D36: prévia pura. Não autoriza acesso, gera IDs, vincula ou grava registros.

const texto = value => typeof value === 'string' && value.trim() !== '';
const limiteColagem = 256 * 1024;
const limiteLinhas = 1000;
const limiteRegistros = 500;
const limiteLinha = 1024;
const limiteNome = 180;
const termoNome = /^(?:\p{L}\p{M}*)+(?:[-'’‐‑](?:\p{L}\p{M}*)+)*\.?$/u;
const nomeValido = value => texto(value) && value.length <= limiteNome &&
  !/[\p{Cc}\p{Cf}]/u.test(value) &&
  value.trim().split(/\p{Zs}+/u).every(termo => termoNome.test(termo));

function palavras(nome) {
  return nome.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

function parcial(a, b) {
  // A lista oficial pode expandir o nome usado no cadastro provisório, não o inverso.
  // Não usar distância de edição, similaridade fonética, número de chamada nem posição.
  if (!a.length || !b.length || a.length > b.length) return false;
  const primeiraCompleta = a[0].length > 1 && a[0] === b[0];
  const primeiraInicial = a[0].length === 1 && b[0].startsWith(a[0]) &&
    a.slice(1).some(palavra => palavra.length > 1 && b.slice(1).includes(palavra));
  if (!primeiraCompleta && !primeiraInicial) return false;
  let cursor = 1;
  for (const palavra of a.slice(1)) {
    const pos = b.findIndex((candidata, index) => index >= cursor &&
      (palavra === candidata || (palavra.length === 1 && candidata.startsWith(palavra))));
    if (pos < 0) return false;
    cursor = pos + 1;
  }
  return true;
}

function motivo(cadastro, oficial, a, b) {
  if (cadastro.normalize('NFC') === oficial.normalize('NFC')) return 'nome-literal';
  if (a.join(' ') === b.join(' ')) return 'nome-normalizado';
  return parcial(a, b) ? 'nome-parcial-ou-abreviado' : null;
}

const sameScope = (row, scope) => row?.instituicaoId === scope.instituicaoId &&
  row?.turmaId === scope.turmaId;
const tituloNome = new Set(['nome', 'nome completo', 'nome do aluno', 'nome da aluna',
  'nome do estudante', 'nome da estudante', 'nome do discente', 'nome da discente',
  'nome completo do discente', 'nome completo da discente', 'aluno', 'aluna', 'estudante', 'discente']);
const tituloMatricula = new Set(['matricula', 'numero de matricula', 'numero da matricula',
  'n de matricula', 'nº de matricula', 'nº da matricula']);
const tituloChamada = new Set(['n', 'no', 'nº', 'numero', 'chamada', 'numero de chamada',
  'numero da chamada', 'n de chamada', 'nº de chamada', 'nº da chamada']);
const chaveRotulo = value => palavras(value).join(' ');

function rotuloEstrutural(value) {
  const chave = chaveRotulo(value);
  return tituloNome.has(chave) || tituloMatricula.has(chave) || tituloChamada.has(chave);
}

const colunasDoCabecalho = linha => linha.split(/[\t;,]/u).map(chaveRotulo);

function eCabecalho(linha) {
  const colunas = colunasDoCabecalho(linha);
  const [a, b, c] = colunas;
  if (colunas.length === 1) return tituloNome.has(a);
  if (colunas.length === 2) return (tituloMatricula.has(a) || tituloChamada.has(a)) && tituloNome.has(b);
  return colunas.length === 3 && tituloChamada.has(a) && tituloMatricula.has(b) && tituloNome.has(c);
}

/**
 * Converte colagem de nomes sem escrever nada. Para matrícula, use duas colunas
 * separadas por tabulação (matrícula, nome). São aceitos ainda: nome simples,
 * prefixo de chamada pontuado, (chamada, nome) com cabeçalho tabulado
 * explícito e três colunas (chamada, matrícula, nome).
 * Formatos não reconhecidos são preservados como inválidos para revisão.
 */
export function lerListaOficial(colagem) {
  if (typeof colagem !== 'string') throw new TypeError('A lista oficial deve ser um texto.');
  if (colagem.length > limiteColagem) throw new RangeError('A colagem excede o limite de tamanho da prévia.');
  const linhas = colagem.replace(/^\uFEFF/u, '').split(/\r\n|[\n\r]/u);
  if (linhas.length > limiteLinhas || linhas.some(raw => raw.length > limiteLinha)) {
    throw new RangeError('A colagem excede o limite de linhas ou tem uma linha longa demais.');
  }
  const significativas = linhas.filter(raw => raw.trim() !== '');
  const primeiraLinha = significativas[0] ?? '';
  const temCabecalho = eCabecalho(primeiraLinha);
  // Rótulos reconhecidos mantêm o significado mesmo quando a origem mistura
  // separadores. Os dados, por sua vez, continuam aceitos apenas com tabulação.
  const rotulos = colunasDoCabecalho(primeiraLinha);
  const chamadaENome = temCabecalho && rotulos.length === 2 &&
    tituloChamada.has(rotulos[0]) && tituloNome.has(rotulos[1]);
  const chamadaMatriculaENome = temCabecalho && rotulos.length === 3 &&
    tituloChamada.has(rotulos[0]) && tituloMatricula.has(rotulos[1]) &&
    tituloNome.has(rotulos[2]);
  if (significativas.length - Number(temCabecalho) > limiteRegistros) {
    throw new RangeError('A colagem excede o limite de 500 registros para a prévia.');
  }
  let primeira = true;
  return linhas.flatMap((raw, index) => {
    if (raw.trim() === '') return [];
    const colunas = raw.split('\t').map(value => value.trim());
    const linha = index + 1;
    const base = { linha, nome: null, matricula: null, chamada: null };
    const cabecalho = eCabecalho(raw);
    const aceitaCabecalho = primeira && cabecalho;
    primeira = false;
    if (aceitaCabecalho) return [{ ...base, cabecalho: true }];
    if (cabecalho) return [{ ...base, erro: 'cabecalho-fora-da-primeira-linha' }];
    if (/[;,]/u.test(raw)) return [{ ...base, erro: 'separador-nao-suportado-use-tabulacao' }];
    // Sem mapa de colunas, um rótulo conhecido em formato inesperado
    // nunca pode ser usado como matrícula ou virar um novo estudante.
    if (colunas.some(rotuloEstrutural)) return [{ ...base, erro: 'rotulo-de-coluna-sem-cabecalho-reconhecido' }];
    // O número de chamada é ordem, nunca identidade. Sob esse cabeçalho
    // explícito, não reinterpretar linhas de outro formato como matrícula.
    if (chamadaENome) {
      return colunas.length === 2 && /^\d+$/u.test(colunas[0]) && nomeValido(colunas[1]) ?
        [{ linha, nome: colunas[1], matricula: null, chamada: colunas[0] }] :
        [{ ...base, erro: 'colunas-invalidas' }];
    }
    // Se a colagem declara três colunas, uma linha que perde a tabulação
    // não pode transformar número de chamada em matrícula.
    if (chamadaMatriculaENome && colunas.length !== 3) return [{ ...base, erro: 'colunas-invalidas' }];
    if (colunas.length === 2 && colunas[0] && nomeValido(colunas[1])) {
      return [{ linha, nome: colunas[1], matricula: colunas[0], chamada: null }];
    }
    if (colunas.length === 3 && /^\d+$/u.test(colunas[0]) && nomeValido(colunas[2])) {
      return [{ linha, nome: colunas[2], matricula: colunas[1] || null, chamada: colunas[0] }];
    }
    if (colunas.length !== 1) return [{ ...base, erro: 'colunas-invalidas' }];
    const simples = /^(\d+)\s*(?:[.)-]|–|—)\s+(.+)$/u.exec(colunas[0]);
    return [{ linha, nome: simples?.[2] ?? colunas[0], matricula: null, chamada: simples?.[1] ?? null }];
  });
}

function indexar(map, key, value) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

/**
 * Recebe apenas registros da instituição/turma já autorizadas pela chamadora;
 * rejeita lote heterogêneo. Retorna uma prévia que exige decisão humana.
 * A matrícula externa serve apenas para sinalizar conflito, nunca para apontar um vínculo.
 */
export function preverConciliacao({ escopo, estudantes, colagem } = {}) {
  if (!texto(escopo?.instituicaoId) || !texto(escopo?.turmaId) || !Array.isArray(estudantes)) {
    throw new TypeError('Informe instituição, turma e estudantes do mesmo escopo.');
  }
  if (estudantes.length > limiteRegistros) {
    throw new RangeError('O cadastro excede o limite de 500 estudantes para a prévia.');
  }
  const oficiais = lerListaOficial(colagem);
  const ids = new Set();
  const matriculasCadastradas = new Map();
  const base = Array.from(estudantes, row => {
    if (!sameScope(row, escopo) || !texto(row.id) || ids.has(row.id) || !nomeValido(row.nome) ||
        (row.matricula != null && !texto(row.matricula))) {
      throw new TypeError('Cadastro inválido, repetido ou fora do escopo informado.');
    }
    ids.add(row.id);
    indexar(matriculasCadastradas, row.matricula?.trim(), row.id);
    return { id: row.id, nome: row.nome.trim(), tokens: palavras(row.nome) };
  });
  const nomes = new Map();
  const matriculas = new Map();
  const candidatosPorId = new Map();
  const linhas = oficiais.map(row => {
    const valido = nomeValido(row.nome) && !/[\p{Cc}\p{Cf}]/u.test(row.matricula ?? '');
    const tokens = valido ? palavras(row.nome) : [];
    const candidatos = valido ? base.flatMap(provisorio => {
      const criterio = motivo(provisorio.nome, row.nome, provisorio.tokens, tokens);
      return criterio ? [{ id: provisorio.id, nome: provisorio.nome, criterio }] : [];
    }) : [];
    if (valido) {
      indexar(nomes, tokens.join(' '), row.linha);
      indexar(matriculas, row.matricula, row.linha);
      for (const candidato of candidatos) indexar(candidatosPorId, candidato.id, row.linha);
    }
    return { ...row, valido, chaveNome: tokens.join(' '), candidatos };
  });
  const previa = linhas.map(({ valido, chaveNome, ...row }) => {
    if (row.cabecalho) return { ...row, estado: 'cabecalho', motivos: ['cabecalho-da-lista'] };
    const motivos = [];
    if (valido) {
      if (nomes.get(chaveNome)?.length > 1) motivos.push('nome-repetido-na-lista');
      if (matriculas.get(row.matricula)?.length > 1) motivos.push('matricula-repetida-na-lista');
      const donos = matriculasCadastradas.get(row.matricula) ?? [];
      if (donos.length > 1 || donos.some(id => !row.candidatos.some(c => c.id === id))) {
        motivos.push('matricula-em-outro-cadastro');
      }
      if (row.candidatos.length > 1) motivos.push('multiplos-candidatos');
      if (row.candidatos.some(c => candidatosPorId.get(c.id).length > 1)) {
        motivos.push('candidato-em-multiplas-linhas');
      }
    }
    if (!valido) motivos.push(row.erro ?? 'nome-ou-matricula-invalidos');
    const estado = !valido ? 'invalido' : motivos.length ? 'revisar' :
      row.candidatos.length === 1 ? 'sugestao' : 'novo-sem-vinculo';
    return { ...row, estado, motivos };
  });
  const pessoas = linhas.filter(row => !row.cabecalho);
  const listaAptaParaAnalisarAusencias = pessoas.length > 0 && pessoas.every(row => row.valido);
  return {
    escopo: { instituicaoId: escopo.instituicaoId, turmaId: escopo.turmaId },
    linhas: previa,
    // Ausência é apenas indício; lista vazia ou com linha inválida não indica ausência.
    // Nunca excluir, transferir ou mudar ordem com base nesta prévia.
    listaAptaParaAnalisarAusencias,
    ausentesDaLista: listaAptaParaAnalisarAusencias ? base.filter(row =>
      !candidatosPorId.has(row.id)).map(({ id, nome }) => ({ id, nome })) : [],
  };
}
