// Limite HTTP de laboratório. A resolução de acesso é injetada pelo ambiente de
// teste, não autentica produção e não aceita identificadores no URL ou no JSON.
export function criarHttpDeAvisosDeFixture(resolverAcesso) {
  function responder(dados, status = 200) {
    return Response.json(dados,{status,headers:{'Cache-Control':'private, no-store'}});
  }
  const indisponivel = status => responder({ok:false,erro:'indisponivel'},status);

  return async function responderAvisos(request) {
    if (new URL(request.url).search) return indisponivel(400);
    if (!['GET','POST'].includes(request.method)) return indisponivel(405);
    try {
      const acesso = await resolverAcesso(request);
      if (!acesso) return indisponivel(401);
      if (request.method === 'GET') {
        const lista = await acesso.listar();
        return lista?.ok === true ? responder(lista) : indisponivel(403);
      }
      if ((request.headers.get('Content-Type') || '').split(';')[0].trim() !== 'application/json') {
        return indisponivel(415);
      }
      let pedido;
      try { pedido = await request.json(); }
      catch { return indisponivel(400); }
      const recibo = await acesso.confirmar(pedido);
      if (recibo?.ok === true) return responder(recibo);
      if (recibo?.erro === 'versao-desatualizada') return responder(recibo,409);
      return indisponivel(403);
    } catch {
      return indisponivel(503);
    }
  };
}
