// Smoke test for the iPhone gateway (relay/src/worker.js + the `--mode gateway` build).
// Needs: `npm run build:gateway`, and wrangler (WRANGLER=/path/to/wrangler or `npx wrangler`).
// Runs the Worker locally against the fake Xtream panel and drives it in an iPhone-sized page.
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startMock } from './mock-xtream.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('..', import.meta.url).pathname;
const shots = new URL('./screenshots/', import.meta.url).pathname;
await mkdir(shots, { recursive: true });

let failures = 0;
const check = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failures++; };

const mock = await startMock(8089);
function worker(port, extra = []) {
  const args = ['dev', '--config', 'relay/wrangler.jsonc', '--port', String(port), '--ip', '127.0.0.1', '--log-level', 'error',
    '--inspector-port', String(port + 1000), '--persist-to', `/tmp/ptv-wrangler-${port}`,
    '--var', 'XTREAM_SERVER:http://127.0.0.1:8089', '--var', 'XTREAM_USER:test', '--var', 'XTREAM_PASS:secret',
    '--var', 'ACCESS_PASSWORD:dogru-uzun-sifre', ...extra];
  const bin = process.env.WRANGLER || 'npx';
  const p = spawn(bin, bin === 'npx' ? ['wrangler', ...args] : args, {
    cwd: root, env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  p.stdout.on('data', (d) => (log += d));
  p.stderr.on('data', (d) => (log += d));
  p.log = () => log;
  return p;
}
async function waitUp(port) {
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/x/status`)).status === 401) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('worker did not start');
}

// Video goes to the provider's https address; locally the mock is http, so point it there.
const w1 = worker(8787, ['--var', 'XTREAM_HTTPS:http://127.0.0.1:8089']);
const w2 = worker(8788); // no https override: the mock has no https_port
const browser = await chromium.launch();
try {
  await Promise.all([waitUp(8787), waitUp(8788)]);

  // ---- the Worker itself ----
  const api = await fetch('http://127.0.0.1:8787/x/player_api.php?username=_&password=_');
  check(api.status === 401, 'API needs a session');
  const bad = await fetch('http://127.0.0.1:8787/x/login', { method: 'POST', body: JSON.stringify({ password: 'yanlis' }) });
  check(bad.status === 403, 'wrong access password is refused');
  const open = await fetch('http://127.0.0.1:8787/x/img?u=http://127.0.0.1:8089/x.png');
  check(open.status === 401, 'image relay needs a session too (not an open proxy)');
  const good = await fetch('http://127.0.0.1:8788/x/login', { method: 'POST', body: JSON.stringify({ password: 'dogru-uzun-sifre' }) });
  const cookie = (good.headers.get('set-cookie') || '').split(';')[0];
  check(good.ok && /HttpOnly/i.test(good.headers.get('set-cookie')), 'login sets an HttpOnly session cookie');
  const info = await (await fetch('http://127.0.0.1:8788/x/player_api.php?username=_&password=_', { headers: { cookie } })).text();
  check(info.includes('"auth":1') && !info.includes('secret') && !info.includes('"test"'), 'API answers with the real account but shows no user name / password');
  const st = await (await fetch('http://127.0.0.1:8788/x/status', { headers: { cookie } })).json();
  check(st.https === false, 'a provider without https is detected');
  const media = await fetch('http://127.0.0.1:8788/x/movie/_/_/5001.webm', { headers: { cookie }, redirect: 'manual' });
  check(media.status === 409, 'video is never carried by the Worker');

  // ---- the app on an iPhone-sized screen ----
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:8787/');
  await page.waitForSelector('.login-card input[type=password]');
  check((await page.locator('.login-card input').count()) === 1, 'gateway login asks only for the access password');
  await page.fill('input[type=password]', 'yanlis');
  await page.click('button[type=submit]');
  await page.waitForSelector('.error');
  check((await page.textContent('.error')).includes('hatalı'), 'wrong password shows an error');
  await page.screenshot({ path: shots + 'gateway-login.png' });
  await page.fill('input[type=password]', 'dogru-uzun-sifre');
  await page.click('button[type=submit]');
  await page.waitForSelector('.home-screen');
  check(true, 'access password opens the app');
  await page.click('[data-section=movies]');
  await page.click('.poster-card >> nth=1');
  await page.click('.detail .primary-pill');
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 0.5; }, null, { timeout: 20000 });
  check(true, 'a film plays (redirected to the provider, not through the Worker)');
  const src = await page.evaluate(() => document.querySelector('video').currentSrc);
  check(src.includes('/x/movie/_/_/'), 'the app only knows placeholder credentials (' + src.replace(/^https?:\/\/[^/]+/, '') + ')');
  await page.evaluate(() => document.querySelector('video').pause());
  await page.keyboard.press('Escape');
  await page.waitForSelector('.vod', { state: 'detached' });
  const stored = await page.evaluate(() => JSON.stringify(localStorage) + document.cookie);
  check(!stored.includes('secret') && !stored.includes('127.0.0.1:8089'), 'nothing secret is stored on the phone (cookie is HttpOnly)');
  await page.reload();
  await page.waitForSelector('.home-screen');
  check(true, 'session survives a reload');
  await page.click('[data-section=settings]');
  await page.waitForSelector('.settings-row >> text=Video');
  await page.waitForFunction(() => !document.querySelector('.settings-page')?.textContent?.includes('Kontrol ediliyor'));
  check((await page.textContent('.settings-page')).includes('doğrudan https'), 'settings show the video check');
  await page.screenshot({ path: shots + 'gateway-settings.png', fullPage: true });
  await page.click('.settings-row >> text=Çıkış yap');
  await page.click('.settings-row >> text=Emin misin');
  await page.waitForSelector('.login-card input[type=password]');
  const after = await page.evaluate(() => fetch('/x/status').then((r) => r.status));
  check(after === 401, 'logout ends the session on the Worker side');

  // A provider without https: the app says so on the home screen.
  const p2 = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await p2.goto('http://127.0.0.1:8788/');
  await p2.fill('input[type=password]', 'dogru-uzun-sifre');
  await p2.click('button[type=submit]');
  await p2.waitForSelector('.gateway-note');
  check((await p2.textContent('.gateway-note')).includes('https sunmuyor'), 'home warns when the provider has no https video');
  await p2.screenshot({ path: shots + 'gateway-no-https.png' });
  check(errors.length === 0, 'no page errors ' + errors.join(' | '));
} catch (e) {
  console.error(e);
  console.error('--- worker log ---\n' + w1.log().slice(-3000) + '\n' + w2.log().slice(-1500));
  failures++;
} finally {
  await browser.close();
  w1.kill('SIGTERM');
  w2.kill('SIGTERM');
  mock.close();
}
if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log('\nAll checks passed');
