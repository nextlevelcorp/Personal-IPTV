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

// SMOKE_DIST=dist-tv tests the TV build; SMOKE_LEGACY=1 removes the browser APIs
// that LG webOS 4.x (Chromium 53) lacks, so the polyfills and fallbacks are exercised.
const root = new URL(`../${process.env.SMOKE_DIST || 'dist'}/`, import.meta.url).pathname;
const legacy = process.env.SMOKE_LEGACY === '1';
const stripModernApis = () => {
  for (const k of ['PointerEvent', 'AbortController', 'queueMicrotask', 'structuredClone', 'ResizeObserver']) delete window[k];
  for (const k of ['fromEntries', 'values', 'entries']) delete Object[k];
  for (const k of ['flat', 'flatMap', 'at']) delete Array.prototype[k];
  for (const k of ['padStart', 'padEnd', 'replaceAll']) delete String.prototype[k];
  delete Promise.allSettled;
  delete Promise.prototype.finally;
};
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
if (legacy) console.log('(legacy mode: Chromium 53 APIs only)');
const newPage = async (opts) => {
  const page = await browser.newPage(opts);
  if (legacy) await page.addInitScript(stripModernApis);
  return page;
};
try {
  // ---- TV layout, remote-style keyboard navigation ----
  const tv = await newPage({ viewport: { width: 1920, height: 1080 } });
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

  // a panel whose API answers empty falls back to its M3U list
  {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await p.goto('http://127.0.0.1:4173/?tv=1');
    await p.waitForSelector('.login-card');
    check((await p.textContent('.login-card')).includes('Sürüm '), 'login screen shows the version');
    await p.fill('input[type=url]', '127.0.0.1:8089');
    await p.fill('input[autocomplete=username]', 'm3uonly');
    await p.fill('input[type=password]', 'secret');
    await p.click('button[type=submit]');
    await p.waitForSelector('.home-screen, .error', { timeout: 20000 });
    check(await p.isVisible('.home-screen'), 'empty API answer falls back to the M3U list');
    await p.close();
    const q = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await q.goto('http://127.0.0.1:4173/?tv=1');
    await q.waitForSelector('.login-card');
    await q.click('[role=tab] >> text=M3U');
    await q.fill('input[type=url]', 'http://127.0.0.1:8089/get.php?username=m3uonly&password=secret&type=m3u_plus');
    await q.click('button[type=submit]');
    await q.waitForSelector('.home-screen, .error', { timeout: 20000 });
    check(await q.isVisible('.home-screen'), 'an M3U link of such a panel opens as a plain list');
    await q.close();
  }

  await tv.fill('input[type=url]', '127.0.0.1:8089');
  await tv.fill('input[autocomplete=username]', 'test');
  await tv.fill('input[type=password]', 'secret');
  await tv.check('input[name=remember]'); // TV only, opt-in
  await tv.click('button[type=submit]');
  // Opens on the home screen with the main menu
  await tv.waitForSelector('.home-screen');
  check((await tv.locator('.navbar .nav-tab').count()) === 6, 'main menu has 6 sections');
  await tv.waitForSelector('.shelf >> text=Yeni eklenen filmler');
  check(await tv.isVisible('.welcome'), 'first start shows the welcome card');
  check((await tv.textContent('.navbar-clock')).includes(':'), 'menu shows the clock');
  await tv.screenshot({ path: shots + 'tv-home-screen.png' });
  await tv.click('[data-section=live]');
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

  // Red key adds the focused channel to favourites
  const red = (sel) => tv.evaluate((s) => {
    const el = s ? document.querySelector(s) : document.activeElement;
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { get: () => 403 });
    el.dispatchEvent(e);
  }, sel);
  await tv.locator('.channel').nth(1).focus();
  await red();
  await tv.waitForSelector('.channel .fav-mark');
  check(await tv.isVisible('.category >> text=Favoriler'), 'red key adds a favourite channel and a Favoriler category');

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
  // the mock panel has no live HLS: the error card must say so and offer actions
  await tv.waitForSelector('.player-error .pill');
  const liveErr = await tv.textContent('.player-error');
  check(/bulunamadı|bağlanılamıyor|oynatılamıyor/.test(liveErr), 'live error card explains the problem (' + liveErr + ')');
  check(!(await tv.textContent('.player')).includes('Hız'), 'live player shows no speed control');
  // digits jump to a channel number
  await tv.keyboard.press('7');
  await tv.waitForSelector('.number-entry');
  await tv.waitForFunction(() => document.querySelector('.now-num')?.textContent === '7', null, { timeout: 4000 });
  check(true, 'number keys switch to channel 7');
  // mini EPG with archive entries, open a past programme (catch-up)
  await tv.click('.controls .pill >> text=Yayın akışı');
  await tv.waitForSelector('.mini-guide .badge.archive');
  check((await tv.locator('.mini-guide .guide-item').count()) >= 8, 'mini EPG lists the day\'s programmes');
  await tv.screenshot({ path: shots + 'tv-mini-epg.png' });
  await tv.locator('.guide-item:has(.badge.archive)').last().click();
  await tv.waitForSelector('.player.catchup');
  await tv.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 0.5; }, null, { timeout: 15000 });
  check((await tv.textContent('.top-title')).includes('Arşiv'), 'catch-up plays a past programme (HLS 404 → TS fallback)');
  check((await tv.textContent('.timeline')).includes(':'), 'catch-up timeline shows clock times');
  await tv.screenshot({ path: shots + 'tv-catchup.png' });
  await tv.click('.live-pill');
  await tv.waitForSelector('.player.live');
  check(true, '"Canlıya geç" returns to the live channel');
  check((await tv.locator('.player-top [aria-label="Menüye dön"]').count()) === 1, 'live player has a back-to-menu button');
  await tv.keyboard.press('Escape'); // error state: back closes the player
  await tv.waitForSelector('.player', { state: 'detached' });
  check(true, 'back closes the player');
  // back again: from a section to the home screen, which now lists the channels
  await tv.keyboard.press('Escape');
  await tv.waitForSelector('.home-screen');
  await tv.waitForSelector('.shelf >> text=Son izlenen kanallar');
  check(await tv.isVisible('.shelf >> text=Favori kanallar'), 'home lists favourite and recently watched channels');
  await tv.screenshot({ path: shots + 'tv-home-personal.png' });
  check(errors.length === 0, 'no page errors on TV ' + errors.join(' | '));

  // credentials survive a reload (remembered on this device only)
  await tv.reload();
  await tv.waitForSelector('.home-screen .channel-tile');
  check(true, 'saved login restores the home screen after reload');

  // ---- Movies: browse, detail, player, resume ----
  await tv.click('[data-section=movies]');
  await tv.waitForSelector('.poster-card');
  check((await tv.locator('.poster-card').count()) === 30, 'movies grid lists 30 films');
  await tv.locator('.poster-card').first().focus();
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: shots + 'tv-movies.png' });
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('.detail .primary-pill');
  await tv.waitForSelector('.detail-plot');
  check((await tv.textContent('.detail')).includes('Test Yönetmen'), 'movie detail shows director and plot');
  await tv.screenshot({ path: shots + 'tv-movie-detail.png' });
  await tv.click('.detail .primary-pill');
  await tv.waitForSelector('.vod');
  await tv.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 1; }, null, { timeout: 15000 });
  check(true, 'movie starts playing');
  const t0 = await tv.evaluate(() => document.querySelector('video').currentTime);
  await tv.keyboard.press('Escape'); // hide controls
  await tv.waitForTimeout(400);
  await tv.keyboard.press('ArrowRight'); // controls hidden: right = +10 s
  await tv.keyboard.press('ArrowRight');
  check(await tv.isVisible('.scrubber .bubble'), 'seek preview bubble shows the target time');
  await tv.waitForTimeout(1000); // presses are collected for 600 ms, then applied once
  const t1 = await tv.evaluate(() => document.querySelector('video').currentTime);
  check(t1 - t0 >= 18, `right key skips forward 2x10 s (${t0.toFixed(1)} -> ${t1.toFixed(1)})`);
  await tv.keyboard.press('Escape'); // hide controls again
  await tv.waitForTimeout(400);
  await tv.keyboard.press('ArrowDown'); // show controls, focus play button
  await tv.waitForTimeout(200);
  check(await tv.evaluate(() => document.activeElement?.classList.contains('ctl-main')), 'down shows controls and focuses play');
  await tv.click('.vod-controls .pill >> nth=0'); // speed
  await tv.waitForSelector('.menu');
  await tv.click('.menu-item >> text=1.5x');
  check(await tv.evaluate(() => document.querySelector('video').playbackRate === 1.5), 'speed menu sets 1.5x');
  await tv.waitForTimeout(500);
  await tv.screenshot({ path: shots + 'tv-vod-player.png' });
  await tv.evaluate(() => document.querySelector('video').pause());
  await tv.keyboard.press('Escape'); // paused: back closes the player
  await tv.waitForSelector('.vod', { state: 'detached' });
  await tv.waitForSelector('.detail .primary-pill');
  check((await tv.textContent('.detail .primary-pill')).startsWith('Devam et'), 'detail offers "Devam et" after watching');
  await tv.click('.detail .primary-pill');
  await tv.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 15; }, null, { timeout: 15000 });
  check(true, 'resume starts from the saved position');
  await tv.evaluate(() => document.querySelector('video').pause());
  await tv.keyboard.press('Escape');
  await tv.waitForSelector('.vod', { state: 'detached' });
  await tv.keyboard.press('Escape'); // close detail
  await tv.waitForSelector('.detail', { state: 'detached' });
  await tv.waitForSelector('text=İzlemeye devam et');
  check(true, 'continue-watching category appears');

  // ---- Series: seasons, episodes, up-next ----
  await tv.click('[data-section=series]');
  await tv.waitForSelector('.poster-card');
  await tv.click('.poster-card');
  await tv.waitForSelector('.episode');
  check((await tv.locator('.season-tabs button').count()) === 2, 'series shows 2 seasons');
  check((await tv.locator('.episode').count()) === 3, 'season 1 lists 3 episodes');
  await tv.screenshot({ path: shots + 'tv-series.png' });
  await tv.click('.episode >> nth=1');
  await tv.waitForSelector('.vod');
  await tv.waitForFunction(() => { const v = document.querySelector('video'); return v && v.duration > 0 && v.currentTime > 0.5; }, null, { timeout: 15000 });
  await tv.evaluate(() => { const v = document.querySelector('video'); v.currentTime = v.duration - 12; });
  await tv.waitForSelector('.up-next', { timeout: 8000 });
  check((await tv.textContent('.up-next')).includes('3. Bölüm'), 'up-next card offers episode 3');
  await tv.screenshot({ path: shots + 'tv-up-next.png' });
  await tv.click('.up-next .pill.solid');
  await tv.waitForFunction(() => document.querySelector('.top-title p')?.textContent?.includes('3. Bölüm'));
  await tv.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 0.5; }, null, { timeout: 15000 });
  check(true, 'next episode starts');
  await tv.evaluate(() => document.querySelector('video').pause());
  await tv.keyboard.press('Escape');
  await tv.waitForSelector('.vod', { state: 'detached' });
  await tv.keyboard.press('Escape'); // close the series page
  await tv.waitForSelector('.detail', { state: 'detached' });

  // ---- Favourite film, continue watching from home ----
  await tv.click('[data-section=movies]');
  await tv.click('.poster-card >> nth=3');
  await tv.click('.detail .fav-pill');
  await tv.waitForSelector('.detail .fav-pill.on');
  await tv.keyboard.press('Escape');
  await tv.waitForSelector('.poster-card .poster-fav');
  check(true, 'a film can be added to favourites from its page');
  await tv.click('[data-section=home]');
  await tv.waitForSelector('.shelf >> text=İzlemeye devam et');
  check(await tv.isVisible('.shelf >> text=Favori filmler'), 'home shows continue watching and favourite films');
  await tv.screenshot({ path: shots + 'tv-home-full.png' });
  await tv.click('.resume-card >> nth=0');
  await tv.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 0.5; }, null, { timeout: 15000 });
  check(true, 'continue watching starts playback from home');
  await tv.evaluate(() => document.querySelector('video').pause());
  await tv.keyboard.press('Escape');
  await tv.waitForSelector('.vod', { state: 'detached' });

  // ---- Remove from continue watching with the remote ----
  await tv.waitForSelector('.resume-card');
  const cardCount = await tv.locator(".resume-card").count();
  await tv.focus('.resume-card >> nth=0');
  await tv.keyboard.press('ArrowUp');
  check(await tv.evaluate(() => document.activeElement.textContent === 'Düzenle'), 'arrow up from a card reaches the edit button');
  await tv.keyboard.press('Enter');
  await tv.keyboard.press('ArrowDown');
  await tv.screenshot({ path: shots + 'tv-home-edit.png' });
  check(await tv.evaluate(() => document.activeElement.classList.contains('resume-card')), 'arrow down returns to the cards');
  await tv.keyboard.press('Enter');
  await tv.waitForFunction((n) => document.querySelectorAll(".resume-card").length === n - 1, cardCount);
  check(!(await tv.$('.vod')), 'in edit mode a card is removed instead of played');
  if (cardCount > 1) {
    await tv.click('.shelf-tool >> text=Tümünü sil');
    await tv.click('.shelf-tool >> text=Hepsini sil');
  }
  await tv.waitForSelector('.resume-card', { state: 'detached' });
  check(true, 'continue watching can be emptied');

  // ---- Search ----
  await tv.click('[data-section=search]');
  await tv.fill('.search-box input', 'cocuk');
  await tv.waitForSelector('.search-group >> text=Kanallar');
  check((await tv.textContent('.search-channels')).includes('Çocuk Dünyası'), 'search finds "Çocuk" when typing "cocuk"');
  await tv.fill('.search-box input', 'ornek');
  await tv.waitForSelector('.search-group >> text=Diziler');
  check(true, 'search finds series');
  await tv.screenshot({ path: shots + 'tv-search.png' });

  // ---- Settings ----
  await tv.click('[data-section=settings]');
  await tv.waitForSelector('.settings-page');
  const st = await tv.textContent('.settings-page');
  check(!st.includes('127.0.0.1') && !st.includes('secret') && st.includes('te•••'), 'settings mask server and user name');
  await tv.click('.settings-row >> text=Sonraki bölümü otomatik oynat');
  check((await tv.getAttribute('[role=switch]', 'aria-checked')) === 'false', 'autoplay switch toggles');
  await tv.click('.choice button >> text=15 sn');
  check(await tv.evaluate(() => JSON.parse(localStorage.getItem('ptv.prefs.v1')).seekInterval === 15), 'seek interval saved');
  await tv.click('.settings-row >> text=PIN belirle');
  for (const k of '1234') await tv.keyboard.press(k);
  await tv.waitForSelector('.pin-sheet >> text=tekrar');
  for (const k of '1234') await tv.keyboard.press(k);
  await tv.waitForSelector('.pin-sheet', { state: 'detached' });
  check(await tv.isVisible('.settings-row >> text=Kilitli'), 'parental PIN can be set with number keys');
  check(!(await tv.evaluate(() => localStorage.getItem('ptv.parental.v1'))).includes('1234'), 'PIN is not stored in clear text');
  await tv.screenshot({ path: shots + 'tv-settings.png' });
  check(errors.length === 0, 'no page errors in movies/series/home/search/settings ' + errors.join(' | '));

  // ---- Phone: touch controls in the player (Utku's iPhone report) ----
  // Skipped in legacy mode: webOS 4.x TVs have no touch screen.
  if (!legacy) {
  const touch = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await touch.goto('http://127.0.0.1:4173/');
  await touch.waitForSelector('.login-card');
  await touch.fill('input[type=url]', '127.0.0.1:8089');
  await touch.fill('input[autocomplete=username]', 'test');
  await touch.fill('input[type=password]', 'secret');
  await touch.tap('button[type=submit]');
  await touch.waitForSelector('.home-screen');
  await touch.tap('[data-section=movies]');
  await touch.waitForSelector('.poster-card');
  await touch.tap('.poster-card >> nth=1');
  await touch.waitForSelector('.detail .primary-pill');
  await touch.tap('.detail .primary-pill');
  await touch.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 0.5; }, null, { timeout: 15000 });
  await touch.waitForFunction(() => !document.querySelector('.player-ui.show-ui'), null, { timeout: 8000 }); // auto-hide
  await touch.tap('.gesture-layer', { position: { x: 195, y: 300 } });
  await touch.waitForTimeout(700);
  check(await touch.isVisible('.player-ui.show-ui'), 'a tap on the video shows the controls and they stay');
  await touch.tap('.vod-controls .pill >> text=Hız');
  await touch.waitForSelector('.menu', { timeout: 3000 });
  check(true, 'controls can be tapped on the phone (speed menu opens)');
  await touch.tap('.menu-item >> text=1.25x');
  await touch.waitForTimeout(300);
  check(await touch.isVisible('.player-ui.show-ui'), 'controls are still there after using a menu');
  await touch.tap('.gesture-layer', { position: { x: 195, y: 300 } });
  await touch.waitForTimeout(700);
  check(!(await touch.isVisible('.player-ui.show-ui')), 'a second tap on the video hides the controls');
  await touch.screenshot({ path: shots + 'phone-vod-player.png' });
  check(errors.length === 0, 'no page errors on phone player ' + errors.join(' | '));
  }

  // ---- Phone layout, demo mode ----
  const phone = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await phone.goto('http://127.0.0.1:4173/');
  await phone.waitForSelector('.login-card');
  check((await phone.locator('input[name=remember]').count()) === 0, 'phone never offers to store credentials');
  await phone.screenshot({ path: shots + 'phone-login.png' });
  await phone.click('text=Hesap olmadan demo yayınlarla dene');
  await phone.waitForSelector('.home-screen');
  const bar = await phone.locator('.navbar').boundingBox();
  check(bar && bar.y + bar.height >= 840, 'phone shows the tab bar at the bottom');
  await phone.screenshot({ path: shots + 'phone-home-screen.png' });
  await phone.click('[data-section=live]');
  await phone.waitForSelector('.channel');
  check((await phone.locator('.channel').count()) === 4, 'demo mode lists 4 test channels');
  await phone.click('.star-btn >> nth=0');
  await phone.waitForSelector('.star-btn.on');
  check(true, 'phone: star button adds a favourite');
  await phone.screenshot({ path: shots + 'phone-home.png' });
  await phone.click('[data-section=settings]');
  await phone.waitForSelector('.settings-page');
  await phone.screenshot({ path: shots + 'phone-settings.png', fullPage: true });
  await phone.click('[data-section=movies]');
  await phone.waitForSelector('.poster-card');
  check((await phone.locator('.poster-card').count()) === 3, 'demo mode lists 3 test films');
  await phone.screenshot({ path: shots + 'phone-movies.png' });
  await phone.click('.poster-card >> nth=0');
  await phone.waitForSelector('.detail .primary-pill');
  await phone.screenshot({ path: shots + 'phone-detail.png' });
} finally {
  await browser.close();
  web.close();
  mock.close();
}
if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log('\nAll checks passed');
