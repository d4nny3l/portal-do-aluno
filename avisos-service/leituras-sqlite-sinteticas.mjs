// Laboratório descartável de #165. Usa node:sqlite local, não D1, Worker ou rotas.
// IDs de sessão são fixtures opacas recebidas de uma camada de autenticação simulada.
export const esquemaDeFixture = `
  CREATE TABLE sessao (
    token TEXT PRIMARY KEY, aluno TEXT NOT NULL, expira INTEGER NOT NULL,
    revogada INTEGER NOT NULL CHECK(revogada IN (0,1))
  ) STRICT;
  CREATE TABLE concessao_aviso (
    hash TEXT PRIMARY KEY, token TEXT NOT NULL REFERENCES sessao(token),
    escopo TEXT NOT NULL CHECK(escopo='avisos-v1'), expira INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX concessao_aviso_por_sessao ON concessao_aviso(token,escopo);
  CREATE TABLE escopo (
    token TEXT NOT NULL, instituicao TEXT NOT NULL, professor TEXT NOT NULL,
    PRIMARY KEY(token,instituicao,professor)
  ) STRICT;
  CREATE TABLE aviso (
    id INTEGER PRIMARY KEY, instituicao TEXT NOT NULL, professor TEXT NOT NULL,
    leitura TEXT NOT NULL, conteudo TEXT NOT NULL,
    prioridade TEXT NOT NULL CHECK(prioridade IN ('urgente','importante','normal')),
    estado TEXT NOT NULL, publicado INTEGER NOT NULL, vence INTEGER
  ) STRICT;
  CREATE TABLE texto_aviso (
    id INTEGER NOT NULL, versao TEXT NOT NULL, titulo TEXT NOT NULL,
    texto TEXT NOT NULL, remetente TEXT, PRIMARY KEY(id,versao)
  ) STRICT;
  CREATE TABLE destino (
    id INTEGER NOT NULL, aluno TEXT NOT NULL, PRIMARY KEY(id,aluno)
  ) STRICT;
  CREATE TABLE recibo (
    instituicao TEXT NOT NULL, professor TEXT NOT NULL, aluno TEXT NOT NULL,
    id INTEGER NOT NULL, leitura TEXT NOT NULL, conteudo TEXT NOT NULL,
    confirmado INTEGER NOT NULL, PRIMARY KEY(instituicao,professor,aluno,id,leitura)
  ) STRICT;
`;

const visiveis = `
  SELECT a.*, s.aluno, r.conteudo AS recebido, r.confirmado, v.titulo, v.texto, v.remetente FROM sessao s
  JOIN escopo e ON e.token=s.token
  JOIN aviso a ON a.instituicao=e.instituicao AND a.professor=e.professor
  JOIN destino d ON d.id=a.id AND d.aluno=s.aluno
  LEFT JOIN texto_aviso v ON v.id=a.id AND v.versao=a.conteudo
  LEFT JOIN recibo r ON r.instituicao=a.instituicao AND r.professor=a.professor
    AND r.aluno=s.aluno AND r.id=a.id AND r.leitura=a.leitura
  WHERE s.token=? AND s.revogada=0 AND s.expira>?
    AND a.estado='publicada' AND a.publicado<=? AND (a.vence IS NULL OR a.vence>?)
`;
const sessaoValida = "SELECT 1 FROM sessao WHERE token=? AND revogada=0 AND expira>?";
const indisponivel = () => ({ok:false, erro:'indisponivel'});
const desatualizado = () => ({ok:false, erro:'versao-desatualizada'});
const inteiro = n => Number.isSafeInteger(n) && n >= 0;
const texto = s => typeof s === 'string' && s.length > 0 && s.length <= 120 && s.trim() === s;
const campos = ['id','versaoDeLeitura','versaoDoConteudo'];
const pedidoValido = p => p && typeof p === 'object' && Object.keys(p).length === campos.length
  && campos.every(c => Object.hasOwn(p,c)) && inteiro(p.id) && p.id > 0
  && texto(p.versaoDeLeitura) && texto(p.versaoDoConteudo);

