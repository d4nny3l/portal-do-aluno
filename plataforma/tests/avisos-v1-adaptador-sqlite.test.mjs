import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { criarAdaptadorDeAvisos } from '../avisos-v1/adaptador-aluno.mjs';
import { criarLeiturasSqliteDeFixture, esquemaDeFixture } from '../../avisos-service/leituras-sqlite-sinteticas.mjs';

const pedido = (id=1, versaoDeLeitura='r1', versaoDoConteudo='c1') => ({id, versaoDeLeitura, versaoDoConteudo});
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(esquemaDeFixture + `
    INSERT INTO sessao VALUES ('a','aluno-a',999,0),('b','aluno-b',999,0),('outro','aluno-a',999,0);
    INSERT INTO escopo VALUES ('a','escola-a','prof-a'),('b','escola-a','prof-a'),('outro','escola-b','prof-a');
    INSERT INTO aviso VALUES (1,'escola-a','prof-a','r1','c1','urgente','publicada',0,NULL),
      (2,'escola-a','prof-a','r1','c1','normal','publicada',0,NULL);
    INSERT INTO destino VALUES (1,'aluno-a'),(1,'aluno-b'),(2,'aluno-a');
  `);
  const servico = criarLeiturasSqliteDeFixture({db, agora: () => 100});
  const vincular = token => servico.vincularAcessoDeFixture(token);
  const historico = () => db.prepare('SELECT * FROM recibo ORDER BY id').all().map(r=>({...r}));
  return {db,vincular,historico};
}

test('adaptador com SQLite: abrir/navegar/fechar não gravam; clique vincula as duas versões uma vez', async t => {
  const {vincular,historico} = fixture(t);
  const porta = vincular('a'), enviados = [];
  const adaptador = criarAdaptadorDeAvisos();
  const acesso = adaptador.abrirAcesso({...porta, confirmar(p) {
    enviados.push(p);
    return porta.confirmar(p);
  }});
  assert.equal(await acesso.carregar(), 'carregada');
  assert.equal(acesso.estado().id, 1);
  assert.equal(acesso.navegar(1), true);
  assert.equal(porta.abrir(2).aviso.lido, false);
  acesso.fechar();
  assert.equal(await acesso.confirmarLeitura(2), 'ignorada');
  assert.deepEqual(historico(), []);
  assert.deepEqual(enviados, []);
  const novo = adaptador.abrirAcesso({...porta, confirmar(p) {
    enviados.push(p);
    return porta.confirmar(p);
  }});
  await novo.carregar();
  const clique = novo.confirmarLeitura(1);
  assert.equal(await novo.confirmarLeitura(1), 'ignorada');
  assert.equal(await clique, 'confirmada');
  assert.deepEqual(enviados, [pedido()]);
  assert.equal(historico().length, 1);
  assert.equal(historico()[0].conteudo,'c1');
  assert.equal(porta.abrir(1).aviso.lido,true);
  assert.equal(porta.abrir(2).aviso.lido,false);
  const reaberto = adaptador.abrirAcesso(porta);
  await reaberto.carregar();
  assert.equal(reaberto.estado().id, 2);
  assert.equal(reaberto.estado().quantidadePendente, 1);
});

test('SQLite recusa versões obsoletas e escopo revogado entre lista e clique sem marcar local', async t => {
  const {db,vincular,historico} = fixture(t);
  const adaptador = criarAdaptadorDeAvisos(), porta = vincular('a');
  const anterior = adaptador.abrirAcesso(porta);
  await anterior.carregar();
  db.exec("UPDATE aviso SET conteudo='c2' WHERE id=1");
  assert.equal(await anterior.confirmarLeitura(1), 'nao-confirmada');
  assert.equal(anterior.estado().id,1);
  assert.equal(anterior.estado().quantidadePendente,2);
  const atual = adaptador.abrirAcesso(porta);
  await atual.carregar();
  db.exec("UPDATE aviso SET leitura='r2' WHERE id=1");
  assert.equal(await atual.confirmarLeitura(1), 'nao-confirmada');
  db.exec("DELETE FROM escopo WHERE token='a'");
  assert.equal(await atual.confirmarLeitura(1), 'nao-confirmada');
  assert.equal(atual.estado().quantidadePendente,2);
  assert.equal(await anterior.confirmarLeitura(1), 'ignorada');
  assert.deepEqual(historico(), []);
  const outro = adaptador.abrirAcesso(vincular('outro'));
  await outro.carregar();
  assert.equal(outro.estado().quantidadePendente,0);
});

