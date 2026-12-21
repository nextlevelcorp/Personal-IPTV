// Smoke test for the own-server gateway (server/server.mjs, MEDIA_PROXY=1).
// Needs `npm run build:gateway`. Runs against the fake Xtream panel; no real provider is contacted.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { startMock } from './mock-xtream.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('..', import.meta.url).pathname;

let failures = 0;
const check = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failures++; };

const mock = await startMock(8091);
const BASE = 'http://127.0.0.1:8092';
const srv = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: '8092', XTREAM_SERVER: 'http://127.0.0.1:8091', XTREAM_USER: 'test', XTREAM_PASS: 'secret',
    ACCESS_PASSWORD: 'dogru-uzun-sifre', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' },
});
let log = '';
srv.stdout.on('data', (d) => (log += d));
srv.stderr.on('data', (d) => (log += d));

const browser = await chromium.launch();
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(BASE + '/x/status')).status === 401) break; } catch { /* not yet */ }
    if (i > 40) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 250));
  }
  check((await fetch(BASE + '/x/live/_/_/1.m3u8')).status === 401, 'video needs a session');
  check((await fetch(BASE + '/x/seg?t=abc')).status === 401, 'segments need a session');
  const icon = await fetch(BASE + '/apple-touch-icon.png');
  check(icon.ok && icon.headers.get('content-type') === 'image/png', 'home screen icon is served');

  const login = await fetch(BASE + '/x/login', { method: 'POST', body: JSON.stringify({ password: 'dogru-uzun-sifre' }), headers: { 'Content-Type': 'application/json' } });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  check(login.ok && /HttpOnly/i.test(login.headers.get('set-cookie') || ''), 'login sets an HttpOnly cookie');
  const H = { headers: { cookie } };
  const st = await (await fetch(BASE + '/x/status', H)).json();
  check(st.https === true && st.relay === true, 'status says video works (carried by the server)');

  const pl = await fetch(BASE + '/x/live/_/_/1.m3u8', H);
  const text = await pl.text();
  check(pl.ok && /mpegurl/i.test(pl.headers.get('content-type') || ''), 'live playlist comes back as HLS');
  check(!/secret|127\.0\.0\.1|test\//.test(text), 'playlist shows no provider address, user, password or token');
  const segs = text.split('\n').filter((l) => l.startsWith('/x/seg?t='));
  const key = /URI="([^"]+)"/.exec(text)?.[1] || '';
  check(segs.length === 2 && key.startsWith('/x/seg?t='), 'segments and key point at /x/seg');
  const s1 = await (await fetch(BASE + segs[0], H)).text();
  const s2 = await (await fetch(BASE + segs[1], H)).text();
  const k = await (await fetch(BASE + key, H)).text();
  check(s1 === 'SEGMENT:/hls/1/seg1.ts' && s2 === 'SEGMENT:/hls/abs/seg2.ts' && k === 'SEGMENT:/hls/1/key.bin', 'segments are fetched through the server (relative and absolute)');
  const t = segs[0].slice('/x/seg?t='.length);
  const tampered = t.slice(0, -2) + (t.endsWith('A') ? 'BB' : 'AA');
  check((await fetch(BASE + '/x/seg?t=' + tampered, H)).status === 403, 'a changed token is refused (not an open proxy)');
  const forged = Buffer.from('http://example.com/').toString('base64url');
  check((await fetch(BASE + '/x/seg?t=' + forged, H)).status === 403, 'a made-up address is refused');

  const part = await fetch(BASE + '/x/movie/_/_/5001.webm', { headers: { cookie, Range: 'bytes=0-99' } });
  check(part.status === 206 && part.headers.get('content-range')?.startsWith('bytes 0-99/') && (await part.arrayBuffer()).byteLength === 100, 'films support seeking (Range)');

  // The app on an iPhone-sized screen: a film plays through the server.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/');
  await page.fill('input[type=password]', 'dogru-uzun-sifre');
  await page.click('button[type=submit]');
  await page.waitForSelector('.home-screen');
  check((await page.locator('.gateway-note').count()) === 0, 'no "provider has no https" warning');
  await page.click('[data-section=movies]');
  await page.click('.poster-card >> nth=1');
  await page.click('.detail .primary-pill');
  await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 0.5; }, null, { timeout: 20000 });
  check(true, 'a film plays through the server');
  const src = await page.evaluate(() => document.querySelector('video').currentSrc);
  check(src.startsWith(BASE + '/x/movie/_/_/'), 'the phone only sees the server address with placeholders');
  check(errors.length === 0, 'no page errors ' + errors.join(' | '));
} catch (e) {
  console.error(e);
  console.error('--- server log ---\n' + log.slice(-2000));
  failures++;
} finally {
  await browser.close();
  srv.kill();
  mock.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
