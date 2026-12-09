import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {Worker} from 'node:worker_threads';
import {criarLeiturasSqliteDeFixture, esquemaDeFixture} from '../../avisos-service/leituras-sqlite-sinteticas.mjs';

const pedido = (id=1, versaoDeLeitura='r1', versaoDoConteudo='c1') => ({id,versaoDeLeitura,versaoDoConteudo});
const entre = (db, token='token-a', agora=() => 100) => criarLeiturasSqliteDeFixture({db,agora}).vincularAcessoDeFixture(token);
const contar = db => db.prepare('SELECT count(*) n FROM recibo').get().n;
const indisponivel = {ok:false,erro:'indisponivel'};
const stale = {ok:false,erro:'versao-desatualizada'};

function montar(t) {
  const dir=mkdtempSync(join(tmpdir(),'avisos-v1-sinteticos-')), arquivo=join(dir,'sintetico.sqlite');
  const conexoes=new Set();
  function abrir(options = {}) {
    const db=new DatabaseSync(arquivo,options);
    db.exec('PRAGMA busy_timeout=4000');
    conexoes.add(db);
    return db;
  }
  function fechar(db) {db.close();conexoes.delete(db);}
  t.after(() => {
    for(const conexao of conexoes) conexao.close();
    rmSync(dir,{recursive:true,force:true});
  });
  const db=abrir();
  db.exec(esquemaDeFixture+`
    INSERT INTO sessao VALUES('token-a','ficticio-a',900,0),('token-b','ficticio-b',900,0),
      ('token-outro','ficticio-a',900,0),('token-prof','ficticio-a',900,0),
      ('token-sem-destino','ficticio-c',900,0),('revogada','ficticio-a',900,1),('expirada','ficticio-a',100,0);
    INSERT INTO escopo VALUES('token-a','inst-a','prof-a'),('token-b','inst-a','prof-a'),
      ('token-outro','inst-b','prof-a'),('token-prof','inst-a','prof-b'),('token-sem-destino','inst-a','prof-a'),
      ('revogada','inst-a','prof-a'),('expirada','inst-a','prof-a');
    INSERT INTO aviso VALUES
      (1,'inst-a','prof-a','r1','c1','urgente','publicada',10,180),
      (2,'inst-a','prof-a','r1','c1','normal','publicada',10,NULL),
      (3,'inst-a','prof-a','r1','c1','normal','publicada',101,NULL),
      (4,'inst-a','prof-a','r1','c1','normal','publicada',10,100),
      (5,'inst-a','prof-a','r1','c1','normal','rascunho',10,NULL);
    INSERT INTO destino VALUES (1,'ficticio-a'), (1,'ficticio-b'), (2,'ficticio-a'),
      (3,'ficticio-a'),(4,'ficticio-a'),(5,'ficticio-a');
  `);
  return {db,arquivo,abrir,fechar};
}

test('listar e abrir funcionam em banco somente leitura; sem criar recibos', t => {
  const {db,abrir} = montar(t);
  const acesso=entre(abrir({readOnly:true}));
  assert.deepEqual(acesso.listar(),{ok:true,avisos:[
    {id:1,versaoDeLeitura:'r1',versaoDoConteudo:'c1',prioridade:'urgente',lido:false},
    {id:2,versaoDeLeitura:'r1',versaoDoConteudo:'c1',prioridade:'normal',lido:false},
  ]});
  for (let i=0;i<3;i++) assert.equal(acesso.abrir(1).aviso.lido,false);
  for (const id of [3,4,5,999]) assert.deepEqual(acesso.abrir(id),indisponivel);
  assert.equal(contar(db),0);
});

test('recibo idempotente entre conexões e depois de fechar/reabrir SQLite',t => {
  const {db,abrir,fechar}=montar(t);
  const duplicata=abrir(), a=entre(db);
  const original=a.confirmar(pedido());
  assert.deepEqual(original,{ok:true,marked:1,...pedido(),confirmadoEm:100});
  assert.deepEqual(entre(duplicata,'token-a',()=>101).confirmar(pedido()),original);
  fechar(db);fechar(duplicata);
  const reaberta=abrir();
  assert.deepEqual(entre(reaberta,'token-a',()=>102).confirmar(pedido()),original);
  assert.equal(entre(reaberta).abrir(1).aviso.lido,true);
  assert.equal(entre(reaberta).abrir(2).aviso.lido,false);
  assert.equal(entre(reaberta,'token-b').abrir(1).aviso.lido,false);
  assert.equal(contar(reaberta),1);
});

