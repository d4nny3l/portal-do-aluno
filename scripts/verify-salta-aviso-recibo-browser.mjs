import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { chromium, webkit } = await import(process.env.SALTA_PLAYWRIGHT_MODULE || 'playwright');

const origin = 'http://salta.test';
const pages = ['index.html', 'preview-aluno.html'];
const invalid = [
  { status: 200, json: { ok: true, marked: 0 } },
  { status: 200, json: { ok: true } },
  { status: 200, json: { ok: true, marked: '1' } },
  { status: 200, json: { ok: false, marked: 1 } },
  { status: 503, json: { error: 'Falha simulada.' } },
];
const fixture = { id: 31, scope: 'global', title: 'Aviso de teste',
  body: 'Comunicado fictício.', created_at: '2026-11-28T12:00:00Z', is_read: 0 };
const student = { nome: 'Aluno Sintético', turma: 'TURMA-TESTE', bimestre1_media: 7 };

for (const [engine, width] of [[chromium, 1440], [webkit, 390]]) {
  const browser = await engine.launch(process.env['SALTA_' + engine.name().toUpperCase()] ? { executablePath: process.env['SALTA_' + engine.name().toUpperCase()] } : {});
  try {
    for (const filename of pages) {
      const html = await readFile(filename, 'utf8');
      const context = await browser.newContext({ viewport: { width, height: 900 },
        serviceWorkers: 'block', reducedMotion: 'reduce' });
      try {
        const calls = [], writes = [];
        await context.route('**/*', async route => {
          const request = route.request(), u = new URL(request.url());
          if (u.origin === origin && u.pathname === '/' + filename)
            return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
          if (u.hostname === 'challenges.cloudflare.com')
            return route.fulfill({ contentType: 'application/javascript',
              body: 'window.turnstile={render:(s,o)=>{window.__ts=o;return 1},execute:()=>window.__ts.callback("synthetic-token"),reset:()=>{}}' });
          if (u.hostname !== 'salta-stats.dannyel-moises.workers.dev') return route.abort();
          const headers = { 'access-control-allow-origin': origin,
            'access-control-allow-methods': 'GET,POST,OPTIONS',
            'access-control-allow-headers': 'content-type' };
          if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
          calls.push(u.pathname);
          switch (u.pathname) {
            case '/public/student-lookup':
              assert.equal(request.postDataJSON().turnstileToken, 'synthetic-token');
              return route.fulfill({ headers, json: student });
            case '/public/grade-rule':
              return route.fulfill({ headers, json: {} });
            case '/comms/student':
              return route.fulfill({ headers, json: { announcements: [fixture] } });
            case '/comms/student/read': {
              writes.push(request.postDataJSON());
              const response = invalid[writes.length - 1] ?? { json: { ok: true, marked: 1 } };
              return route.fulfill({ headers, ...response });
            }
            default:
              return route.abort();
          }
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        await page.goto(origin + '/' + filename);
        await page.locator('#studentCode').fill('TESTE01');
        await page.locator('#lookupButton').click();
        await page.getByRole('button', { name: 'Marcar como lido', exact: true }).waitFor();
        assert.equal(writes.length, 0, 'Abrir a ficha não grava leitura');
        assert.deepEqual(calls, ['/public/student-lookup', '/public/grade-rule', '/comms/student']);
        const readButton = page.locator('.notice-read');
        for (let i = 0; i < invalid.length; i++) {
          await readButton.click();
          await page.waitForFunction(() => ['Tentar novamente', 'Lido ✓'].includes(document.querySelector('.notice-read')?.textContent));
          assert.equal(await readButton.textContent(), 'Tentar novamente', 'Uma resposta sem recibo unitário não pode marcar o aviso como lido');
          assert.equal(await page.locator('#noticeUnreadCount').textContent(), '1');
          assert.equal(await page.locator('#noticeUnreadCountTop').textContent(), '1');
          assert.equal(await page.locator('.notice-state').textContent(), 'Ainda não lido');
          assert.ok((await page.locator('#noticeStatus').textContent()).trim());
        }
        await readButton.click();
        await page.getByRole('button', { name: 'Lido ✓', exact: true }).waitFor();
        assert.ok(await readButton.isDisabled());
        assert.equal(await page.locator('#noticeUnreadCount').textContent(), '0');
        assert.equal(await page.locator('#noticeUnreadCountTop').textContent(), '0');
        assert.equal(await page.locator('#noticeStatus').textContent(), '');
        assert.equal(writes.length, invalid.length + 1);
        for (const body of writes) assert.deepEqual(body, { codigo: 'TESTE01', announcement_ids: [31] });
        console.log(engine.name(), width, filename, 'sem confirmação automática; 5 falhas preservam pendência; recibo unitário confirma');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