for (const reset of [false,true]) {
  test(reset?'recibo histórico não concilia quando leitura corrente mudou':'recibo preservado só concilia por lista pura e conserva versão histórica', async t => {
    const {db,vincular,historico} = fixture(t);
    const porta = vincular('a'), listas = [];
    assert.equal(porta.confirmar(pedido()).versaoDoConteudo,'c1');
    db.exec("UPDATE aviso SET conteudo='c2' WHERE id=1");
    const acesso = criarAdaptadorDeAvisos().abrirAcesso({
      listar() {
        const resultado=porta.listar();
        // Injetar status visual atrasado apenas na carga inicial. Recebimento,
        // confirmação e lista de reconciliação passam pelo SQLite real.
        if(listas.length===0) resultado.avisos[0].lido = false;
        listas.push(resultado);
        return resultado;
      },
      confirmar(p) {
        assert.deepEqual(p,pedido(1,'r1','c2'));
        const original=porta.confirmar(p);
        assert.equal(original.versaoDoConteudo,'c1');
        if(reset) db.exec("UPDATE aviso SET leitura='r2' WHERE id=1");
        return original;
      },
    });
    await acesso.carregar();
    assert.equal(listas[0].avisos[0].lido,false);
    assert.equal(await acesso.confirmarLeitura(1),reset?'nao-confirmada':'reconciliada');
    assert.equal(listas.length,2);
    assert.equal(listas[1].avisos[0].lido,!reset);
    assert.equal(acesso.estado().id,reset?1:2);
    assert.equal(historico().length,1);
    assert.equal(historico()[0].conteudo,'c1');
  });
}

test('recibo em trânsito de um acesso não confirma a mesma ocorrência de outro aluno', async t => {
  const {vincular,historico} = fixture(t);
  const porta = vincular('a');
  const adaptador = criarAdaptadorDeAvisos();
  let liberar;
  const acesso = adaptador.abrirAcesso({...porta, confirmar(p) {
    const salvo = porta.confirmar(p);
    return new Promise(resolve => { liberar=()=>resolve(salvo); });
  }});
  await acesso.carregar();
  const aguardando=acesso.confirmarLeitura(1);
  const segundo=adaptador.abrirAcesso(vincular('b'));
  await segundo.carregar();
  liberar();
  assert.equal(await aguardando,'ignorada');
  assert.equal(segundo.estado().id,1);
  assert.equal(segundo.estado().quantidadePendente,1);
  assert.equal(historico().length,1);
  assert.equal(historico()[0].aluno,'aluno-a');
});

test('SQLite só entrega texto do aviso visível e da versão exata da ocorrência', async t => {
  const {db,vincular,historico} = fixture(t);
  db.exec(`
    INSERT INTO texto_aviso VALUES (1,'c1','Atual','Texto atual',NULL),
      (1,'c0','Antigo','Texto antigo',NULL),(2,'c1','Privado','Texto individual',NULL);
  `);
  const b = criarAdaptadorDeAvisos().abrirAcesso(vincular('b'));
  await b.carregar();
  assert.deepEqual(b.conteudoAtual(), {titulo:'Atual',texto:'Texto atual',prioridade:'urgente',remetente:null});
  assert.equal(b.estado().quantidadePendente,1);
  assert.deepEqual(vincular('b').abrir(2),{ok:false,erro:'indisponivel'});
  db.exec("UPDATE aviso SET conteudo='c2' WHERE id=1");
  const novo = criarAdaptadorDeAvisos().abrirAcesso(vincular('b'));
  await novo.carregar();
  assert.equal(novo.conteudoAtual(),null);
  assert.deepEqual(historico(),[]);
});
