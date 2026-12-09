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
const lerModulo = nome => readFileSync(new URL('../avisos-service/'+nome,import.meta.url),'utf8');
const {confirmarReciboD1DeLaboratorio} = await import('../avisos-service/recibo-d1-laboratorio.mjs');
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
    import {criarCredenciaisDeAcesso} from './credenciais.mjs';
    import {criarConcessoesD1DeLaboratorio} from './concessoes.mjs';
    import {confirmarReciboD1DeLaboratorio,listarAvisosD1DeLaboratorio} from './recibo.mjs';
    export default {async fetch(req,env) {
      const agora=()=>100;
      const armazenamento=criarConcessoesD1DeLaboratorio(env.DB,agora);
      const emissor=criarCredenciaisDeAcesso({armazenamento,acessoAtivo:armazenamento.acessoAtivo,agora});
      if (new URL(req.url).pathname==='/listar-ensaio' && req.method==='GET') {
        const acesso=await emissor.resolverConcessao(req.headers.get('Authorization'));
        const lista=await listarAvisosD1DeLaboratorio(env.DB,acesso,agora());
        return Response.json(lista,{status:lista.ok ? 200 : 401,headers:{'Cache-Control':'private, no-store'}});
      }
      if (new URL(req.url).pathname==='/confirmar-ensaio' && req.method==='POST') {
        const acesso=await emissor.resolverConcessao(req.headers.get('Authorization'));
        if (!acesso) return Response.json({ok:false,erro:'indisponivel'},{status:401});
        const recibo=await confirmarReciboD1DeLaboratorio(env.DB,acesso,await req.json(),agora());
        return Response.json(recibo,{status:recibo.ok ? 200 : recibo.erro==='versao-desatualizada' ? 409 : 403});
      }
      if (new URL(req.url).pathname==='/resolver-ensaio') {
        const acesso=await emissor.resolver(req.headers.get('Authorization'));
        return Response.json({acesso},{status:acesso ? 200 : 401});
      }
      const {referenciaInterna}=await req.json();
      await env.DB.prepare('INSERT INTO tentativas VALUES (?)').bind(referenciaInterna).run();
      if (referenciaInterna==='2026FALH') return new Response(null,{status:503});
      const ficha=await env.DB.prepare('SELECT acesso_id,vence FROM av_fichas WHERE referencia=? AND ativo=1')
        .bind(referenciaInterna).first();
      if (!ficha) return new Response(null,{status:403});
      const emissao=await emissor.emitir({acessoInterno:ficha.acesso_id,expiraEm:ficha.vence});
      return emissao ? Response.json(emissao) : new Response(null,{status:403});
    }}
  `),module('credenciais.mjs',lerModulo('credenciais-de-acesso.mjs')),
    module('concessoes.mjs',lerModulo('concessoes-d1-laboratorio.mjs')),
    module('recibo.mjs',lerModulo('recibo-d1-laboratorio.mjs'))],d1Databases:{DB:'somente-sintetico'}},
]}),enableDevRegistry:false});

try {
  const db=await mf.getD1Database('DB','stats');
  const campos=Array.from({length:4},(_,i)=>['status','media','vistos','avaliacoes']
    .map(k=>'bimestre'+(i+1)+'_'+k+' TEXT')).flat().join(',');
  await db.batch([
    db.prepare('CREATE TABLE alunos(codigo TEXT PRIMARY KEY,nome TEXT,turma TEXT,ultima_atualizacao TEXT,'+campos+')'),
    db.prepare('CREATE TABLE tentativas(referencia TEXT NOT NULL)'),
    db.prepare('CREATE TABLE av_fichas(referencia TEXT PRIMARY KEY, acesso_id TEXT UNIQUE NOT NULL, ativo INTEGER NOT NULL, vence INTEGER NOT NULL, aluno TEXT NOT NULL)'),
    db.prepare('CREATE TABLE av_concessoes(hash TEXT PRIMARY KEY, acesso_id TEXT NOT NULL REFERENCES av_fichas(acesso_id), escopo TEXT NOT NULL, vence INTEGER NOT NULL)'),
    db.prepare("INSERT INTO av_fichas VALUES ('2026REAL','ficha-local:1',1,500,'aluno-a'),('2026NOGR','ficha-revogada:1',0,500,'aluno-b')"),
    db.prepare("CREATE TABLE av_avisos(id INTEGER PRIMARY KEY, leitura TEXT NOT NULL, conteudo TEXT NOT NULL, ativo INTEGER NOT NULL, prioridade TEXT NOT NULL CHECK(prioridade IN ('urgente','importante','normal')), titulo TEXT NOT NULL, texto TEXT NOT NULL, publicado INTEGER NOT NULL, vence INTEGER)"),
    db.prepare('CREATE TABLE av_destinos(aviso_id INTEGER NOT NULL, aluno TEXT NOT NULL, PRIMARY KEY(aviso_id,aluno))'),
    db.prepare('CREATE TABLE av_recibos(aluno TEXT NOT NULL,aviso_id INTEGER NOT NULL,leitura TEXT NOT NULL,conteudo TEXT NOT NULL,confirmado INTEGER NOT NULL,PRIMARY KEY(aluno,aviso_id,leitura))'),
    db.prepare("INSERT INTO av_avisos VALUES (1,'L1','C1',1,'normal','Título A','Texto A',10,NULL),(2,'L2','C2',1,'urgente','Título B','Texto B',10,NULL),(3,'L3','C3',1,'urgente','Urgente A','Texto 3',10,NULL),(4,'L4','C4',1,'urgente','Futuro','Não listar',101,NULL),(5,'L5','C5',1,'urgente','Vencido','Não listar',10,100)"),
    db.prepare("INSERT INTO av_destinos VALUES (1,'aluno-a'),(2,'aluno-b'),(3,'aluno-a'),(4,'aluno-a'),(5,'aluno-a')"),
    db.prepare("INSERT INTO alunos(codigo,nome,turma,bimestre1_media) VALUES ('2026REAL','Pessoa sintética','1A','7'),('2026INCO','','1A',NULL),('2026FALH','Outra ficha','1A','8'),('2026NOGR','Ficha sem autorização','1A','9')"),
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
  assert.deepEqual(Object.keys(ficha.avisosAcesso).sort(),['credencial','expiraEm']);
  assert.match(ficha.avisosAcesso.credencial,/^[A-Za-z0-9_-]{43}$/u);
  assert.equal(ficha.avisosAcesso.expiraEm,500);
  const registro=await db.prepare('SELECT hash,acesso_id FROM av_concessoes').first();
  assert.match(registro.hash,/^[a-f0-9]{64}$/u);
  assert.notEqual(registro.hash,ficha.avisosAcesso.credencial);
  assert.equal(registro.acesso_id,'ficha-local:1');
  const emissor=await mf.getWorker('emissor-local');
  const resolver=()=>emissor.fetch('https://emissor.invalid/resolver-ensaio',{
    headers:{Authorization:'Bearer '+ficha.avisosAcesso.credencial},
  });
  assert.equal((await (await resolver()).json()).acesso,'ficha-local:1');
  const consultarAvisos=()=>emissor.fetch('https://emissor.invalid/listar-ensaio',{
    headers:{Authorization:'Bearer '+ficha.avisosAcesso.credencial},
  });
  const acessosAntes=(await db.prepare('SELECT COUNT(*) AS total FROM salta_student_access_logs').first()).total;
  const primeiraLista=await consultarAvisos();
  assert.equal(primeiraLista.headers.get('Cache-Control'),'private, no-store');
  const {avisos}=await primeiraLista.json();
  assert.deepEqual(avisos.map(a=>[a.id,a.prioridade,a.lido]),[[3,'urgente',false],[1,'normal',false]]);
  assert.deepEqual(avisos[1],{id:1,versaoDeLeitura:'L1',versaoDoConteudo:'C1',titulo:'Título A',
    texto:'Texto A',prioridade:'normal',lido:false});
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM salta_student_access_logs').first()).total,acessosAntes);
  const confirmar=(id,versaoDeLeitura,versaoDoConteudo)=>emissor.fetch('https://emissor.invalid/confirmar-ensaio',{
    method:'POST',headers:{Authorization:'Bearer '+ficha.avisosAcesso.credencial,'Content-Type':'application/json'},
    body:JSON.stringify({id,versaoDeLeitura,versaoDoConteudo}),
  });
  const contar=async()=> (await db.prepare('SELECT COUNT(*) AS total FROM av_recibos').first()).total;
  assert.equal(await contar(),0);
  assert.equal((await confirmar(2,'L2','C2')).status,403);
  assert.equal((await confirmar(4,'L4','C4')).status,403);
  assert.equal((await confirmar(5,'L5','C5')).status,403);
  assert.equal((await confirmar(1,'L1','antiga')).status,409);
  assert.equal(await contar(),0);
  const respostas=await Promise.all([confirmar(1,'L1','C1'),confirmar(1,'L1','C1')]);
  const [um,dois]=await Promise.all(respostas.map(x=>x.json()));
  assert.deepEqual(um,{ok:true,marked:1,id:1,versaoDeLeitura:'L1',versaoDoConteudo:'C1',confirmadoEm:100});
  assert.deepEqual(um,dois);
  assert.deepEqual((await (await consultarAvisos()).json()).avisos.map(a=>[a.id,a.lido]),[[3,false],[1,true]]);
  assert.equal(await contar(),1);
  await db.prepare("UPDATE av_avisos SET conteudo='C1-revisado' WHERE id=1").run();
  assert.deepEqual(await (await confirmar(1,'L1','C1')).json(),um);
  const permissaoJaResolvida={acessoInterno:registro.acesso_id,hash:registro.hash};
  const terceiro={id:3,versaoDeLeitura:'L3',versaoDoConteudo:'C3'};
  assert.equal((await confirmarReciboD1DeLaboratorio(db,permissaoJaResolvida,terceiro,500)).ok,false);
  await db.prepare("UPDATE av_fichas SET ativo=0 WHERE referencia='2026REAL'").run();
  assert.equal((await resolver()).status,401);
  assert.equal((await consultarAvisos()).status,401);
  assert.equal((await confirmarReciboD1DeLaboratorio(db,permissaoJaResolvida,terceiro,100)).ok,false);
  assert.equal(await contar(),1);
  const degradado=await consultar('2026FALH','aceito');
  assert.equal(degradado.status,200);
  const outra=await degradado.json();
  assert.equal(outra.bimestre1_media,'8');
  assert.equal(outra.avisosAcesso,undefined);
  const naoAutorizado=await consultar('2026NOGR','aceito');
  assert.equal(naoAutorizado.status,200);
  const semAcesso=await naoAutorizado.json();
  assert.equal(semAcesso.bimestre1_media,'9');
  assert.equal(semAcesso.avisosAcesso,undefined);
  assert.deepEqual(await vistos(),['2026REAL','2026FALH','2026NOGR']);
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM av_concessoes').first()).total,1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM salta_student_access_logs').first()).total,3);
  console.log('Workerd/D1 local: lista ordenada sem escrita, leitura confirmada e sem duplicatas; somente para a ficha autorizada.');
} finally { await mf.dispose(); }
