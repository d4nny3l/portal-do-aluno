// Recorte Workerd/D1 isolado: nem esquema nem endpoint para deploy.
const fichaAtiva = "SELECT f.aluno FROM av_concessoes c JOIN av_fichas f ON f.acesso_id=c.acesso_id "
  + "WHERE c.hash=?1 AND c.acesso_id=?2 AND c.escopo='avisos-v1' AND c.vence>?3 AND f.ativo=1 AND f.vence>?3";
const disponiveis = "SELECT d.aluno,a.* FROM av_destinos d JOIN av_avisos a ON a.id=d.aviso_id "
  + "WHERE a.ativo=1 AND a.publicado<=?3 AND (a.vence IS NULL OR a.vence>?3)";
const alvo = "SELECT f.aluno,a.id,a.leitura,a.conteudo FROM ("+fichaAtiva+") f "
  + "JOIN ("+disponiveis+") a ON a.aluno=f.aluno WHERE a.id=?4";

const texto = valor => typeof valor === 'string' && valor.length > 0
  && valor.length <= 120 && valor === valor.trim();
const campos = ['id','versaoDeLeitura','versaoDoConteudo'];
const indisponivel = () => ({ok:false,erro:'indisponivel'});
const desatualizado = () => ({ok:false,erro:'versao-desatualizada'});

const acessoValido = (c,t) => c && texto(c.acessoInterno) && typeof c.hash === 'string'
  && c.hash.length === 64 && /^[a-f0-9]+$/u.test(c.hash) && Number.isSafeInteger(t) && t >= 0;

export async function listarAvisosD1DeLaboratorio(db, concessao, agora) {
  if (!acessoValido(concessao,agora)) return indisponivel();
  // LEFT JOIN distingue a ficha ativa sem avisos da ausência de autorização.
  const consulta = await db.prepare(
    "SELECT a.id,a.leitura,a.conteudo,a.titulo,a.texto,a.prioridade,r.confirmado FROM ("+fichaAtiva+") f "
    + "LEFT JOIN ("+disponiveis+") a ON a.aluno=f.aluno "
    + "LEFT JOIN av_recibos r ON r.aluno=f.aluno AND r.aviso_id=a.id AND r.leitura=a.leitura "
    + "ORDER BY CASE a.prioridade WHEN 'urgente' THEN 0 WHEN 'importante' THEN 1 ELSE 2 END,a.id"
  ).bind(concessao.hash,concessao.acessoInterno,agora).all();
  if (!consulta.success || !consulta.results?.length) return indisponivel();
  return {ok:true,avisos:consulta.results.filter(a=>a.id!==null).map(a=>({
    id:a.id,versaoDeLeitura:a.leitura,versaoDoConteudo:a.conteudo,titulo:a.titulo,texto:a.texto,
    prioridade:a.prioridade,lido:a.confirmado!==null,
  }))};
}

export async function confirmarReciboD1DeLaboratorio(db, concessao, pedido, agora) {
  if (!acessoValido(concessao,agora)
    || !pedido || typeof pedido !== 'object' || Object.keys(pedido).length !== campos.length
    || !campos.every(c=>Object.hasOwn(pedido,c)) || !Number.isSafeInteger(pedido.id) || pedido.id <= 0
    || !texto(pedido.versaoDeLeitura) || !texto(pedido.versaoDoConteudo)) return indisponivel();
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
