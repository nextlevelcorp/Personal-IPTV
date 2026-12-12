// End-to-end smoke test: builds nothing, expects `dist/` to exist.
// Starts a static server for dist/ and a fake Xtream panel, then drives the
// app with Playwright using the keyboard (as a TV remote would) and touch layout.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
import { startMock } from './mock-xtream.mjs';

// Playwright comes from the project (npm i -D playwright) or a global install.
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = new URL('../dist/', import.meta.url).pathname;
const shots = new URL('./screenshots/', import.meta.url).pathname;
await mkdir(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const web = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  try {
    const body = await readFile(join(root, p === '/' ? 'index.html' : p));
    res.writeHead(200, { 'Content-Type': types[extname(p)] || 'text/html' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => web.listen(4173, '127.0.0.1', r));
const mock = await startMock(8089);

let failures = 0;
const check = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failures++; };

const browser = await chromium.launch();
try {
  // ---- TV layout, remote-style keyboard navigation ----
  const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  tv.on('pageerror', (e) => errors.push(e.message));
  await tv.goto('http://127.0.0.1:4173/?tv=1');
  await tv.waitForSelector('.login-card');
  await tv.screenshot({ path: shots + 'tv-login.png' });

  // wrong password shows a clear error
  await tv.fill('input[type=url]', '127.0.0.1:8089');
  await tv.fill('input[autocomplete=username]', 'test');
  await tv.fill('input[type=password]', 'wrong');
  await tv.click('button[type=submit]');
  await tv.waitForSelector('.error');
  check((await tv.textContent('.error')).includes('hatalı'), 'wrong password shows an error');

  await tv.fill('input[type=url]', '127.0.0.1:8089');
  await tv.fill('input[autocomplete=username]', 'test');
  await tv.fill('input[type=password]', 'secret');
  await tv.click('button[type=submit]');
  await tv.waitForSelector('.channel');
  check((await tv.locator('.category').count()) === 4, 'categories listed (all + 3)');
  check((await tv.locator('.channel').count()) === 60, 'first page of 60 channels rendered');
  check((await tv.textContent('.rail')).includes('Abonelik'), 'subscription end date shown');

  // remote: arrows move focus without touching the mouse
  await tv.mouse.move(5, 1075);
  await tv.locator('.category').first().focus();
  await tv.keyboard.press('ArrowDown');
  await tv.keyboard.press('ArrowRight');
  await tv.keyboard.press('ArrowDown');
  const focused = await tv.evaluate(() => document.activeElement?.className || '');
  check(/channel/.test(focused), 'arrow keys move focus from categories into channels (' + focused + ')');
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: shots + 'tv-home.png' });

  // open the player on a focused channel with Enter
  await tv.locator('.channel').nth(2).focus();
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('.player');
  await tv.waitForTimeout(800);
  check((await tv.textContent('.player-bar h2')).length > 0, 'player shows the channel name');
  check((await tv.textContent('.player-bar')).includes('Akşam Haberleri'), 'player shows now-playing EPG');
  const before = await tv.textContent('.now-num');
  await tv.keyboard.press('ArrowDown');
  await tv.waitForTimeout(300);
  check((await tv.textContent('.now-num')) !== before, 'down key changes channel in the player');
  await tv.screenshot({ path: shots + 'tv-player.png' });
  await tv.keyboard.press('Escape'); // hide UI
  await tv.keyboard.press('Escape'); // close player
  await tv.waitForSelector('.player', { state: 'detached' });
  check(true, 'back closes the player');
  check(errors.length === 0, 'no page errors on TV ' + errors.join(' | '));

  // credentials survive a reload (remembered on this device only)
  await tv.reload();
  await tv.waitForSelector('.channel');
  check(true, 'saved login restores the channel list after reload');

  // ---- Phone layout, demo mode ----
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await phone.goto('http://127.0.0.1:4173/');
  await phone.waitForSelector('.login-card');
  await phone.screenshot({ path: shots + 'phone-login.png' });
  await phone.click('text=Hesap olmadan demo yayınlarla dene');
  await phone.waitForSelector('.channel');
  check((await phone.locator('.channel').count()) === 4, 'demo mode lists 4 test channels');
  await phone.screenshot({ path: shots + 'phone-home.png' });
} finally {
  await browser.close();
  web.close();
  mock.close();
}
if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log('\nAll checks passed');
