import test from 'node:test';
import assert from 'node:assert/strict';
import { criarPortaHttpDeAvisos } from '../avisos-v1/porta-http-aluno.mjs';

const origem = 'https://avisos.fixture';
const credencial = 'A'.repeat(43);
const pedido = {id:1,versaoDeLeitura:'L',versaoDoConteudo:'C'};

test('porta de Avisos: destino configurado, credencial opaca e JSON estrito', async () => {
  const chamadas = [];
  const porta = criarPortaHttpDeAvisos({origem,url:'/avisos',credencial,fetcher:(url,opts) => {
    chamadas.push({url,...opts});
    return Response.json({ok:true});
  }});
  await porta.listar();
  await porta.confirmar({...pedido,aluno:'não transmitir'});
  const [lista,confirmacao] = chamadas;
  assert.equal(lista.url,origem+'/avisos');
  assert.equal(lista.headers.Authorization,'Bearer '+credencial);
  assert.equal(lista.body,undefined);
  assert.equal(lista.cache,'no-store');
  assert.equal(lista.credentials,'omit');
  assert.equal(lista.redirect,'error');
  assert.equal(lista.referrerPolicy,'no-referrer');
  assert.deepEqual(JSON.parse(confirmacao.body),pedido);
});

test('porta não chama rede sem credencial válida ou para destino não configurado', async () => {
  const fetcher = () => assert.fail('rede não esperada');
  for (const url of ['https://outro.fixture/avisos','/avisos?ficha=A','/avisos#A']) {
    assert.equal(criarPortaHttpDeAvisos({origem,url,credencial,fetcher}),null);
  }
  assert.equal(criarPortaHttpDeAvisos({origem,url:'/avisos',credencial:'código-escolar',fetcher}),null);
  const porta = criarPortaHttpDeAvisos({origem,url:'/avisos',credencial,fetcher});
  assert.equal((await porta.confirmar({...pedido,id:0})).ok,false);
});

test('porta não usa recibo de resposta mal sucedida', async () => {
  const porta = criarPortaHttpDeAvisos({origem,url:'/avisos',credencial,
    fetcher:() => Response.json({ok:true,marked:1,...pedido},{status:403})});
  assert.equal((await porta.confirmar(pedido)).ok,false);
});
