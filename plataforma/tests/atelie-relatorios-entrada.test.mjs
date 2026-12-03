import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const read = filename => readFileSync(new URL('../'+filename, import.meta.url),'utf8');
const page = read('estatistica.html');
const css = read('salta-visual/reports.css');
const sprite = read('salta-visual/icons.svg');
const script = page.match(/<script>\n([\s\S]*?)<\/script>/)[1];

test('Relatórios preserva ações reais e usa só símbolos da biblioteca aprovada',()=>{
 const main = page.match(/<main>([\s\S]*?)<\/main>/)[1];
 assert.deepEqual([...main.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m=>m[1]),
  ['./professor.html','./estatistica-individual.html','./estatistica-turma.html','./estatistica-acessos.html']);
 assert.equal((main.match(/<\/a>/g)||[]).length,4);
 assert.match(main,/<nav class="reports-grid" aria-label="Tipos de relatório">/);
 assert.deepEqual([...main.matchAll(/<h[12][^>]*>([^<]+)</g)].map(m=>m[1]),
  ['Relatórios','Relatório individual','Relatórios por turma','Acessos dos alunos']);
 for(const [,name] of main.matchAll(/href="\.\/salta-visual\/icons\.svg#(v2-[^"]+)"/g))
  assert.ok(sprite.includes('id="'+name+'"'),name);
 assert.doesNotMatch(main,/<button|<canvas|<table|<script/);
 assert.match(page,/<body class="professor-layout salta6 salta-reports">/);
 assert.match(css,/body\.salta6\.salta-reports \.reports-card[^}]+border-radius:var\(--s6-radius\)/);
 assert.match(css,/:focus-visible[^}]+text-decoration:underline/);
 assert.match(css,/@media\(max-width:560px\)/);
 assert.match(css,/@media print/);
});

test('Relatórios preserva script de autorização e navegação exatamente como na base',()=>{
 assert.equal(createHash('sha256').update(script).digest('hex'),'af58d43058e08632c521b613c076ee3e5f4b97dc0a476f479dcbcb174d762ac9');
 assert.match(page,/<style>body\{visibility:hidden\}body\.auth-ready\{visibility:visible\}<\/style>/);
});

function renderSession(outcomes) {
 const calls=[], classes=new Set(), steps=[], events=new Map(), clicks=new Map(), storage=[];
 runInNewContext(script,{
    fetch:async(url,info)=>{
      calls.push([url,{...info}]);
      assert.ok(outcomes.length, 'unexpected fetch');
      const check=outcomes.shift();
      if(check instanceof Error) throw check;
      return {ok:check.ok,json:async()=>({authenticated:check.authenticated})};
    },
    location:{replace:p=>steps.push(['replace',p]),assign:p=>steps.push(['assign',p])},
    localStorage:{removeItem:key=>storage.push(['removeLocal',key])},
    sessionStorage:{removeItem:key=>storage.push(['removeSession',key]),setItem:(key,val)=>storage.push(['set',key,val])},
    window:{},
    document:{
      readyState:'loading',
      body:{classList:{add:value=>classes.add(value)}},
      querySelectorAll:()=>[],
      addEventListener:(name,fn)=>events.set(name,fn),
      getElementById:id=>id==='individualLink'?{addEventListener:(name,fn)=>clicks.set(name,fn)}:null,
    }
 });
 return {calls, classes, steps, storage, init:()=>events.get('DOMContentLoaded')(), openIndividual:()=>clicks.get('click')({preventDefault:()=>steps.push(['preventDefault'])})};
}

test('Relatórios conserva controle de sessão e destino individual só após confirmação',async()=>{
 const session=renderSession([{ok:true,authenticated:true},{ok:true,authenticated:true}]);
 assert.equal(session.classes.has('auth-ready'),false);
 await session.init();
 assert.equal(session.classes.has('auth-ready'),true);
 await session.openIndividual();
 assert.deepEqual(session.steps,[['preventDefault'],['assign','./estatistica-individual.html']]);
 assert.deepEqual(session.storage.at(-1),['set','saltaProfessorModule','estatistica-individual']);
 assert.deepEqual(session.calls.map(([,request])=>request),Array(2).fill({method:'GET',credentials:'include',cache:'no-store'}));
 assert.ok(session.calls.every(([url])=>url.endsWith('/auth/session')));
});

test('Relatórios não mostra opções sem autorização nem navega após expiração de sessão',async()=>{
 for(const denied of [{ok:false,authenticated:false},{ok:true,authenticated:false},new Error('synthetic')]){
    const session=renderSession([denied]);
    await session.init();
    assert.equal(session.classes.has('auth-ready'),false);
    assert.deepEqual(session.steps,[['replace','./professor.html']]);
 }
 const expired=renderSession([{ok:true,authenticated:true},{ok:false,authenticated:false}]);
 await expired.init();await expired.openIndividual();
 assert.deepEqual(expired.steps,[['preventDefault'],['replace','./professor.html']]);
 assert.equal(expired.storage.some(([op])=>op==='set'),false);
});
