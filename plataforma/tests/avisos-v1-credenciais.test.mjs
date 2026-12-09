import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarCredenciaisDeAcesso} from '../../avisos-service/credenciais-de-acesso.mjs';
import {criarHttpDeAvisosDeFixture} from '../../avisos-service/http-sintetico.mjs';

const bearer = x => 'Bearer '+x.credencial;
function montar() {
  const registros = new Map();
  const ativos = new Set(['sessao-A','sessao-B']);
  let t = 100;
  const credenciais = criarCredenciaisDeAcesso({
    agora:()=>t,
    acessoAtivo:(id,escopo)=>escopo === 'avisos-v1' && ativos.has(id),
    armazenamento:{
      inserir(hash,registro) {
        if (registros.has(hash)) return false;
        registros.set(hash,registro);
        return true;
      },
      buscar:hash=>registros.get(hash),
      excluirDoAcesso(id,escopo) {
        for (const [hash,r] of registros) if (r.acessoInterno === id && r.escopo === escopo) registros.delete(hash);
        return true;
      },
    },
  });
  return {credenciais,registros,ativos,mover:valor=>{t=valor;}};
}
test('emite valores aleatórios independentes e guarda só a impressão criptográfica',async()=>{
  const {credenciais:c,registros}=montar();
  const a=await c.emitir({acessoInterno:'sessao-A',expiraEm:200});
  const b=await c.emitir({acessoInterno:'sessao-A',expiraEm:200});
  assert.match(a.credencial,/^[A-Za-z0-9_-]{43}$/u);
  assert.notEqual(a.credencial,b.credencial);
  assert.equal(registros.size,2);
  for(const [hash,registro] of registros){
    assert.match(hash,/^[a-f0-9]{64}$/u);
    assert.deepEqual(registro,{acessoInterno:'sessao-A',escopo:'avisos-v1',expiraEm:200});
  }
  assert.equal(await c.resolver(bearer(a)),'sessao-A');
  assert.equal(await c.resolver('Bearer sessao-A'),null);
  assert.equal(await c.emitir({acessoInterno:'desconhecida',expiraEm:200}),null);
});
test('limita a concessão à menor validade e não aceita no instante de expiração',async()=>{
  const {credenciais:c,mover}=montar();
  const a=await c.emitir({acessoInterno:'sessao-A',expiraEm:200});
  const b=await c.emitir({acessoInterno:'sessao-B',expiraEm:9_000_000});
  assert.equal(b.expiraEm,900_100);
  mover(199);
  assert.equal(await c.resolver(bearer(a)),'sessao-A');
  mover(200);
  assert.equal(await c.resolver(bearer(a)),null);
  assert.equal(await c.emitir({acessoInterno:'sessao-A',expiraEm:200}),null);
});
test('revogação da concessão e encerramento da ficha são independentes',async()=>{
  const {credenciais:c,ativos}=montar();
  const a=await c.emitir({acessoInterno:'sessao-A',expiraEm:200});
  const a2=await c.emitir({acessoInterno:'sessao-A',expiraEm:200});
  const b=await c.emitir({acessoInterno:'sessao-B',expiraEm:200});
  await c.revogarAcesso('sessao-A');
  for (const x of [a,a2]) assert.equal(await c.resolver(bearer(x)),null);
  assert.equal(await c.resolver(bearer(b)),'sessao-B');
  ativos.delete('sessao-B');
  assert.equal(await c.resolver(bearer(b)),null);
});
test('limite HTTP resolve só a credencial e não chama leituras sem acesso ativo',async()=>{
  const {credenciais:c,ativos}=montar();
  const a=await c.emitir({acessoInterno:'sessao-A',expiraEm:200});
  const consultas=[];
  const servir=criarHttpDeAvisosDeFixture(async req=>{
    const id=await c.resolver(req.headers.get('Authorization'));
    return id ? {listar:()=>{consultas.push(id); return {ok:true,avisos:[]};}} : null;
  });
  const req=()=>new Request('https://fixture.invalid/avisos',{headers:{Authorization:bearer(a)}});
  assert.equal((await servir(req())).status,200);
  ativos.delete('sessao-A');
  assert.equal((await servir(req())).status,401);
  assert.deepEqual(consultas,['sessao-A']);
});
