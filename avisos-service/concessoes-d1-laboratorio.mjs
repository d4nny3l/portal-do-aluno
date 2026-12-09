// Adaptador do D1 local, sem migração remota. Requer uma referência interna
// autorizada e versionada, distinta de qualquer código que o aluno digita.
export function criarConcessoesD1DeLaboratorio(db, agora) {
  const escopo = 'avisos-v1';
  const acesso = db.prepare('SELECT 1 AS ativo FROM av_fichas WHERE acesso_id=? AND ativo=1 AND vence>?');
  return Object.freeze({
    async acessoAtivo(id) {
      return Boolean(await acesso.bind(id,agora()).first());
    },
    async inserir(hash,r) {
      if (r.escopo !== escopo) return false;
      const {meta} = await db.prepare(
        "INSERT INTO av_concessoes(hash,acesso_id,escopo,vence) "
        + "SELECT ?,acesso_id,?,? FROM av_fichas WHERE acesso_id=? AND ativo=1 AND vence>=? AND ?>? "
        + "ON CONFLICT(hash) DO NOTHING"
      ).bind(hash,escopo,r.expiraEm,r.acessoInterno,r.expiraEm,r.expiraEm,agora()).run();
      return meta.changes === 1;
    },
    buscar:hash=>db.prepare('SELECT acesso_id AS acessoInterno, escopo, vence AS expiraEm FROM av_concessoes WHERE hash=?')
      .bind(hash).first(),
    async excluirDoAcesso(id,esp) {
      if (esp !== escopo) return false;
      const {meta} = await db.prepare('DELETE FROM av_concessoes WHERE acesso_id=? AND escopo=?').bind(id,esp).run();
      return meta.changes > 0;
    },
  });
}
