import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {startApp} from './shell-loopback.mjs';
import {scopeB,scopeA} from '../../tests/synthetic.mjs';
import {direct} from '../../formats/media/staging/fixture.mjs';
const minimal='<section data-salta-questoes-app hidden aria-label="Questões"></section>';
test('Professor preserves exact archived shell, inert mount and pinned DEC83 pilot changes',()=>{
 const archive=process.env.SALTA_APP_ARCHIVED_TREE;assert(archive);
 const prev=readFileSync(join(archive,'plataforma/professor.html'),'utf8');
 const active=readFileSync(new URL('../../../../plataforma/professor.html',import.meta.url),'utf8');
 assert.equal(active.split(minimal).length,2);
 // Keep both byte identities. Reverse only the reviewed pilot additions,
 // then apply the original exact comparison against the immutable archive.
 const sha=s=>createHash('sha256').update(s).digest('hex');
 assert.equal(sha(active),'fef7051774ebd4c7694d7a362459b5b87319fe1eea94bba9f3cc04a6e6fe5749');
 const reviewed=active
  .replace(/\/\/ DEC83 session boundary[\s\S]*?\/\/ End DEC83 session boundary\n/,'')
  .replaceAll('    if(invalidated)return;\n','')
  .replace('changeSession(async()=>fetch','fetch')
  .replace('changeSession(()=>fetch','fetch')
  .replace('obterTokenTurnstile()})\n        }));','obterTokenTurnstile()})\n        });')
  .replace('"/logout",{method:"POST",credentials:"include"}));','"/logout",{method:"POST",credentials:"include"});')
  .replace('checkOnLoad();','verificarSessao();')
  .replace(/\}else\{\n            \/\/ Confirm the service denial[\s\S]*?\n        \}/,'}');
 assert.equal(sha(reviewed),'35a6d30f7438f02fb548c7cc69ed0da7798f5dbc65bc5be559232cda097397e0');
 const prior=reviewed
  .replace(/^body\.salta6\.quest-pilot .*\n/gm,'')
  .replace(/function mostrarPainel\(dados\)\{[\s\S]*?\n    \}\n/,'function mostrarPainel(){\n')
  .replace('headers:{Accept:"application/vnd.salta.professor+json, application/json"},','')
  .replaceAll('mostrarPainel(dados);','mostrarPainel();');
 assert.equal(sha(prior),'f23e44e303cfeff0d38f6bc0605cf910ee0a7368fa21c0f4843062d8ce924b0a');
 assert.equal(prior.replace('      '+minimal+'\n',''),prev);
});
test('actual dispatcher requires native teacher, exact grant, originating host and current continuation; v2 is not attachable',async t=>{
 const s=await startApp({enabled:true});t.after(()=>s.close());
 const teacher='__Host-salta_session='+await s.token('teacher-b'),other='__Host-salta_session='+await s.token('teacher-a');
 const noGrant='__Host-salta_session='+await s.token('no-entitlement');
 const options=(cookie,more={})=>({headers:{Origin:s.origin,...(cookie?{Cookie:cookie}:{}),...more}});
 const q=(route,scope,extra)=>route+'?'+new URLSearchParams({...scope,...extra});
 assert.equal((await s.dispatch('capability',options(null))).status,401);
 assert.equal((await s.dispatch('capability',options(noGrant))).status,403);
 assert.equal((await s.dispatch('capability',options(teacher,{Origin:'https://outside.invalid'}))).status,403);
 assert.equal((await s.dispatch('editor/create',options(teacher))).status,404);
 const cap=await (await s.dispatch('capability',options(teacher))).json();assert(cap.enabled&&cap.scopes.length===2);
 const tag={'X-Salta-Continuity':cap.continuity};
 assert.equal((await s.dispatch(q('catalog/search',scopeB,{}),options(teacher))).status,403);
 assert.equal((await s.dispatch(q('catalog/search',scopeB,{}),options(other,tag))).status,403);
 assert.equal((await s.dispatch(q('catalog/search',scopeA,{}),options(teacher,tag))).status,403);
 assert.deepEqual(await (await s.dispatch(q('compatible/item',scopeB,{id:'q-009',revision:1}),options(teacher,tag))).json(),{attachable:true});
 assert.deepEqual(await (await s.dispatch(q('compatible/item',scopeB,{id:direct.id,revision:1}),options(teacher,tag))).json(),{attachable:false});
 const d={id:randomUUID(),requestId:randomUUID(),expectedVersion:0,title:'Rascunho no serviço sintético',slots:[]};
 async function write(route,body){
   const r=await s.dispatch(q(route,scopeB,{}),{...options(teacher,{...tag,'Content-Type':'application/json'}),method:'POST',body:JSON.stringify(body)});
   return [r.status,await r.json()];
 }
 const created=await write('draft/create',d);
 assert.equal(created[0],200,JSON.stringify(created));assert.equal(created[1].receipt.version,1);
 const bad={...d,requestId:randomUUID(),expectedVersion:1,slots:[{slotId:randomUUID(),questionId:direct.id,revision:1,pointsMills:1000}]};
 assert.deepEqual(await write('draft/save',bad),[409,{error:'inactive_reference'}]);
 assert.equal((await (await s.dispatch(q('draft',scopeB,{id:d.id}),options(teacher,tag))).json()).draft.version,1);
 const image=await (await s.dispatch(q('catalog/item',scopeB,{id:direct.id,revision:1}),options(teacher,tag))).json();
 const path=image.item.stem.find(n=>n.kind==='image').src.replace('/questoes/v2/','');
 const r=await s.dispatch(path,options(teacher,tag));
 assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/png');
 const archived=s.calls();assert.deepEqual(archived,[]); // Service tests bypass the browser TLS adapter intentionally.
});
