import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {criarCredenciaisDeAcesso} from '../../avisos-service/credenciais-de-acesso.mjs';
import {criarLeiturasSqliteDeFixture,esquemaDeFixture} from '../../avisos-service/leituras-sqlite-sinteticas.mjs';
import {criarHttpDeAvisosDeFixture} from '../../avisos-service/http-sintetico.mjs';

async function montar(t) {
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(esquemaDeFixture + "INSERT INTO sessao VALUES ('A','a',300,0),('B','b',300,0);"
    + "INSERT INTO escopo VALUES ('A','inst','prof'),('B','inst','prof');"
    + "INSERT INTO aviso VALUES (1,'inst','prof','L','C','urgente','publicada',0,NULL);"
    + "INSERT INTO destino VALUES (1,'a'),(1,'b');");
  let instante = 100;
  const agora = ()=>instante;
  const c = criarCredenciaisDeAcesso({agora,
    acessoAtivo:id=>Boolean(db.prepare('SELECT 1 FROM sessao WHERE token=? AND revogada=0 AND expira>?').get(id,agora())),
    armazenamento:{
      inserir:(hash,r)=>db.prepare('INSERT INTO concessao_aviso VALUES (?,?,?,?)')
        .run(hash,r.acessoInterno,r.escopo,r.expiraEm).changes === 1,
      buscar:hash=>db.prepare('SELECT token AS acessoInterno, escopo, expira AS expiraEm FROM concessao_aviso WHERE hash=?').get(hash),
      excluirDoAcesso:(id,escopo)=>db.prepare('DELETE FROM concessao_aviso WHERE token=? AND escopo=?').run(id,escopo).changes > 0,
    },
  });
  const leituras = criarLeiturasSqliteDeFixture({db,agora});
  const a = await c.emitir({acessoInterno:'A',expiraEm:200});
  const b = await c.emitir({acessoInterno:'B',expiraEm:200});
  const recibos = ()=>db.prepare('SELECT aluno FROM recibo ORDER BY aluno').all().map(r=>r.aluno);
  const pedido = {id:1,versaoDeLeitura:'L',versaoDoConteudo:'C'};
  const requisicao = (chave=a,method='POST')=>new Request('https://fixture.invalid/avisos',{method,
    headers:{Authorization:'Bearer '+chave.credencial,'Content-Type':'application/json'},
    ...(method==='POST'?{body:JSON.stringify(pedido)}:{}),
  });
  const servir = entreValidacaoETransacao=>criarHttpDeAvisosDeFixture(async req=>{
    const concessao = await c.resolverConcessao(req.headers.get('Authorization'));
    if (!concessao) return null;
    await entreValidacaoETransacao?.(concessao);
    return leituras.vincularConcessaoDeFixture(concessao);
  });
  return {c,a,b,leituras,pedido,recibos,requisicao,servir,mover:t=>{instante=t;}};
}
test('consulta com concessão não grava; clique e retry legítimos mantêm um recibo só',async t=>{
  const f=await montar(t), servir=f.servir();
  assert.equal((await servir(f.requisicao(f.a,'GET'))).status,200);
  assert.deepEqual(f.recibos(),[]);
  const primeiro=await (await servir(f.requisicao())).json();
  const repetido=await (await servir(f.requisicao())).json();
  assert.equal(primeiro.marked,1);
  assert.deepEqual(primeiro,repetido);
  assert.deepEqual(f.recibos(),['a']);
});
test('revogação após resolver o cabeçalho ainda bloqueia dentro da gravação',async t=>{
  const f=await montar(t);
  const resposta=await f.servir(()=>f.c.revogarAcesso('A'))(f.requisicao());
  assert.equal(resposta.status,403);
  assert.deepEqual(f.recibos(),[]);
  assert.equal((await f.servir()(f.requisicao(f.b))).status,200);
  assert.deepEqual(f.recibos(),['b']);
});
test('concessão no limite de expiração não autoriza consulta nem gravação',async t=>{
  const f=await montar(t);
  for (const metodo of ['GET','POST']) {
    f.mover(199);
    const resposta=await f.servir(()=>f.mover(200))(f.requisicao(f.a,metodo));
    assert.equal(resposta.status,403);
  }
  assert.deepEqual(f.recibos(),[]);
});
test('impressão de outra sessão não pode autorizar a sessão local',async t=>{
  const f=await montar(t), a=await f.c.resolverConcessao('Bearer '+f.a.credencial);
  const incorreto=f.leituras.vincularConcessaoDeFixture({...a,acessoInterno:'B'});
  assert.equal(incorreto.confirmar(f.pedido).ok,false);
  assert.deepEqual(f.recibos(),[]);
});