// Compartilhado pelo contrato e navegador, sempre com SQLite descartável.
export function criarArmazenamentoDeConcessoesDeFixture(db) {
  const inserir = db.prepare('INSERT INTO concessao_aviso VALUES (?,?,?,?) ON CONFLICT(hash) DO NOTHING');
  const buscar = db.prepare('SELECT token AS acessoInterno, escopo, expira AS expiraEm FROM concessao_aviso WHERE hash=?');
  const excluir = db.prepare('DELETE FROM concessao_aviso WHERE token=? AND escopo=?');
  const sessao = db.prepare(sessaoValida);
  return Object.freeze({
    inserir:(hash,r)=>inserir.run(hash,r.acessoInterno,r.escopo,r.expiraEm).changes === 1,
    buscar:hash=>buscar.get(hash),
    excluirDoAcesso:(id,escopo)=>excluir.run(id,escopo).changes > 0,
    acessoAtivo:(id,t)=>Boolean(sessao.get(id,t)),
  });
}

export function criarLeiturasSqliteDeFixture({db, agora}) {
  const sessao = db.prepare(sessaoValida);
  const listar = db.prepare(`${visiveis} ORDER BY a.id`);
  const obter = db.prepare(`${visiveis} AND a.id=?`);
  const inserir = db.prepare(`
    INSERT INTO recibo(instituicao,professor,aluno,id,leitura,conteudo,confirmado)
    VALUES(?,?,?,?,?,?,?)
  `);
  const recibo = (a, versaoDoConteudo, confirmadoEm) => ({
    ok:true, marked:1, id:a.id, versaoDeLeitura:a.leitura, versaoDoConteudo, confirmadoEm,
  });
  function transacao(modo, executar) {
    db.exec(modo === 'escrita' ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const resultado = executar();
      db.exec('COMMIT');
      return resultado;
    } catch (erro) {
      db.exec('ROLLBACK');
      throw erro;
    }
  }
  const concessaoAtiva = db.prepare(
    "SELECT 1 FROM concessao_aviso WHERE hash=? AND token=? AND escopo='avisos-v1' AND expira>?",
  );
  function acesso(token, validarConcessao = () => true) {
    function consultar(id) {
      if (!texto(token)) return indisponivel();
      return transacao('leitura', () => {
        const t = agora();
        if (!inteiro(t) || !validarConcessao(t) || !sessao.get(token,t)) return indisponivel();
        const linhas = id === undefined ? listar.all(token,t,t,t) : [obter.get(token,t,t,t,id)];
        if (!linhas.every(Boolean)) return indisponivel();
        const avisos = linhas.map(a => ({
          id:a.id, versaoDeLeitura:a.leitura, versaoDoConteudo:a.conteudo,
          prioridade:a.prioridade, lido:a.confirmado !== null,
          ...(a.titulo === null ? {} : {titulo:a.titulo, texto:a.texto, remetente:a.remetente}),
        }));
        return id === undefined ? {ok:true, avisos} : {ok:true, aviso:avisos[0]};
      });
    }
    return {
      listar: () => consultar(),
      abrir: id => inteiro(id) && id > 0 ? consultar(id) : indisponivel(),
      confirmar(pedido) {
        if (!texto(token) || !pedidoValido(pedido)) return indisponivel();
        return transacao('escrita', () => {
          const t = agora();
          if (!inteiro(t) || !validarConcessao(t)) return indisponivel();
          const a = obter.get(token,t,t,t,pedido.id);
          if (!a) return indisponivel();
          if (a.leitura !== pedido.versaoDeLeitura) return desatualizado();
          // Retry legítimo após edição preserva os bytes do recibo original.
          if (a.recebido === pedido.versaoDoConteudo) return recibo(a,a.recebido,a.confirmado);
          if (a.conteudo !== pedido.versaoDoConteudo) return desatualizado();
          if (a.recebido !== null) return recibo(a,a.recebido,a.confirmado);
          inserir.run(a.instituicao,a.professor,a.aluno,a.id,a.leitura,a.conteudo,t);
          return recibo(a,a.conteudo,t);
        });
      },
    };
  }
  return Object.freeze({
    vincularAcessoDeFixture:token=>acesso(token),
    vincularConcessaoDeFixture({acessoInterno,hash} = {}) {
      return acesso(acessoInterno,t=>typeof hash === 'string'
        && /^[a-f0-9]{64}$/u.test(hash) && Boolean(concessaoAtiva.get(hash,acessoInterno,t)));
    },
  });
}
