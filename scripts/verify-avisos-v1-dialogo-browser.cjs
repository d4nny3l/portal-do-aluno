const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
const use = process.env.AVISOS_BROWSER_PACKAGES
  ? createRequire(resolve(process.env.AVISOS_BROWSER_PACKAGES, '..', 'package.json')) : require;
const { chromium, webkit } = use('playwright');
const origin = 'http://avisos.fixture';
const root = resolve(__dirname, '..');
const assets = new Set([
  '/plataforma/salta-visual/student-notices.css', '/plataforma/salta-visual/InterVariable.woff2',
  ...['dialogo-aluno.css','dialogo-aluno.mjs','adaptador-aluno.mjs','sessao-aluno.mjs'].map(n => '/plataforma/avisos-v1/' + n),
]);
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<link rel="stylesheet" href="/plataforma/salta-visual/student-notices.css"><link rel="stylesheet" href="/plataforma/avisos-v1/dialogo-aluno.css">
<body class="salta7-student"><button id="sino">Avisos</button><main><button id="academico">Notas</button><div id="raiz"></div></main>
<script type="module">
import { criarAdaptadorDeAvisos } from '/plataforma/avisos-v1/adaptador-aluno.mjs';
import { montarDialogoDeAvisos } from '/plataforma/avisos-v1/dialogo-aluno.mjs';
const dados = [1,2].map(id => ({id, versaoDeLeitura:'L'+id, versaoDoConteudo:'C'+id, lido:false, prioridade:id===2?'urgente':'normal',
  titulo:id===2?'Urgente':'Normal',texto:id===2?'<b>Atenção</b>':'Segundo aviso',remetente:'Professora Exemplo'}));
const adaptador = criarAdaptadorDeAvisos();
let painel;
window.confirmacoes = [];
window.sucesso = false;
const porta = { listar: async () => ({ ok:true, avisos:dados }),
  confirmar: async pedido => {
    confirmacoes.push(pedido);
    return { ...pedido, ok:true, marked: sucesso ? 1 : 0 };
  }};
const sino = document.querySelector('#sino');
sino.addEventListener('click', async () => {
  painel?.desmontar();
  const fluxo = adaptador.abrirAcesso(porta);
  painel = montarDialogoDeAvisos(document.querySelector('#raiz'),{prefixo:'teste',fluxo,focoDeRetorno:sino});
  await fluxo.carregar();
  painel.renderizar();
});
</script>`;
(async () => {
  for (const motor of (process.env.AVISOS_BROWSER_ENGINES || 'chromium').split(',')) {
    const browser = await {chromium, webkit}[motor].launch({headless:true});
    try {
      for (const width of [320,390,1440]) {
        const page = await browser.newPage({viewport:{width,height:780},serviceWorkers:'block'});
        try {
          const fora = [];
          await page.route('**/*', route => {
            const u = new URL(route.request().url());
            if (u.origin === origin && u.pathname === '/') return route.fulfill({contentType:'text/html',body:html});
            if (u.origin === origin && assets.has(u.pathname)) {
              const mime = {css:'text/css',mjs:'text/javascript',woff2:'font/woff2'}[u.pathname.split('.').at(-1)];
              return route.fulfill({contentType:mime,body:readFileSync(root + u.pathname)});
            }
            fora.push(u.pathname);
            return route.abort();
          });
          await page.goto(origin);
          await page.getByRole('button',{name:'Avisos'}).click();
          const modal = page.getByRole('dialog');
          await modal.getByRole('heading',{name:'Urgente'}).waitFor();
          assert.equal(await page.evaluate(() => document.activeElement.textContent),'Urgente');
          assert.equal(await modal.locator('b').count(),0);
          assert.match(await modal.innerText(),/<b>Atenção<\/b>/);
          assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).backgroundColor === 'rgb(245, 248, 251)'));
          const marcar = modal.getByRole('button',{name:'Marcar como lido'});
          assert.ok((await marcar.boundingBox()).height >= 44);
          await modal.getByRole('button',{name:'Próximo'}).click();
          await modal.getByRole('heading',{name:'Normal'}).waitFor();
          await page.keyboard.press('Escape');
          await modal.waitFor({state:'hidden'});
          assert.equal(await page.evaluate(() => document.activeElement.id),'sino');
          assert.deepEqual(await page.evaluate(()=>window.confirmacoes),[]);
          await page.getByRole('button',{name:'Avisos'}).click();
          await marcar.click();
          await modal.getByRole('status').getByText('Não foi possível confirmar a leitura. Tente novamente.').waitFor();
          assert.equal(await page.evaluate(() => document.activeElement.textContent),'Marcar como lido');
          await page.evaluate(()=>{window.sucesso=true;});
          await page.keyboard.press('Enter');
          await modal.getByRole('heading',{name:'Normal'}).waitFor();
          assert.deepEqual(await page.evaluate(()=>window.confirmacoes.map(x=>x.id)),[2,2]);
          await modal.getByRole('button',{name:'Fechar'}).click();
          await modal.waitFor({state:'hidden'});
          assert.deepEqual(await page.evaluate(()=>window.confirmacoes.map(x=>x.id)),[2,2]);
          assert.deepEqual(fora,[]);
          console.log(motor + ' ' + width + 'px: modal, foco, navegação e confirmação individual.');
        } finally { await page.close(); }
      }
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
