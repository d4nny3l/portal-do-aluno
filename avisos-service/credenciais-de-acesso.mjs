// Núcleo candidato de Avisos; sem rotas ou armazenamento de produção.
// O chamador interno emite só depois de validar a ficha no servidor.
const token = /^[A-Za-z0-9_-]{43}$/u;
const escopo = 'avisos-v1';
const validadeMaxima = 15 * 60 * 1000;
const idValido = id => typeof id === 'string' && id.length > 0 && id.length <= 120 && id === id.trim();
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');

export function criarCredenciaisDeAcesso({armazenamento, acessoAtivo, agora = Date.now}) {
  const digest = async valor => hex(new Uint8Array(
    await crypto.subtle.digest('SHA-256',new TextEncoder().encode(valor)),
  ));
  const instante = () => {
    const t = agora();
    if (!Number.isSafeInteger(t) || t < 0 || t > Number.MAX_SAFE_INTEGER - validadeMaxima) {
      throw new Error('Relógio inválido');
    }
    return t;
  };
  async function resolverConcessao(authorization) {
    if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return null;
    const segredo = authorization.slice(7);
    if (!token.test(segredo) || segredo.length !== 43) return null;
    const hash = await digest(segredo);
    const registro = await armazenamento.buscar(hash);
    if (registro?.escopo !== escopo || !idValido(registro.acessoInterno)
      || !Number.isSafeInteger(registro.expiraEm) || registro.expiraEm <= instante()
      || await acessoAtivo(registro.acessoInterno, escopo) !== true
      || registro.expiraEm <= instante()) return null;
    return Object.freeze({acessoInterno:registro.acessoInterno,hash});

  }
  return Object.freeze({
    async emitir({acessoInterno, expiraEm} = {}) {
      const t = instante();
      if (!idValido(acessoInterno) || !Number.isSafeInteger(expiraEm) || expiraEm <= t
        || await acessoAtivo(acessoInterno, escopo) !== true) return null;
      const limite = Math.min(expiraEm, t + validadeMaxima);
      const segredo = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
        .replaceAll('+','-').replaceAll('/','_').replace(/=+$/u,'');
      if (instante() >= limite) return null;
      if (await armazenamento.inserir(await digest(segredo),{acessoInterno,escopo,expiraEm:limite}) !== true) return null;
      return Object.freeze({credencial:segredo,expiraEm:limite});
    },
    resolverConcessao,
    async resolver(authorization) {
      return (await resolverConcessao(authorization))?.acessoInterno ?? null;
    },
    async revogarAcesso(acessoInterno) {
      if (!idValido(acessoInterno)) return false;
      return await armazenamento.excluirDoAcesso(acessoInterno, escopo) === true;
    },
  });
}
