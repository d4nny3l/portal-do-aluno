// Porta candidata: exige uma credencial opaca emitida para esta consulta pelo
// servidor. Nunca manda código escolar, matrícula, instituição ou aluno.
const tokenValido = valor => typeof valor === 'string' && /^[A-Za-z0-9_-]{43}$/u.test(valor);
const campo = valor => typeof valor === 'string' && valor.length > 0 && valor.length <= 120 && valor.trim() === valor;
const falha = () => ({ok:false,erro:'indisponivel'});

export function criarPortaHttpDeAvisos({url,credencial,origem,fetcher=globalThis.fetch}) {
  const destino = new URL(url, origem);
  // A configuração é do portal, nunca vem da resposta de uma ficha.
  if (destino.origin !== new URL(origem).origin || destino.search || destino.hash
      || destino.username || destino.password || !tokenValido(credencial)) return null;

  async function enviar(method, payload) {
    const headers = {Authorization:'Bearer '+credencial,Accept:'application/json'};
    if (payload) headers['Content-Type'] = 'application/json';
    try {
      const resposta = await fetcher(destino.href,{
        method, headers, body:payload ? JSON.stringify(payload) : undefined,
        cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      });
      if (!resposta.ok) return falha();
      const dados = await resposta.json();
      return dados?.ok === true ? dados : falha();
    } catch {
      return falha();
    }
  }

  return Object.freeze({
    listar: () => enviar('GET'),
    confirmar(pedido) {
      const {id,versaoDeLeitura,versaoDoConteudo} = pedido ?? {};
      if (!Number.isSafeInteger(id) || id <= 0 || !campo(versaoDeLeitura) || !campo(versaoDoConteudo)) return falha();
      return enviar('POST',{id,versaoDeLeitura,versaoDoConteudo});
    },
  });
}
