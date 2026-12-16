import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../stats-worker/worker.js';
import {fixture} from '../../stats-worker/tests/support/d04-fixture.mjs';

// The existing D04 fixture loads a separate data: URL module internally.
// Use its in-memory D1 only; invoke the actual tracked source directly.
function setup(t){
  const f=fixture();
  t.after(()=>f.db.sqlite.close());
  async function call(route){
    const response=await worker.fetch(new Request('https://synthetic-quality.test/diario'+route,{
      headers:{Origin:'https://d4nny3l.github.io',Cookie:'synthetic=valid'}
    }),f.env);
    assert.equal(response.status,200);
    return response.json();
  }
  return {f,call};
}

test('Diário: fonte real devolve o período bimestral cadastrado da turma sintética',async t=>{
  const {f,call}=setup(t);
  const body=await call('/bimestres?modelo=df&segmento=regular');
  assert.deepEqual(body.bimestres.filter(p=>p.period===4).map(p=>[p.start_date,p.end_date]),
    [['2026-10-01','2026-12-31']]);
  assert.deepEqual(f.counts(),{sessions:0,records:0,receipts:0});
});

test('Diário: fonte real mantém a ordem e a duração das duas aulas da agenda sintética',async t=>{
  const {f,call}=setup(t);
  const body=await call('/horarios');
  assert.deepEqual(body.horarios.filter(h=>h.shift_id===1&&h.weekday===1)
    .map(h=>[h.class_id,h.lesson_number,h.start_time,h.end_time]),
    [[1,1,'08:00','08:50'],[1,2,'08:50','09:40']]);
  assert.deepEqual(f.counts(),{sessions:0,records:0,receipts:0});
});

test('Diário: frequência retorna as ocorrências ordenadas da turma e preserva os registros',async t=>{
  const {f,call}=setup(t);
  const body=await call('/frequencia/ocorrencias?turma=1&bimestre=4&inicio=2026-11-09&fim=2026-11-09');
  assert.equal(body.configurado,true);
  assert.equal(body.turma.id,1);
  assert.deepEqual(body.ocorrencias.map(o=>[
    o.date,o.class_id,o.lesson_number,o.start_time,o.end_time,o.session_id,o.total
  ]),[
    ['2026-11-09',1,1,'08:00','08:50',null,0],
    ['2026-11-09',1,2,'08:50','09:40',null,0]
  ]);
  assert.deepEqual(f.counts(),{sessions:0,records:0,receipts:0});
});
