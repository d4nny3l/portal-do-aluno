// D36: prévia pura. Não autoriza acesso, gera IDs, vincula ou grava registros.

const texto = value => typeof value === 'string' && value.trim() !== '';
const nomeValido = value => texto(value) && /\p{L}/u.test(value) &&
  !/[\p{Cc}\p{Cf}]/u.test(value);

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

/**
 * Converte colagem de nomes sem escrever nada. Para matrícula, use duas colunas
 * separadas por tabulação (matrícula, nome). São aceitos ainda: nome simples,
 * prefixo de chamada pontuado e três colunas (chamada, matrícula, nome).
 * Formatos não reconhecidos são preservados como inválidos para revisão.
 */
export function lerListaOficial(colagem) {
  if (typeof colagem !== 'string') throw new TypeError('A lista oficial deve ser um texto.');
  return colagem.replace(/^\uFEFF/u, '').split(/\r\n|[\n\r]/u).flatMap((raw, index) => {
    if (raw.trim() === '') return [];
    const colunas = raw.split('\t').map(value => value.trim());
    const linha = index + 1;
    if (colunas.length === 2 && colunas[0] && nomeValido(colunas[1])) {
      return [{ linha, nome: colunas[1], matricula: colunas[0], chamada: null }];
    }
    if (colunas.length === 3 && /^\d+$/u.test(colunas[0]) && nomeValido(colunas[2])) {
      return [{ linha, nome: colunas[2], matricula: colunas[1] || null, chamada: colunas[0] }];
    }
    if (colunas.length !== 1) return [{ linha, nome: null, matricula: null, chamada: null }];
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
  const ids = new Set();
  const matriculasCadastradas = new Map();
  const base = estudantes.map(row => {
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
  const linhas = lerListaOficial(colagem).map(row => {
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
    const estado = !valido ? 'invalido' : motivos.length ? 'revisar' :
      row.candidatos.length === 1 ? 'sugestao' : 'novo-sem-vinculo';
    return { ...row, estado, motivos };
  });
  const listaAptaParaAnalisarAusencias = linhas.length > 0 && linhas.every(row => row.valido);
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
