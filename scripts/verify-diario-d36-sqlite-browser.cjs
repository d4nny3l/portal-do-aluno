// Local visual/behavioral proof. No code here is loaded by the Diário page in the product.
// Run: D36_BROWSER_PACKAGES=/path/to/node_modules node scripts/verify-diario-d36-sqlite-browser.cjs
// Production remains blocked on official roster authority and verified session/context integration.
// Spreadsheet processing, real auth/session, and external data are deliberately not exercised.
const assert = require('node:assert/strict');
const respostasDoRoster = require('./diario-v2/fixture-roster-real-entry.cjs');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
const packages = process.env.D36_BROWSER_PACKAGES;
const use = packages ? createRequire(resolve(packages, '..', 'package.json')) : require;
const { chromium, webkit } = use('playwright');
const basePath = '/plataforma/diario-teste.html';
const moduleRoot = '/plataforma/diario-v2/';
const sourceRoot = resolve(__dirname, '..');
const html = readFileSync(sourceRoot + basePath, 'utf-8');
function once(haystack, needle, replacement) {
  assert.equal(haystack.split(needle).length, 2, `Esperado um único ponto de inserção: ${needle}`);
  return haystack.replace(needle, replacement);
}
const signal = "document.dispatchEvent(new Event('d36-fixture-context'));";
// Inject exclusively into the loopback response, not the committed HTML. Keep legacy handlers intact.
const localHtml = [
  ['</head>', `<link rel="stylesheet" href="${moduleRoot}previa-conciliacao.css"></head>`],
  ['Cadastre uma turma para começar.</div></div></div></section>', 'Cadastre uma turma para começar.</div></div><div id="d36-fixture-host" hidden></div></div></section>'],
  ["window.scrollTo({top:0,behavior:'smooth'});}\nfunction switchEntryMode", signal + "window.scrollTo({top:0,behavior:'smooth'});}\nfunction switchEntryMode"],
  ["fillClassSelect('studentListClass');fillClassSelect('entryClass');", "fillClassSelect('studentListClass');" + signal + "fillClassSelect('entryClass');"],
  ['async function loadStudentList(){const id=', 'async function loadStudentList(){' + signal + 'const id='],
].reduce((s, [a, b]) => once(s, a, b), html);
const routes = new Set([
  basePath, '/favicon.svg', '/salta-theme.css', '/plataforma/professor-theme.css',
  '/plataforma/salta-visual/foundation.css', '/plataforma/salta-visual/diary.css',
  '/plataforma/salta-visual/SALTA-logo-oficial.svg', '/plataforma/salta-visual/icons.svg',
  '/plataforma/salta-visual/InterVariable.woff2', '/plataforma/diario-attendance.mjs', '/plataforma/diario-grade-input.mjs',
  moduleRoot + 'previa-conciliacao.css', moduleRoot + 'previa-conciliacao.mjs', moduleRoot + 'conciliacao.mjs',
]);
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method !== 'GET' || !routes.has(path)) { res.writeHead(404).end(); return; }
  const mime = { css: 'text/css', mjs: 'text/javascript', html: 'text/html', svg: 'image/svg+xml', woff2: 'font/woff2' }[path.split('.').at(-1)];
  res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
  res.end(path === basePath ? localHtml : readFileSync(sourceRoot + path));
});

