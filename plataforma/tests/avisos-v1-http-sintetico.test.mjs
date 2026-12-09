import test from 'node:test';
import assert from 'node:assert/strict';
import { criarHttpDeAvisosDeFixture } from '../../avisos-service/http-sintetico.mjs';

const url = 'http://fixture.invalid/avisos';
const pedido = {id:2,versaoDeLeitura:'L',versaoDoConteudo:'C'};
const req = (obj, path=url) => new Request(path,{method:'POST',
  headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)});

test('HTTP: sem acesso não consulta nem grava; URL nunca recebe identidade', async () => {
  const resolver = criarHttpDeAvisosDeFixture(request => {
    assert.equal(new URL(request.url).search,'');
    return null;
  });
  assert.equal((await resolver(new Request(url))).status,401);
  assert.equal((await resolver(req(pedido))).status,401);
  assert.equal((await resolver(req(pedido,url+'?ficha=fixture'))).status,400);
});

test('HTTP: consultar não confirma; envio explícito conserva exatamente o recibo', async () => {
  const enviados = [];
  const recibo = {ok:true,marked:1,...pedido,confirmadoEm:100};
  const resolver = criarHttpDeAvisosDeFixture(() => ({
    listar: () => ({ok:true,avisos:[]}),
    confirmar: p => { enviados.push(p); return recibo; },
  }));
  const lista = await resolver(new Request(url));
  assert.equal(lista.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await lista.json(),{ok:true,avisos:[]});
  assert.equal((await resolver(new Request(url,{method:'POST',body:'{}'}))).status,415);
  assert.equal((await resolver(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{'}))).status,400);
  assert.deepEqual(enviados,[]);
  const resultado = await resolver(req(pedido));
  assert.equal(resultado.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await resultado.json(),recibo);
  assert.deepEqual(enviados,[pedido]);
});
