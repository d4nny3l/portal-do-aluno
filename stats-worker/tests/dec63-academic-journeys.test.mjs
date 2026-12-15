import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {fixture} from './support/d04-fixture.mjs';
import {AttendanceDraftController} from '../../plataforma/diario-attendance.mjs';
import {commit,receiptOk} from '../../plataforma/diario-grade-input.mjs';

// Actual Worker module, in-memory SQLite adapter, synthetic class roster.
// No fetch to network, no production data, no product changes.
function setup(t){
  const f=fixture();t.after(()=>f.db.sqlite.close());
  const call=async(route,{method='GET',body}={})=>{
    const res=await worker.fetch(new Request('https://salta-journey.test/diario'+route,{method,headers:{Origin:'https://d4nny3l.github.io',Cookie:'synthetic=valid','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}),f.env);
    return {status:res.status,body:await res.json()};
  };
  const ok=async(route,opts,status=200)=>{const r=await call(route,opts);assert.equal(r.status,status,JSON.stringify(r.body));return r.body;};
  return {f,call,ok};
}
test('DEC63 agenda → aula do calendário → chamada revisada → leitura de frequência e preservação histórica',async t=>{
  const {f,ok}=setup(t);
  const period=await ok('/bimestres?modelo=df&segmento=regular');
  assert.equal(period.bimestres.find(p=>p.period===4).start_date,'2026-10-01');
  const agenda=await ok('/horarios');
  const slots=agenda.horarios.filter(h=>h.shift_id===1&&h.weekday===1);
  assert.deepEqual(slots.map(h=>[h.class_id,h.lesson_number,h.start_time,h.end_time]),[[1,1,'08:00','08:50'],[1,2,'08:50','09:40']]);
  const route='/frequencia/ocorrencias?turma=1&bimestre=4&inicio=2026-11-09&fim=2026-11-09';
  const calendar=await ok(route);
  assert.equal(calendar.configurado,true);
  assert.equal(calendar.ocorrencias.length,2);
  assert.equal(calendar.ocorrencias[0].session_id,null);
  assert.equal(calendar.ocorrencias[0].total,0);
  const controller=new AttendanceDraftController({api:(r,o)=>ok(r,o,o?.method==='POST'?201:200)});
  controller.setContext({class_id:1,period:4});
  const d=await controller.open(calendar.ocorrencias[0]);
  assert.deepEqual(f.counts(),{sessions:0,records:0,receipts:0});
  for(const id of [4,12,27])assert.equal(controller.toggle(d.key,id),true);
  const receipt=await controller.confirm(d.key);
  assert.equal(receipt.presentes,27);assert.equal(receipt.faltas,3);
  const saved=(await ok(route)).ocorrencias;
  assert.equal(saved[0].session_id,receipt.id);
  assert.equal(saved[0].total,30);assert.equal(saved[0].presentes,27);
  assert.deepEqual(saved[0].registros.filter(r=>!r.present).map(r=>r.student_id).sort((a,b)=>a-b),[4,12,27]);
  assert.equal(saved[1].session_id,null);
  await ok('/horarios/grade',{method:'PUT',body:{shift_id:1,weekday:1,aulas:[{lesson_number:2,class_id:1}]}});
  const historical=(await ok(route)).ocorrencias.find(a=>a.lesson_number===1);
  assert.equal(historical.session_id,receipt.id);assert.equal(historical.presentes,27);
  assert.deepEqual(f.counts(),{sessions:1,records:30,receipts:1});
});
test('DEC63 avaliação → lançamento real → relatório acadêmico DF, zero distinto de ausência e recuperação',async t=>{
  const {ok,call}=setup(t);
  const create=async(title,component,max_score,kind='avaliacao')=>(await ok('/itens',{method:'POST',body:{class_id:1,period:4,title,kind,component,max_score,...(kind==='visto'?{activity_date:'2026-11-09'}:{})}},201)).id;
  const proof=await create('Prova sintética','prova',5);
  const study=await create('Estudo sintético','estudo_dirigido',3);
  const recovery=await create('Recuperação sintética','recuperacao_estudo',3);
  const notebook=await create('Visto sintético','caderno',0,'visto');
  const save=(item_id,registros)=>ok('/notas',{method:'PUT',body:{item_id,registros}});
  const grade=commit('4,00',null,2,5);
  assert.equal(grade.score,4);assert.equal(grade.changed,true);
  assert.equal(receiptOk(await save(proof,[{student_id:1,score:grade.score}])),true);
  await save(proof,[{student_id:2,score:0}]);
  await save(study,[{student_id:1,score:1}]);await save(recovery,[{student_id:1,score:3}]);await save(notebook,[{student_id:1,completed:true}]);
  const report=()=>ok('/relatorios?turma=1&bimestre=4');
  const students=(await report()).alunos;
  const byId=id=>students.find(s=>s.id===id);
  assert.equal(byId(1).media,9);assert.equal(byId(1).vistos,1);
  assert.equal(byId(1).componentesBimestrais[3].recuperacaoAplicada,true);
  assert.equal(byId(2).media,0);assert.equal(byId(3).media,null);
  assert.equal(students.length,30);
  const before=await ok('/notas?turma=1&bimestre=4');
  assert.equal((await call('/notas',{method:'PUT',body:{item_id:proof,registros:[{student_id:1,score:6}]}})).status,400);
  assert.deepEqual(await ok('/notas?turma=1&bimestre=4'),before);
  await save(proof,[{student_id:2,score:null}]);
  assert.equal((await report()).alunos.find(s=>s.id===2).media,null);
  assert.equal((await ok('/relatorios?turma=2&bimestre=4')).alunos.every(s=>s.media===null),true);
});
