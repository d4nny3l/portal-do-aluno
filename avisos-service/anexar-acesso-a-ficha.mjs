// Candidato: chamar somente no caminho interno que já validou e carregou a ficha.
// A sessão de Avisos é opcional; indisponibilidade não deve esconder as notas.
export async function anexarAcessoDeAvisos(fichaConfirmada, emitirParaFicha) {
  if (!fichaConfirmada || typeof fichaConfirmada !== 'object' || typeof emitirParaFicha !== 'function') {
    return fichaConfirmada;
  }
  try {
    const dados = await emitirParaFicha();
    if (typeof dados?.credencial !== 'string' || dados.credencial.length !== 43
      || !/^[A-Za-z0-9_-]+$/u.test(dados.credencial)
      || !Number.isSafeInteger(dados.expiraEm) || dados.expiraEm <= 0) return fichaConfirmada;
    return {...fichaConfirmada,avisosAcesso:{credencial:dados.credencial,expiraEm:dados.expiraEm}};
  } catch {
    return fichaConfirmada;
  }
}
