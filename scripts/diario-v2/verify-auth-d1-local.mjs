import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
// Único destino: dispatch interno do workerd com banco descartável.
const require = createRequire(process.env.D36_WORKER_DEPS
  ?? new URL('../../assessments-lab/package.json', import.meta.url));
const { Miniflare, convertV4MiniflareOptions } = require('miniflare');
const fixture = readFileSync(new URL('./roster-fixture.sql', import.meta.url), 'utf8');
const sessaoLocal = randomUUID();
const m = new Miniflare({ ...convertV4MiniflareOptions({host:'127.0.0.1',workers: [{
  name: 'diario-local',
  bindings: { SESSAO_FIXTURE: sessaoLocal },
  serviceBindings: { AUTH: 'auth-local' },
  compatibilityDate: '2026-11-04',
  modules: [
    {type:'ESModule',path:'worker.mjs',contents:`
      import { criarLeitorRosterD36 } from './roster.mjs';
      export default { async fetch(req, env) {
        const u = new URL(req.url);
        if (req.method !== 'GET' || u.pathname !== '/amostra') return new Response(null,{status:404});
        const cookie = req.headers.get('Cookie') || '';
        if (cookie !== '__Host-salta_session=' + env.SESSAO_FIXTURE) return Response.json({ok:false,codigo:'indisponivel'});
        const sessao = await env.AUTH.fetch('http://auth-local/session', {headers:{Cookie:cookie}});
        const identidade = await sessao.json();
        if (!sessao.ok || identidade.authenticated !== true || identidade.user !== 'docente-a') {
          return Response.json({ok:false,codigo:'indisponivel'});
        }
        const ler = criarLeitorRosterD36({ agora: () => 100,
          read: async (sql,args) => (await env.SINTETICO.prepare(sql).bind(...args).all()).results });
        const destino = { instituicaoId:'inst-a', turmaId:'turma-1', espacoId:'esp-a', componenteId:'mat' };
        const sessaoVerificada = { contaId: 'docente-a', contextoSessao:'sessao-a' };
        return Response.json(await ler({ sessaoVerificada, destino })); 
      } };
    `},
    {type:'ESModule',path:'roster.mjs',contents:readFileSync(new URL('./roster-leitura-sintetica.mjs',import.meta.url),'utf8')}
  ],
  d1Databases:{SINTETICO:'d36-fixture-local'}
}, {
  name: 'auth-local', compatibilityDate: '2026-09-29',
  modules: [{type:'ESModule',path:'auth.mjs',contents:readFileSync(new URL('../../auth-worker/worker.js',import.meta.url),'utf8')}],
  durableObjects: {SESSIONS:{className:'SessionStore',useSQLite:true}}
}]}), enableDevRegistry: false });
try {
  const db=await m.getD1Database('SINTETICO','diario-local');
  const ns=await m.getDurableObjectNamespace('SESSIONS','auth-local');
  const criado=await ns.get(ns.idFromName('salta-professor-sessions')).fetch('http://sessions/create',{
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:sessaoLocal,user:'docente-a',expiresAt:Math.floor(Date.now()/1000)+180})
  });
  assert.equal(criado.status,204);
  await db.batch(fixture.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  const antes=(await db.prepare('SELECT * FROM d36_matriculas ORDER BY rowid').all()).results;
  const negado={ok:false,codigo:'indisponivel'};
  const headers={Cookie:'__Host-salta_session='+sessaoLocal};
  assert.deepEqual(await (await m.dispatchFetch('http://local/amostra')).json(),negado);
  const ler=async()=> (await m.dispatchFetch('http://local/amostra',{headers})).json();
  const resposta=await ler();
  assert.equal(resposta.ok,true);
  assert.deepEqual(resposta.envelope.estudantes,[{id:'est-1',nome:'Lia Sintética',instituicaoId:'inst-a',turmaId:'turma-1'}]);
  assert.deepEqual((await db.prepare('SELECT * FROM d36_matriculas ORDER BY rowid').all()).results,antes);
  // Simulação controlada de uma concessão que foi revogada, apenas no banco descartável.
  await db.prepare("UPDATE d36_permissoes SET ativa=0 WHERE conta_id=? AND turma_id=? AND acao=?")
    .bind('docente-a','turma-1','diario.roster.ler').run();
  assert.deepEqual(await ler(),{ok:false,codigo:'indisponivel'});
  await db.prepare("UPDATE d36_permissoes SET ativa=1 WHERE conta_id=? AND turma_id=? AND acao=?")
    .bind('docente-a','turma-1','diario.roster.ler').run();
  assert.equal((await ler()).ok,true);
  const auth=await m.getWorker('auth-local');
  const logout=await auth.fetch('http://auth-local/logout',{method:'POST',headers});
  assert.equal(logout.status,200);
  assert.deepEqual(await ler(),negado);
  console.log('Auth/DO local + D1: sessão exigida, vínculo revogável, logout impede leitura, matrícula oculta.');

} finally { await m.dispose(); }