async function testViewport(browser, origin, width, respostas) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  try {
    const attempted = [], errors = [];
    await context.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin === origin && routes.has(u.pathname) && route.request().method() === 'GET') return route.continue();
      // Existing spreadsheet CDN script only. No external network request is ever continued.
      if (u.href === 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js') {
        return route.fulfill({ contentType: 'text/javascript', body: '/* Fixture: nenhuma importação de planilha. */' });
      }
      attempted.push(`${route.request().method()} ${u.href}`);
      return route.abort('blockedbyclient');
    });
    await context.addInitScript(() => {
      const calls = [];
      Object.defineProperty(window, 'legacyFixtureCalls', { value: calls });
      window.fetch = async (url, init) => {
        const raw = typeof url === 'string' ? url : url?.url;
        const method = init?.method || 'GET';
        calls.push([method, raw]);
        const worker = 'https://salta-stats.dannyel-moises.workers.dev';
        let fixture;
        if (method === 'GET' && raw === worker + '/auth/session') fixture = { authenticated: true };
        if (method === 'GET' && raw === worker + '/diario/resumo') fixture = {
          turmas: [11, 22].map((id, n) => ({ id, name: 'Turma sintética ' + (n ? 'B' : 'A'), segment: 'regular', minimum: 5 })),
          totalAlunos: 0, totalRegistros: 0,
        };
        // Existing visual list remains intact; these responses are empty fixture placeholders, never D36 authority.
        if (method === 'GET' && [11,22].some(id => raw === worker + '/diario/alunos?turma=' + id)) fixture = { alunos: [] };
        if (!fixture) throw new Error('Requisição não autorizada pela fixture.');
        return Response.json(fixture);
      };
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + basePath);
    await page.waitForSelector('body.diario-auth-ready');
    await page.evaluate(async respostas => {
      const { montarPainelPrevia } = await import('/plataforma/diario-v2/previa-conciliacao.mjs');
      const host = document.getElementById('d36-fixture-host');
      const lista = document.getElementById('studentList');
      const secao = document.getElementById('section-alunos');
      const seletor = document.getElementById('studentListClass');
      if (host.previousElementSibling !== lista || !secao.contains(seletor)) throw new Error('Inserção fora da lista.');
      const painel = montarPainelPrevia(host, 'd36-fixture');
      // Private explicit read-only authority. No fetch/storage, no fallback to the legacy list.
      const pendentes = [];
      const autoridadeSintetica = escopo => new Promise(resolve => pendentes.push({ escopo, resolve }));
      window.d36Fixture = {
        pedidos: () => pendentes.map(p => p.escopo.turmaId),
        entregar: (i, erro = null) => {
          const { escopo, resolve } = pendentes[i];
          const envelope = respostas[escopo.turmaId];
          // Resposta SQL genuína da fixture; variantes inválidas exercitam a defesa do consumidor.
          resolve(erro ? { ...envelope, escopo: { ...envelope.escopo, [erro]: 'escopo-incorreto' } } : envelope);
        },
      };
      let turma;
      function sincronizar() {
        const proxima = secao.classList.contains('active') && ['11','22'].includes(seletor.value) ? seletor.value : null;
        if (proxima === turma) return;
        turma = proxima;
        host.hidden = turma === null;
        if (!turma) { painel.esquecer(); return; }
        const escopo = { contaId: 'docente-fixture', contextoSessao: 'sessao-fixture', instituicaoId: 'escola-fixture', espacoId: 'espaco-fixture', componenteId: 'matematica-fixture', turmaId: turma };
        const entregar = painel.mudarContexto(escopo);
        autoridadeSintetica(escopo).then(entregar);
      }
      document.addEventListener('d36-fixture-context', sincronizar);
      seletor.addEventListener('change', sincronizar);
      sincronizar();
    }, respostas);

    const painel = page.getByRole('region', { name: 'Prévia de conciliação' });
    const campo = painel.getByLabel('Lista oficial');
    const resultado = painel.getByRole('heading', { name: 'Resultado da conferência' });
    const seletor = page.locator('#studentListClass');
    await page.locator('[data-open-class="11"]').click();
    await page.locator('#section-turma [data-class-action="alunos"]').click();
    await page.waitForFunction(() => window.d36Fixture.pedidos().length === 1);
    await page.evaluate(() => window.d36Fixture.entregar(0));
    await campo.waitFor({ state: 'visible' });
    assert.equal(await resultado.count(), 0);
    await campo.fill('Lia Exemplo');
    assert.equal(await resultado.count(), 0);
    await campo.focus();
    await page.keyboard.press('Tab');
    assert.deepEqual(await page.evaluate(() => {
      const ativo = document.activeElement;
      const estilo = getComputedStyle(ativo);
      return [ativo.textContent, estilo.outlineWidth, estilo.borderRadius, getComputedStyle(ativo.closest('.d36-previa')).borderRadius];
    }), ['Conferir lista', '3px', '11px', '14px']);
    await page.keyboard.press('Enter');
    await resultado.waitFor();
    assert.ok((await painel.getByText('Linha 1: Correspondência sugerida', { exact: true }).count()) >= 1);
    assert.doesNotMatch(await painel.innerText(), /Rui Exemplo|0011/);
    assert.match(await painel.getByRole('status').textContent(), /Nenhum vínculo foi criado/);
    assert.equal(await painel.getByRole('button').count(), 2);
    assert.equal(await page.locator('#studentPaste').inputValue(), '');
    assert.equal(await page.locator('#importStudents').isDisabled(), true);
    assert.ok(await painel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Painel D36 sem overflow horizontal.');

    // Colagem tabulada fictícia: nunca importar pela UI da prévia nem inferir ausências
    // quando o texto colado contém linha inválida.
    await campo.fill([
      'Matrícula\tNome do Discente',
      '0005\tLia Exemplo',
      '0005\tBia Exemplo',
      '0006\tNina Exemplo',
      '0007;Formato Incorreto',
    ].join('\r\n'));
    await painel.getByRole('button', { name: 'Conferir lista' }).click();
    for (const [linha, estado] of [
      [1, 'Cabeçalho (não é estudante)'],
      [2, 'Revisão necessária'],
      [3, 'Revisão necessária'],
      [4, 'Sem correspondência; possível novo estudante'],
      [5, 'Linha inválida'],
    ]) {
      assert.equal(await painel.getByText('Linha ' + linha + ': ' + estado, { exact: true }).count(), 1);
    }
    assert.equal(await painel.getByText('Matrícula repetida na lista.', { exact: true }).count(), 2);
    assert.equal(await painel.getByText('Não foi possível avaliar os cadastros sem correspondência. Confira a lista.', { exact: true }).count(), 1);
    assert.equal(await painel.getByRole('heading', { name: 'Cadastros sem correspondência nesta lista' }).count(), 0);
    assert.match(await painel.getByRole('status').textContent(), /Nenhum vínculo foi criado/);
    assert.equal(await page.locator('#studentPaste').inputValue(), '');
    assert.equal(await page.locator('#importStudents').isDisabled(), true);
    assert.doesNotMatch(await painel.innerText(), /Rui Exemplo|0011/);

    await seletor.selectOption('22');
    assert.equal(await resultado.count(), 0);
    assert.equal(await campo.isVisible(), false);
    await seletor.selectOption('11');
    assert.deepEqual(await page.evaluate(() => window.d36Fixture.pedidos()), ['11','22','11']);
    await page.evaluate(() => window.d36Fixture.entregar(1));
    assert.equal(await campo.isVisible(), false);
    await page.locator('#section-alunos [data-open-section="turma"]').click();
    await page.locator('#section-turma [data-class-action="alunos"]').click();
    // Exact same scope on return, but the old visit's generation cannot be delivered.
    await page.evaluate(() => window.d36Fixture.entregar(2));
    assert.equal(await campo.isVisible(), false);
    await page.evaluate(() => window.d36Fixture.entregar(3));
    await campo.waitFor({ state: 'visible' });
    assert.equal(await campo.inputValue(), '');
    await seletor.selectOption('22');
    await page.locator('#section-alunos [data-open-section="turma"]').click();
    await page.evaluate(() => window.d36Fixture.entregar(4));
    assert.equal(await painel.isVisible(), false);
    await page.locator('#section-turma [data-class-action="alunos"]').click();
    for (const [i, campoIncorreto] of ['instituicaoId', 'espacoId', 'componenteId'].entries()) {
      if (i > 0) {
        await page.locator('#section-alunos [data-open-section="turma"]').click();
        await page.locator('#section-turma [data-class-action="alunos"]').click();
      }
      await page.waitForFunction(n => window.d36Fixture.pedidos().length === n, 6 + i);
      await page.evaluate(([n, chave]) => window.d36Fixture.entregar(n, chave), [5 + i, campoIncorreto]);
      assert.equal(await campo.isVisible(), false);
      assert.equal(await resultado.count(), 0);
    }
    const chamadas = await page.evaluate(() => window.legacyFixtureCalls);
    assert.ok(chamadas.length >= 4);
    assert.ok(chamadas.every(([m, u]) => m === 'GET' && /\/(auth\/session|diario\/(resumo|alunos\?turma=(11|22)))$/.test(u)));
    assert.deepEqual(attempted, []);
    assert.deepEqual(errors, []);
    console.log(`Diário real, ${width}px: Ateliê, teclado, isolamento, trânsito zero para origens externas.`);
  } finally { await context.close(); }
}

(async () => {
  const respostas = await respostasDoRoster();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const name of (process.env.D36_BROWSER_ENGINES || 'chromium').split(',')) {
      const engine = { chromium, webkit }[name];
      assert.ok(engine, 'Motor desconhecido: ' + name);
      const args = { headless: true };
      if (process.env.D36_USE_PACKAGED_CHROMIUM === '1' && name === 'chromium') {
        const bin = use('@sparticuz/chromium').default;
        Object.assign(args, { executablePath: await bin.executablePath(), args: bin.args });
      }
      const browser = await engine.launch(args);
      try { for (const width of [320, 390, 1440]) await testViewport(browser, origin, width, respostas); }
      finally { await browser.close(); }
    }
  } finally { server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
