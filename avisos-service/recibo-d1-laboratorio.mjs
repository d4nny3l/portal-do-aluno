// Recorte Workerd/D1 isolado: nem esquema nem endpoint para deploy.
const alvo = "SELECT f.aluno,a.id,a.leitura,a.conteudo FROM av_concessoes c "
  + "JOIN av_fichas f ON f.acesso_id=c.acesso_id "
  + "JOIN av_destinos d ON d.aluno=f.aluno JOIN av_avisos a ON a.id=d.aviso_id "
  + "WHERE c.hash=?1 AND c.acesso_id=?2 AND c.escopo='avisos-v1' AND c.vence>?3 "
  + "AND f.ativo=1 AND f.vence>?3 AND a.ativo=1 AND a.id=?4";

const texto = valor => typeof valor === 'string' && valor.length > 0
  && valor.length <= 120 && valor === valor.trim();
const campos = ['id','versaoDeLeitura','versaoDoConteudo'];
const indisponivel = () => ({ok:false,erro:'indisponivel'});
const desatualizado = () => ({ok:false,erro:'versao-desatualizada'});

export async function confirmarReciboD1DeLaboratorio(db, concessao, pedido, agora) {
  if (!concessao || !texto(concessao.acessoInterno) || typeof concessao.hash !== 'string'
    || concessao.hash.length !== 64 || !/^[a-f0-9]+$/u.test(concessao.hash)
    || !pedido || typeof pedido !== 'object' || Object.keys(pedido).length !== campos.length
    || !campos.every(c=>Object.hasOwn(pedido,c)) || !Number.isSafeInteger(pedido.id) || pedido.id <= 0
    || !texto(pedido.versaoDeLeitura) || !texto(pedido.versaoDoConteudo)
    || !Number.isSafeInteger(agora) || agora < 0) return indisponivel();
  const {id,versaoDeLeitura,versaoDoConteudo} = pedido;
  const args = [concessao.hash,concessao.acessoInterno,agora,id];
  // D1 batch executa as duas instruções na mesma transação e na ordem enviada.
  const [escrita,consulta] = await db.batch([
    db.prepare("INSERT INTO av_recibos(aluno,aviso_id,leitura,conteudo,confirmado) "
      + "SELECT vis.aluno,vis.id,vis.leitura,vis.conteudo,?3 FROM ("+alvo+") vis "
      + "WHERE vis.leitura=?5 AND vis.conteudo=?6 ON CONFLICT(aluno,aviso_id,leitura) DO NOTHING")
      .bind(...args,versaoDeLeitura,versaoDoConteudo),
    db.prepare("SELECT vis.leitura,vis.conteudo,r.conteudo AS recebido,r.confirmado FROM ("+alvo+") vis "
      + "LEFT JOIN av_recibos r ON r.aluno=vis.aluno AND r.aviso_id=vis.id AND r.leitura=vis.leitura")
      .bind(...args),
  ]);
  if (!escrita?.success || !consulta?.success) return indisponivel();
  const linha = consulta.results?.[0];
  if (!linha) return indisponivel();
  if (linha.leitura !== versaoDeLeitura
    || (linha.conteudo !== versaoDoConteudo && linha.recebido !== versaoDoConteudo)) return desatualizado();
  if (!texto(linha.recebido) || !Number.isSafeInteger(linha.confirmado)) return indisponivel();
  return {ok:true,marked:1,id,versaoDeLeitura,versaoDoConteudo:linha.recebido,confirmadoEm:linha.confirmado};
}
