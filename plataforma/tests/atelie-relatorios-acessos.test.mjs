import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const html=readFileSync(new URL('../estatistica-acessos.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../salta-visual/report-accesses.css',import.meta.url),'utf8');

test('Acessos conserva integralmente o HTML legado, exceto a opção visual para tela',()=>{
 const original=html
  .replace('<link rel="stylesheet" href="./salta-visual/foundation.css?v=20261128" media="screen">\n','')
  .replace(/<link rel="stylesheet" href="\.\/salta-visual\/report-accesses\.css\?v=\d+" media="screen">\n/,'')
  .replace('class="professor-layout salta6 salta-report-accesses"','class="professor-layout"');
 assert.notEqual(original,html);
 assert.equal(createHash('sha256').update(original).digest('hex'),'31b5e32c4bdd341ca30c389866895295a451944204b27d447abe7156af59fd1a');
});

test('Acessos mantém nomes de controles, tabela e confirmações, com foco visível inclusive em alto contraste',()=>{
 assert.match(html,/<button id="clearHistory" class="clear-button" type="button">Apagar histórico<\/button>/);
 assert.match(html,/if\(!window\.confirm\("Apagar todo o histórico de acessos dos alunos\? Esta ação não pode ser desfeita\."\)\)return;/);
 assert.match(html,/<thead><tr><th>Aluno<\/th><th>Turma<\/th><th>Data e hora<\/th>/);
 assert.match(css,/@media screen\s*\{/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/:focus-visible\{outline:3px solid/);
 assert.match(css,/@media\(forced-colors:active\)[\s\S]+outline-color:Highlight/);
});
