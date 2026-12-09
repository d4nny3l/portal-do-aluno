import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

// Ensaio local: o Worker versionado não é alterado no repositório, e nenhum
// serviço externo é invocado. Só o ponto de sucesso recebe a ligação candidata.
const require = createRequire(process.env.AVISOS_WORKER_DEPS
  ?? new URL('../assessments-lab/package.json',import.meta.url));
const {Miniflare,convertV4MiniflareOptions} = require('miniflare');
const stats = readFileSync(process.env.AVISOS_STATS_SOURCE
  ?? new URL('../stats-worker/worker.js',import.meta.url),'utf8');
const retorno = 'return json({ ...student, ...turmaRulePayload(student.turma, config) }, request);';
assert.equal(stats.split(retorno).length,2);
const candidato = "import { anexarAcessoDeAvisos } from './avisos.mjs';\n" + stats.replace(retorno,
  'const ficha = { ...student, ...turmaRulePayload(student.turma, config) };\n'
  + '        return json(await anexarAcessoDeAvisos(ficha, async () => {\n'
  + "          const res = await env.AVISOS_FIXTURE.fetch('https://emissor.invalid/emitir', {\n"
  + "            method:'POST',body:JSON.stringify({referenciaInterna:student.codigo})});\n"
  + "          return res.ok ? await res.json() : null;\n"
  + '        }), request);');
const module = (path,contents)=>({path,contents,type:'ESModule'});
const mf = new Miniflare({...convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[
  {name:'stats', compatibilityDate:'2026-11-04',modules:[
    module('stats.mjs',candidato), module('avisos.mjs',
      readFileSync(new URL('../avisos-service/anexar-acesso-a-ficha.mjs',import.meta.url),'utf8')),
  ],bindings:{TURNSTILE_SECRET_KEY:'ficticio-local'},outboundService:'verificador-local',
    serviceBindings:{AVISOS_FIXTURE:'emissor-local'},d1Databases:{DB:'somente-sintetico'}},
  {name:'verificador-local',compatibilityDate:'2026-11-04',modules:[module('verificador.mjs',`
    export default {async fetch(req) {
      if (req.url !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return new Response(null,{status:502});
      const body=await req.json();
      return Response.json({success:body.secret==='ficticio-local' && ['aceito','outra-acao'].includes(body.response),
        hostname:'d4nny3l.github.io',action:body.response==='outra-acao'?'outro':'student_lookup'});
    }}
  `)]},
  {name:'emissor-local',compatibilityDate:'2026-11-04',modules:[module('emissor.mjs',`
    export default {async fetch(req,env) {
      const {referenciaInterna}=await req.json();
      await env.DB.prepare('INSERT INTO tentativas VALUES (?)').bind(referenciaInterna).run();
      if (referenciaInterna==='2026FALH') return new Response(null,{status:503});
      return Response.json({credencial:'x'.repeat(43),expiraEm:500,naoVazar:'interno'});
    }}
  `)],d1Databases:{DB:'somente-sintetico'}},
]}),enableDevRegistry:false});

try {
  const db=await mf.getD1Database('DB','stats');
  const campos=Array.from({length:4},(_,i)=>['status','media','vistos','avaliacoes']
    .map(k=>'bimestre'+(i+1)+'_'+k+' TEXT')).flat().join(',');
  await db.batch([
    db.prepare('CREATE TABLE alunos(codigo TEXT PRIMARY KEY,nome TEXT,turma TEXT,ultima_atualizacao TEXT,'+campos+')'),
    db.prepare('CREATE TABLE tentativas(referencia TEXT NOT NULL)'),
    db.prepare("INSERT INTO alunos(codigo,nome,turma,bimestre1_media) VALUES ('2026REAL','Pessoa sintética','1A','7'),('2026INCO','','1A',NULL),('2026FALH','Outra ficha','1A','8')"),
  ]);
  const consultar=(codigo,turnstileToken)=>mf.dispatchFetch('http://127.0.0.1/public/student-lookup',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({codigo,turnstileToken}),
  });
  const vistos=async()=> (await db.prepare('SELECT referencia FROM tentativas ORDER BY rowid').all()).results.map(x=>x.referencia);
  for (const [codigo,token,status] of [['invalido','aceito',400],['2026REAL','recusado',403],['2026REAL','outra-acao',403],['2026MISS','aceito',404],['2026INCO','aceito',409]]) {
    const res=await consultar(codigo,token);
    assert.equal(res.status,status);
    assert.equal((await res.json()).avisosAcesso,undefined);
  }
  assert.deepEqual(await vistos(),[]);
  const sucesso=await consultar('2026REAL','aceito');
  assert.equal(sucesso.status,200);
  assert.equal(sucesso.headers.get('Cache-Control'),'no-store');
  const ficha=await sucesso.json();
  assert.equal(ficha.bimestre1_media,'7');
  assert.deepEqual(ficha.avisosAcesso,{credencial:'x'.repeat(43),expiraEm:500});
  const degradado=await consultar('2026FALH','aceito');
  assert.equal(degradado.status,200);
  const outra=await degradado.json();
  assert.equal(outra.bimestre1_media,'8');
  assert.equal(outra.avisosAcesso,undefined);
  assert.deepEqual(await vistos(),['2026REAL','2026FALH']);
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM salta_student_access_logs').first()).total,2);
  console.log('Workerd/D1 local: cinco recusas não emitem; acesso válido emite; falha de Avisos mantém notas e métrica.');
} finally { await mf.dispose(); }
