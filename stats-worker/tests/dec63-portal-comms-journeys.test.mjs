import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {MemoryD1} from './support/local-d1.mjs';

function setup(t){
  const db=new MemoryD1();t.after(()=>db.sqlite.close());
  db.sqlite.exec("CREATE TABLE alunos(codigo TEXT PRIMARY KEY,nome TEXT,turma TEXT,bimestre1_avaliacoes TEXT,bimestre2_avaliacoes TEXT,bimestre3_avaliacoes TEXT,bimestre4_avaliacoes TEXT)");
  const insert=db.sqlite.prepare("INSERT INTO alunos VALUES(?,?,?,?,?,?,?)");
  insert.run('2026SYN','Pessoa Sintética Um','Turma sintética A','[]','[]','[]','[]');
  insert.run('2026SYNT','Pessoa Sintética Dois','Turma sintética A','[]','[]','[]','[]');
  insert.run('2026EJA','Pessoa Sintética Três','EJA sintética','[]','[]','[]','[]');
  // D1 real devolve promises. O adaptador SQLite compartilhado é síncrono;
  // preservar o contrato assíncrono inclusive nas migrações que usam .catch().
  const wrap=statement=>({
    statement,bind:(...args)=>wrap(statement.bind(...args)),
    async run(){return statement.run();},
    async first(){return statement.first();},
    async all(){return statement.all();}
  });
  const asyncD1={prepare:sql=>wrap(db.prepare(sql)),batch:statements=>db.batch(statements.map(s=>s.statement))};
  const env={DB:asyncD1,AUTH:{fetch:async()=>Response.json({authenticated:true})},PROFESSOR_DISPLAY_NAME:'Professor Sintético'};
  const call=async(route,{method='GET',body}={})=>{
    const r=await worker.fetch(new Request('https://salta-journey.test'+route,{method,headers:{Origin:'https://d4nny3l.github.io','Content-Type':'application/json',Cookie:'synthetic=valid'},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
    return {status:r.status,body:await r.json()};
  };
  const ok=async(route,opts,status=200)=>{const r=await call(route,opts);assert.equal(r.status,status,JSON.stringify(r.body));return r.body;};
  return {db,ok,call};
}
test('DEC63 professor publica aviso de turma → aluno lê → relatório de leitores → retirada e restauração',async t=>{
  const {ok}=setup(t);
  const publish=(title,scope,extra={})=>ok('/comms/teacher/announcement',{method:'POST',body:{title,body:'Mensagem sintética',scope,...extra}},201);
  const global=await publish('Geral','global');
  const turma=await publish('Turma A','class',{turma:'Turma sintética A'});
  const student=async codigo=>(await ok('/comms/student?codigo='+codigo)).announcements;
  const ids=a=>a.map(x=>x.id).sort((a,b)=>a-b);
  assert.deepEqual(ids(await student('2026SYN')),[global.id,turma.id]);
  assert.deepEqual(ids(await student('2026SYNT')),[global.id,turma.id]);
  assert.deepEqual(ids(await student('2026EJA')),[global.id]);
  await ok('/comms/student/read',{method:'POST',body:{codigo:'2026SYN',announcement_ids:[turma.id]}});
  assert.equal((await student('2026SYN')).find(x=>x.id===turma.id).is_read,1);
  assert.equal((await student('2026SYNT')).find(x=>x.id===turma.id).is_read,0);
  const report=(await ok('/comms/teacher/announcements')).announcements.find(x=>x.id===turma.id);
  assert.equal(report.recipient_count,2);assert.equal(report.read_count,1);
  const readers=(await ok('/comms/teacher/announcement-readers?id='+turma.id)).readers;
  assert.deepEqual(readers.map(x=>x.nome),['Pessoa Sintética Um']);
  const status=active=>ok('/comms/teacher/announcement-status',{method:'POST',body:{id:turma.id,active}});
  await status(false);assert.deepEqual(ids(await student('2026SYN')),[global.id]);
  await status(true);assert.equal((await student('2026SYN')).find(x=>x.id===turma.id).is_read,1);
});
test('DEC63 critérios públicos do aluno usam rede, segmento e soma acadêmica esperada',async t=>{
  const {ok,db}=setup(t);
  const df=await ok('/public/grade-rule?codigo=2026SYN');
  assert.deepEqual([df.rede,df.quantidadeBimestres,df.somaMinimaFinal],['DF',4,20]);
  const eja=await ok('/public/grade-rule?codigo=2026EJA');
  assert.deepEqual([eja.rede,eja.quantidadeBimestres,eja.somaMinimaFinal],['EJA',2,12]);
  db.sqlite.prepare('UPDATE alunos SET bimestre1_avaliacoes=? WHERE codigo=?').run(JSON.stringify([{nome:'Prova de bloco'}]),'2026SYNT');
  // New synthetic class so no previously persisted configuration is reinterpreted.
  db.sqlite.prepare('UPDATE alunos SET turma=? WHERE codigo=?').run('GO sintética','2026SYNT');
  const go=await ok('/public/grade-rule?codigo=2026SYNT');
  assert.deepEqual([go.rede,go.quantidadeBimestres,go.somaMinimaFinal],['GO',4,24]);
});
test('DEC63 configuração de Festival e Mostra permanece independente e inativa, em banco sintético',async t=>{
  const {ok}=setup(t);
  assert.equal((await ok('/festival/public/config')).configured,false);
  assert.equal((await ok('/mostra-cultural/public/config')).active,false);
  await ok('/festival/admin/config',{method:'POST',body:{title:'Festival sintético',description:'Fixture local',entries:['Trabalho sintético'],criteria:[{id:'c1',name:'Critério sintético',levels:[{label:'Completo',value:2}]}],active:false}});
  await ok('/mostra-cultural/admin/config',{method:'POST',body:{title:'Mostra sintética',description:'Fixture local',active:false}});
  const festival=(await ok('/festival/public/config')).config;
  const mostra=await ok('/mostra-cultural/public/config');
  assert.equal(festival.title,'Festival sintético');assert.equal(festival.active,false);
  assert.equal(mostra.title,'Mostra sintética');assert.equal(mostra.active,false);
  assert.equal(mostra.objectiveCount,10);assert.equal(mostra.objectivePoints,2);
});
