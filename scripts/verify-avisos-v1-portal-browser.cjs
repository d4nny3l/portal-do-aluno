const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
const base = resolve(__dirname, '..');
const load = process.env.AVISOS_BROWSER_PACKAGES
  ? createRequire(resolve(process.env.AVISOS_BROWSER_PACKAGES, '..', 'package.json')) : require;
const { DatabaseSync } = require('node:sqlite');
const { chromium, webkit } = load('playwright');
const portal = 'http://portal.fixture';
const pages = ['/index.html', '/preview-aluno.html'];
const assets = new Set(['/salta-theme.css', '/favicon.svg', ...[
  'student-notices.css', 'InterVariable.woff2', 'SALTA-logo-oficial.svg', 'icons.svg',
].map(name => '/plataforma/salta-visual/' + name), ...[
  'dialogo-aluno.css', 'dialogo-aluno.mjs', 'ciclo-de-acesso-aluno.mjs', 'porta-http-aluno.mjs', 'adaptador-aluno.mjs', 'sessao-aluno.mjs',
].map(name => '/plataforma/avisos-v1/' + name)]);
const mime = {css:'text/css', mjs:'text/javascript', svg:'image/svg+xml', woff2:'font/woff2'};
const files = process.env.AVISOS_PORTAL_FIXTURE_ROOT || base;
function substituir(html, alvo, novo) {
  assert.equal(html.split(alvo).length, 2, 'Ponto de integração mudou: ' + alvo);
  return html.replace(alvo, novo);
}
function paginaParaEnsaio(path) {
  let html = readFileSync(resolve(files, path.slice(1)), 'utf8');
  // Estes pontos de integração existem apenas na resposta do navegador de teste.
  html = substituir(html, '</head>', '<link rel="stylesheet" href="/plataforma/avisos-v1/dialogo-aluno.css"></head>');
  html += `<div id="raiz-avisos-fixture"></div><script type="module">
    import { criarCicloDeAvisosDoAluno } from '/plataforma/avisos-v1/ciclo-de-acesso-aluno.mjs';
    import { criarPortaHttpDeAvisos } from '/plataforma/avisos-v1/porta-http-aluno.mjs';
    window.portaAvisosFixture = credencial => criarPortaHttpDeAvisos({url:'/fixture/avisos',credencial,origem:location.origin});
    const ciclo = criarCicloDeAvisosDoAluno(document.querySelector('#raiz-avisos-fixture'),
      { prefixo:'aviso', focoDeRetorno:document.querySelector('#lookupButton') });
    window.cicloAvisosFixture = ciclo;
  </script>`;
  html = substituir(html, 'const generation=++studentLookupGeneration;', 'const generation=++studentLookupGeneration; window.cicloAvisosFixture.encerrarAcesso();');
  html = substituir(html, 'function clearStudent(){', 'function clearStudent(){ window.cicloAvisosFixture.encerrarAcesso();');
  return substituir(html, 'input.value=code;renderStudent(data,gradeRule);', `input.value=code;renderStudent(data,gradeRule);
    window.aberturaFixture = window.cicloAvisosFixture.iniciarAcessoAutorizado(window.portaAvisosFixture(data.autorizacaoFixture));`);
}
async function expectReciboQuandoSolicitado(obter) {
  const limite = Date.now() + 3000;
  while (!obter() && Date.now() < limite) await new Promise(resolve => setTimeout(resolve,15));
  assert.equal(typeof obter(),'function');
}
const nomeFicticio = codigo => codigo === 'A' ? 'Ana' : 'Beto';
(async () => {
  const { criarLeiturasSqliteDeFixture, esquemaDeFixture, criarArmazenamentoDeConcessoesDeFixture } = await import('../avisos-service/leituras-sqlite-sinteticas.mjs');
  const { criarCredenciaisDeAcesso } = await import('../avisos-service/credenciais-de-acesso.mjs');
  const { criarHttpDeAvisosDeFixture } = await import('../avisos-service/http-sintetico.mjs');
  for (const engine of (process.env.AVISOS_BROWSER_ENGINES || 'chromium').split(',')) {
    const browser = await {chromium, webkit}[engine].launch({headless:true});
    try {
      for (const width of [320, 390, 1440]) for (const path of pages) {
        const page = await browser.newPage({viewport:{width,height:810},serviceWorkers:'block'});
        const errors = [], blocked = [], includes = [];
        const testHtml = paginaParaEnsaio(path);
        const db = new DatabaseSync(':memory:');
        db.exec(esquemaDeFixture + `
          INSERT INTO sessao VALUES ('A','a',200,0),('B','b',200,0);
          INSERT INTO escopo VALUES ('A','inst','prof'),('B','inst','prof');
          INSERT INTO aviso VALUES (1,'inst','prof','L-A','C-A','urgente','publicada',0,NULL),
            (2,'inst','prof','L-B','C-B','urgente','publicada',0,NULL);
          INSERT INTO texto_aviso VALUES (1,'C-A','Aviso de A','Texto da ficha A',NULL),
            (2,'C-B','Aviso de B','Texto da ficha B',NULL);
          INSERT INTO destino VALUES (1,'a'),(2,'b');
        `);
        const servico = criarLeiturasSqliteDeFixture({db,agora:()=>100});
        const recibos = () => db.prepare('SELECT aluno,id,leitura FROM recibo ORDER BY aluno,id')
          .all().map(row => [row.aluno,row.id,row.leitura]);
        const armazenamento = criarArmazenamentoDeConcessoesDeFixture(db);
        const credenciais = criarCredenciaisDeAcesso({
          agora:()=>100,armazenamento,acessoAtivo:id=>armazenamento.acessoAtivo(id,100),
        });
        const emissoes = [];
        const httpFixture = criarHttpDeAvisosDeFixture(async request => {
          const concessao = await credenciais.resolverConcessao(request.headers.get('Authorization'));
          return concessao ? servico.vincularConcessaoDeFixture(concessao) : null;
        });
        const confirmacoes = [];
        let liberarRecibo;

        page.on('pageerror', error => errors.push(error.message));
        try {
          await page.addInitScript(() => {
            const originalFetch = window.fetch.bind(window);
            window.requisicoesFixture = [];
            window.fetch = (url, opts) => {
              const u = new URL(url);
              if (u.origin !== 'https://salta-stats.dannyel-moises.workers.dev') return originalFetch(url, opts);
              const data = (x, status = 200) => Promise.resolve(new Response(JSON.stringify(x), {status}));
              window.requisicoesFixture.push(u.pathname);
              if (u.pathname === '/public/student-lookup') return originalFetch('/fixture/consulta',opts);
              if (u.pathname === '/public/grade-rule') return data({rede:'DF',mediaMinima:5});
              if (u.pathname === '/comms/student') return data({announcements:[]});
              throw new Error('Rota fora do ensaio: ' + u.pathname);
            };
            let config;
            window.turnstile = {render: (_el, options) => (config = options, 'isolado'),
              execute: () => queueMicrotask(() => config.callback('token-de-fixture')), reset: () => {}};

          });
          await page.route('**/*', async route => {
            const u = new URL(route.request().url());
            if (u.origin === portal && pages.includes(u.pathname)) return route.fulfill({contentType:'text/html',body:testHtml});
            if (u.origin === portal && u.pathname === '/fixture/consulta') {
              const {codigo} = route.request().postDataJSON();
              if (codigo !== 'A' && codigo !== 'B') return route.fulfill({status:404,json:{}});
              const emissao = await credenciais.emitir({acessoInterno:codigo,expiraEm:200});
              assert.ok(emissao);
              emissoes.push(codigo);
              return route.fulfill({status:200,headers:{'Cache-Control':'private, no-store'},json:{
                nome:nomeFicticio(codigo),turma:'Turma fictícia',bimestre1_media:7,
                autorizacaoFixture:emissao.credencial,
              }});
            }
            if (u.origin === portal && u.pathname === '/fixture/avisos') {
              const req = route.request();
              const headers = await req.allHeaders();
              const token = await credenciais.resolver(headers.authorization);
              const resposta = await httpFixture(new Request(req.url(),{
                method:req.method(),headers,body:req.postData() || undefined,
              }));
              const envio = {status:resposta.status,headers:Object.fromEntries(resposta.headers),body:await resposta.text()};
              if (req.method() !== 'POST') return route.fulfill(envio);
              confirmacoes.push([token,req.postDataJSON()]);
              // Este atraso é só no transporte: a escrita de teste já foi feita.
              return new Promise(resolve => { liberarRecibo = async () => {
                try { await route.fulfill(envio); } finally { resolve(); }
              }; });
            }
            if (u.origin === portal && assets.has(u.pathname)) {
              includes.push(u.pathname);
              return route.fulfill({contentType:mime[u.pathname.split('.').at(-1)],body:readFileSync(base + u.pathname)});
            }
            if (u.origin === 'https://challenges.cloudflare.com' && u.pathname === '/turnstile/v0/api.js') {
              return route.fulfill({contentType:'text/javascript',body:'/* Turnstile simulado apenas neste teste. */'});
            }
            blocked.push(u.href);
            return route.abort();
          });
          await page.goto(portal + path);
          await page.waitForFunction(() => window.cicloAvisosFixture);
          const aluno = page.locator('#studentCode'), consultar = page.locator('#lookupButton');
          const modal = page.getByRole('dialog');
          async function abrir(codigo) {
            await aluno.fill(codigo);
            await consultar.click();
            await modal.getByRole('heading',{name:'Aviso de '+codigo}).waitFor();
            assert.equal(await page.locator('#headerStudentName').textContent(),nomeFicticio(codigo));
          }
          await aluno.fill('INVALIDO');
          await consultar.click();
          await page.getByText('Código não encontrado.',{exact:false}).waitFor();
          assert.equal(await page.locator('dialog').count(),0);
          assert.deepEqual(emissoes,[]);
          await abrir('A');
          await modal.getByRole('button',{name:'Fechar'}).click();
          await page.locator('#bimestreTabs button').nth(1).click();
          assert.match(await page.locator('#assess-title').textContent(),/2º bimestre/);
          assert.deepEqual(confirmacoes,[]);
          assert.deepEqual(recibos(),[]);
          await abrir('A');
          await modal.getByRole('button',{name:'Marcar como lido'}).click();
          await expectReciboQuandoSolicitado(() => liberarRecibo);
          assert.deepEqual(recibos(),[['a',1,'L-A']]);
          // Simula invalidação do acesso enquanto o diálogo ainda está modal.
          // A rotina é a mesma usada pelo botão do portal.
          await page.locator('#clearStudentButton').evaluate(node => node.click());
          assert.equal(await page.locator('dialog').count(),0);
          assert.equal(await page.getByText('Texto da ficha A').count(),0);
          await abrir('B');
          await liberarRecibo();
          await modal.getByRole('heading',{name:'Aviso de B'}).waitFor();
          assert.deepEqual(confirmacoes,[['A',{id:1,versaoDeLeitura:'L-A',versaoDoConteudo:'C-A'}]]);
          assert.deepEqual(recibos(),[['a',1,'L-A']]);
          assert.deepEqual(emissoes,['A','A','B']);
          assert.equal(db.prepare('SELECT COUNT(DISTINCT hash) AS total FROM concessao_aviso').get().total,3);
          assert.ok(!(await page.evaluate(() => window.requisicoesFixture)).includes('/comms/student/read'));
          assert.ok(includes.includes('/plataforma/salta-visual/student-notices.css'));
          assert.deepEqual(errors, []);
          assert.deepEqual(blocked, []);
          console.log(engine + ' ' + width + 'px ' + path + ': acesso válido, notas e troca de aluno sem vazamento de aviso.');
        } finally { await page.close(); db.close(); }
      }
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
