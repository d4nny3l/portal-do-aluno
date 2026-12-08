import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pw = await import(process.env.SALTA_PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://salta-report.test';
const stats = 'https://salta-stats.dannyel-moises.workers.dev';
const report = origin + '/plataforma/estatistica-acessos.html';
const clearPath = '/admin/acessos-alunos/limpar';
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.png': 'image/png',
};
const fixture = {
  nome: 'Estudante fictícia com um nome longo para conferir a quebra de linha',
  turma: 'Turma fictícia A', student_code: 'fixture-a', accessed_at: '2026-12-01T18:22:00Z',
};

for (const engine of (process.env.SALTA_BROWSER_ENGINES || 'chromium,webkit').split(',')) {
  assert(['chromium', 'webkit'].includes(engine));
  const executablePath = process.env['SALTA_' + engine.toUpperCase() + '_BIN'];
  const browser = await pw[engine].launch(executablePath ? { executablePath } : {});
  try {
    const context = await browser.newContext({
      locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
      viewport: { width: 390, height: 844 }, serviceWorkers: 'block',
    });
    const posts = [], unexpected = [], faults = [];
    let cleared = false, allowWrite = false, readCount = 0;
    let replyToWrite;
    await context.route('**/*', async route => {
      const request = route.request();
      const { origin: host, pathname } = new URL(request.url());
      const method = request.method();
      if (host === stats) {
        const headers = { 'access-control-allow-origin': origin,
          'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type',
          'access-control-allow-methods': 'GET, POST, OPTIONS' };
        const send = (json, status = 200) => route.fulfill({ status, headers, json });
        if (pathname === clearPath && method === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (pathname === clearPath && method === 'POST') {
          posts.push(request.postDataJSON());
          if (allowWrite) {
            await new Promise(resolveWrite => { replyToWrite = resolveWrite; });
            cleared = true;
            return send({ ok: true });
          }
          return send({ error: 'Falha sintética de serviço.' }, 503);
        }
        if (method === 'GET') {
          if (pathname === '/auth/session') return send({ authenticated: true });
          if (pathname === '/admin/turmas') return send({ turmas: [fixture.turma] });
          if (pathname === '/admin/alunos') return send({ alunos: [{ nome: fixture.nome, codigo: fixture.student_code }] });
          if (pathname === '/admin/acessos-alunos') {
            readCount++;
            return send(cleared ? { acessos: [], resumo: {} } : {
              acessos: [fixture], resumo: { total: 1, acessos30Dias: 1, alunos30Dias: 1 },
            });
          }
        }
      }
      if (host === origin && method === 'GET') {
        const file = resolve(root, '.' + decodeURIComponent(pathname));
        if (file.startsWith(resolve(root) + '/') && mime[extname(file)]) {
          try { return await route.fulfill({ contentType: mime[extname(file)], body: await readFile(file) }); }
          catch { /* Unknown asset is rejected below. */ }
        }
      }
      unexpected.push([method, host, pathname]);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => faults.push(error.message));
    const button = page.getByRole('button', { name: 'Apagar histórico' });
    const rows = page.locator('#rows tr');
    await page.goto(report);
    await page.waitForFunction(() => document.querySelectorAll('#rows tr').length === 1);
    await page.evaluate(() => document.fonts.ready);

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const metrics = await page.evaluate(() => [
        document.documentElement.scrollWidth, window.innerWidth,
        ...Array.from(document.querySelectorAll('main select, main button'), x => x.getBoundingClientRect().height),
      ]);
      assert.equal(metrics[0], metrics[1], engine + ': sem rolagem horizontal em ' + width);
      assert(metrics.slice(2).every(height => height >= 44), engine + ': alvos de toque');
    }
    assert.equal(posts.length, 0, 'abrir e redimensionar não grava');
    await page.setViewportSize({ width: 390, height: 844 });
    const confirmAs = async answer => {
      const dialogPromise = page.waitForEvent('dialog').then(async dialog => {
        const result = { text: dialog.message(), type: dialog.type() };
        await dialog[answer]();
        return result;
      });
      const [dialog] = await Promise.all([dialogPromise, button.click()]);
      assert.equal(dialog.type, 'confirm');
      assert.match(dialog.text, /todo o histórico.*não pode ser desfeita/);
    };

    await confirmAs('dismiss');
    assert.equal(posts.length, 0, 'cancelar não grava');
    assert.equal(await rows.count(), 1);

    await confirmAs('accept');
    await page.getByText('Falha sintética de serviço.').waitFor();
    assert.equal(await button.isEnabled(), true);
    assert.equal(await rows.count(), 1, 'falha não apaga o histórico da tela');
    assert.equal(readCount, 1, 'falha não dispara recarga otimista');

    allowWrite = true;
    try {
      await confirmAs('accept');
      await page.waitForFunction(() => document.querySelector('#clearHistory').disabled);
      assert.equal(await rows.count(), 1, 'aguarda resposta sem apagar da tela');
      for (let i = 0; i < 100 && !replyToWrite; i++) await new Promise(resolveWait => setTimeout(resolveWait, 20));
      assert.equal(typeof replyToWrite, 'function', 'requisição de confirmação chegou ao serviço fictício');
      assert.deepEqual(posts, [
        { confirm: 'apagar-historico' },
        { confirm: 'apagar-historico' },
      ], 'somente as duas confirmações explícitas enviaram POST');
      assert.equal(readCount, 1, 'não consulta o novo estado antes do recibo');
    } finally {
      replyToWrite?.();
    }
    await page.getByText('Nenhuma consulta encontrada.').waitFor();
    assert.equal(await rows.count(), 0);
    assert.equal(readCount, 2);
    assert.equal(await button.isEnabled(), true);
    assert.deepEqual(await page.locator('.summary strong').allInnerTexts(), ['0', '0', '0']);
    assert.deepEqual(unexpected, [], 'nenhuma requisição real ou não prevista');
    assert.deepEqual(faults, []);
    console.log(engine + ': 4 larguras; cancelar, falhar e confirmar sem rede real');
  } finally {
    await browser.close();
  }
}