test('escopo, destinatário, sessão, ciclo e versão atuais são exigidos sem criar recibo',t => {
  const {db}=montar(t), a=entre(db);
  for(const token of ['token-outro','token-prof','token-sem-destino','revogada','expirada','inventado']) {
    const acesso=entre(db,token);
    assert.deepEqual(acesso.abrir(1),indisponivel);
    assert.deepEqual(acesso.confirmar(pedido()),indisponivel);
  }
  for(const id of [3,4,5,999]) assert.deepEqual(a.confirmar(pedido(id)),indisponivel);
  assert.deepEqual(a.confirmar({...pedido(),aluno:'ficticio-b'}),indisponivel);
  assert.deepEqual(a.confirmar(pedido(1,'r2')),stale);
  assert.deepEqual(a.confirmar(pedido(1,'r1','c2')),stale);
  assert.equal(contar(db),0);
});

test('edição preserva recibo original; nova época não o reutiliza; revogação bloqueia retry',t => {
  const {db,abrir}=montar(t);
  const a=entre(db), gravadora=abrir();
  const original=a.confirmar(pedido());
  gravadora.exec("UPDATE aviso SET conteudo='c2' WHERE id=1");
  assert.deepEqual(a.confirmar(pedido()),original);
  assert.deepEqual(a.confirmar(pedido(1,'r1','c2')),original);
  assert.equal(a.abrir(1).aviso.lido,true);
  assert.deepEqual(entre(db,'token-b').confirmar(pedido()),stale);
  gravadora.exec("UPDATE aviso SET leitura='r2',conteudo='c3' WHERE id=1");
  assert.equal(a.abrir(1).aviso.lido,false);
  assert.deepEqual(a.confirmar(pedido()),stale);
  assert.deepEqual(a.confirmar(pedido(1,'r2','c3')),{ok:true,marked:1,...pedido(1,'r2','c3'),confirmadoEm:100});
  assert.equal(contar(db),2);
  assert.equal(db.prepare("SELECT conteudo FROM recibo WHERE leitura='r1'").get().conteudo,'c1');
  gravadora.exec("UPDATE sessao SET revogada=1 WHERE token='token-a'");
  assert.deepEqual(a.confirmar(pedido(1,'r2','c3')),indisponivel);
  assert.equal(contar(db),2);
});

test('erro após INSERT reverte o recibo e libera a conexão para retry',t => {
  const {db}=montar(t), a=entre(db);
  db.exec("CREATE TRIGGER falha_sintetica AFTER INSERT ON recibo BEGIN SELECT RAISE(FAIL,'fixture-fail'); END");
  assert.throws(() => a.confirmar(pedido()),/fixture-fail/);
  assert.equal(contar(db),0);
  assert.equal(a.abrir(1).aviso.lido,false);
  db.exec('DROP TRIGGER falha_sintetica');
  assert.equal(a.confirmar(pedido()).marked,1);
});

test('dois workers em conexões diferentes disputam confirmação e retornam o mesmo recibo', async t => {
  const {db,arquivo}=montar(t);
  const barreira=new SharedArrayBuffer(4);
  const memoria=new Int32Array(barreira);
  const modulo=new URL('../../avisos-service/leituras-sqlite-sinteticas.mjs',import.meta.url).href;
  const fonte=`
    import {workerData,parentPort} from 'node:worker_threads';
    import {DatabaseSync} from 'node:sqlite';
    import {criarLeiturasSqliteDeFixture} from ${JSON.stringify(modulo)};
    const db=new DatabaseSync(workerData.arquivo);
    db.exec('PRAGMA busy_timeout=4000');
    const a=criarLeiturasSqliteDeFixture({db,agora:()=>workerData.tempo}).vincularAcessoDeFixture('token-a');
    const estado=new Int32Array(workerData.barreira);
    parentPort.postMessage('pronto');
    Atomics.wait(estado,0,0,6000);
    parentPort.postMessage(a.confirmar(workerData.pedido));
    db.close();
  `;
  let prontos=0;
  const executar=tempo=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL('data:text/javascript,'+encodeURIComponent(fonte)),{workerData:{arquivo,barreira,tempo,pedido:pedido()}});
    w.on('error',reject);
    w.on('exit',code=>{if(code)reject(new Error('Worker terminou: '+code));});
    w.on('message',msg=>{
      if(msg==='pronto'){
        if(++prontos===2){Atomics.store(memoria,0,1);Atomics.notify(memoria,0);}
      }else resolve(msg);
    });
  });
  const [a,b]=await Promise.all([executar(100),executar(101)]);
  assert.deepEqual(a,b);
  assert.equal(a.marked,1);
  assert.equal(contar(db),1);
});
