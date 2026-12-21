// Personal TV – your own private gateway on Cloudflare Workers (docs/KURULUM-IPHONE.md).
//
// What it does
// - Serves the app over https (static files in ../dist-gateway).
// - /x/* answers only after the access password was given (signed, HttpOnly cookie).
// - Talks to ONE provider only, from the secrets below. It is not an open proxy.
// - The provider user name / password never reach the phone: the app uses "_" as
//   placeholders and this Worker puts the real ones in.
// - Video is NOT carried by Cloudflare (their free plan does not allow video):
//   /x/live|movie|series|timeshift/... answer with a redirect to the provider's own
//   https address, so the phone plays straight from the provider.
//
// Secrets (Cloudflare dashboard > your Worker > Settings > Variables and Secrets, type "Secret"):
//   XTREAM_SERVER    e.g. http://provider.example.com  (the address you use on the TV)
//   XTREAM_USER      provider user name
//   XTREAM_PASS      provider password
//   ACCESS_PASSWORD  the password you will type on the iPhone (long, not used anywhere else)
// Optional:
//   XTREAM_HTTPS     https address for video if the provider gives one different from server_info
//   MEDIA_PROXY=1    ONLY on your own server (server/, docs/KURULUM-IPHONE-SUNUCU.md): video is carried
//                    by this code too, for providers without https. Never set it on Cloudflare.

const COOKIE = 'ptv_s';
const SESSION_DAYS = 30;
const MEDIA = /^\/x\/(live|movie|series|timeshift)\/_\/_\/(.+)$/;
const enc = new TextEncoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/x/')) return env.ASSETS.fetch(request);
    try {
      const missing = ['XTREAM_SERVER', 'XTREAM_USER', 'XTREAM_PASS', 'ACCESS_PASSWORD'].filter((k) => !env[k]);
      if (missing.length) return json({ error: 'Aktarıcı ayarları eksik: ' + missing.join(', ') }, 500);
      return await route(request, env, url);
    } catch {
      // Never echo upstream errors: they could contain the provider address.
      return json({ error: 'Aktarıcı sağlayıcıya ulaşamadı' }, 502);
    }
  },
};

async function route(request, env, url) {
  const p = url.pathname;
  if (p === '/x/login' && request.method === 'POST') return login(request, env);
  if (p === '/x/logout' && request.method === 'POST') return json({ ok: true }, 200, clearCookie());

  if (!(await hasSession(request, env))) return json({ error: 'Oturum yok' }, 401);

  if (p === '/x/player_api.php' && request.method === 'GET') return playerApi(env, url);
  if (p === '/x/status') return status(env);
  if (mediaProxy(env)) {
    if (p === '/x/probe') return json({ ok: true });
    if (p === '/x/seg' && request.method === 'GET') return segment(request, env, url);
  }
  if (p === '/x/probe') {
    const base = await httpsBase(env);
    if (!base) return json({ https: false }, 404);
    return redirect(`${base}/player_api.php?username=${q(env.XTREAM_USER)}&password=${q(env.XTREAM_PASS)}`);
  }
  if (p === '/x/img') return image(url);
  const m = MEDIA.exec(p);
  if (m && request.method === 'GET' && mediaProxy(env)) {
    return relayMedia(request, env, `${server(env)}/${m[1]}/${q(env.XTREAM_USER)}/${q(env.XTREAM_PASS)}/${m[2]}${url.search}`);
  }
  if (m && request.method === 'GET') {
    const base = await httpsBase(env);
    if (!base) return json({ error: 'Sağlayıcı video için https sunmuyor' }, 409);
    return redirect(`${base}/${m[1]}/${q(env.XTREAM_USER)}/${q(env.XTREAM_PASS)}/${m[2]}${url.search}`);
  }
  return json({ error: 'Bulunamadı' }, 404);
}

// ---------------------------------------------------------------- session

async function key(env) {
  // Changing either password logs every device out.
  return crypto.subtle.importKey('raw', enc.encode('ptv-session:' + env.ACCESS_PASSWORD + ':' + env.XTREAM_PASS),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

async function sign(env, text) {
  return hex(await crypto.subtle.sign('HMAC', await key(env), enc.encode(text)));
}

/** Compares two strings in constant time (via HMAC, so lengths do not leak either). */
async function same(env, a, b) {
  const [x, y] = await Promise.all([sign(env, 'cmp:' + a), sign(env, 'cmp:' + b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

async function login(request, env) {
  let password = '';
  try {
    password = String((await request.json()).password || '');
  } catch {
    /* empty */
  }
  if (!(await same(env, password, env.ACCESS_PASSWORD))) {
    await new Promise((r) => setTimeout(r, 1500)); // slows down guessing
    return json({ error: 'Erişim şifresi hatalı' }, 403);
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const token = exp + '.' + (await sign(env, 'session:' + exp));
  return json({ ok: true }, 200, {
    'Set-Cookie': `${COOKIE}=${token}; Path=/x; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`,
  });
}

async function hasSession(request, env) {
  const m = /(?:^|;\s*)ptv_s=(\d+)\.([0-9a-f]{64})/.exec(request.headers.get('Cookie') || '');
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  return same(env, m[2], await sign(env, 'session:' + m[1]));
}

const clearCookie = () => ({ 'Set-Cookie': `${COOKIE}=; Path=/x; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });

// ---------------------------------------------------------------- provider

const q = encodeURIComponent;
const server = (env) => env.XTREAM_SERVER.trim().replace(/\/+$/, '');

async function upstream(env, params) {
  const u = new URL(server(env) + '/player_api.php');
  for (const [k, v] of params) if (k !== 'username' && k !== 'password') u.searchParams.append(k, v);
  u.searchParams.set('username', env.XTREAM_USER);
  u.searchParams.set('password', env.XTREAM_PASS);
  const res = await fetch(u.toString(), { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 0 } });
  return { status: res.status, text: await res.text() };
}

/** Replaces the real user name / password with "_" in a reply. The password is
 *  replaced everywhere; the user name only where it is used as one (a short name
 *  could also appear in channel titles). */
function scrub(env, text) {
  let out = text;
  const pass = env.XTREAM_PASS;
  for (const s of [pass, q(pass), pass.replace(/\//g, '\\/')]) if (s.length >= 3) out = out.split(s).join('_');
  const user = env.XTREAM_USER;
  for (const u of new Set([user, q(user), user.replace(/\//g, '\\/')])) {
    out = out
      .split('"username":"' + u + '"').join('"username":"_"')
      .split('username=' + u).join('username=_')
      .split('/' + u + '/').join('/_/')
      .split('\\/' + u + '\\/').join('\\/_\\/');
  }
  return out;
}

async function playerApi(env, url) {
  const r = await upstream(env, url.searchParams);
  return new Response(scrub(env, r.text), {
    status: r.status === 200 ? 200 : 502,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

let cachedBase; // { value, at }

/** The provider's https address for video, or null when it has none. */
async function httpsBase(env) {
  if (env.XTREAM_HTTPS) return env.XTREAM_HTTPS.trim().replace(/\/+$/, '');
  if (cachedBase && Date.now() - cachedBase.at < 3600e3) return cachedBase.value;
  let value = null;
  const configured = new URL(server(env));
  if (configured.protocol === 'https:') value = configured.origin;
  else {
    try {
      const info = JSON.parse((await upstream(env, [])).text).server_info || {};
      const port = String(info.https_port || '').trim();
      const host = String(info.url || configured.hostname).trim() || configured.hostname;
      if (port && port !== '0') value = `https://${host}${port === '443' ? '' : ':' + port}`;
    } catch {
      value = null;
    }
  }
  cachedBase = { value, at: Date.now() };
  return value;
}

async function status(env) {
  if (mediaProxy(env)) return json({ https: true, relay: true });
  const base = await httpsBase(env);
  return json({ https: !!base });
}

/** Posters and logos are http:// on most panels: iPhone would block them. Images only, small. */
async function image(url) {
  const target = url.searchParams.get('u') || '';
  if (!/^https?:\/\//i.test(target)) return json({ error: 'Geçersiz adres' }, 400);
  const res = await fetch(target, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 86400, cacheEverything: true } });
  const type = res.headers.get('Content-Type') || '';
  const size = Number(res.headers.get('Content-Length') || 0);
  if (!res.ok || !/^image\//i.test(type) || size > 3e6) return new Response(null, { status: 404 });
  return new Response(res.body, {
    headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
  });
}

// ---------------------------------------------------------------- media (own server only)
//
// With MEDIA_PROXY=1 the phone gets video from this server over https. Playlists (.m3u8)
// are rewritten so every segment also comes through here as /x/seg?t=<token>. The token
// is the upstream address encrypted with a key made from the secrets: the phone can not
// read it (it holds the provider password) and can not make one for another address, so
// this is not an open proxy.

const mediaProxy = (env) => env.MEDIA_PROXY === '1';
const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

async function aesKey(env) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('ptv-seg:' + env.ACCESS_PASSWORD + ':' + env.XTREAM_PASS));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function sealUrl(key, target) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(target)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64u(out);
}

async function openUrl(env, token) {
  try {
    const b = unb64u(token);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aesKey(env), b.slice(12));
    const target = new TextDecoder().decode(pt);
    return /^https?:\/\//i.test(target) ? target : null;
  } catch {
    return null;
  }
}

async function segment(request, env, url) {
  const target = await openUrl(env, url.searchParams.get('t') || '');
  if (!target) return json({ error: 'Geçersiz adres' }, 403);
  return relayMedia(request, env, target);
}

const isPlaylist = (u, type) => /mpegurl/i.test(type) || /\.m3u8?(\?|$)/i.test(u);

async function relayMedia(request, env, target) {
  const headers = { 'User-Agent': 'Mozilla/5.0' };
  const range = request.headers.get('Range');
  if (range) headers.Range = range;
  const res = await fetch(target, { headers, redirect: 'follow' });
  const type = res.headers.get('Content-Type') || '';
  if (res.ok && isPlaylist(res.url || target, type)) {
    const text = await res.text();
    if (text.trimStart().startsWith('#EXTM3U')) {
      return new Response(await rewritePlaylist(env, text, res.url || target), {
        status: 200,
        headers: { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store' },
      });
    }
    return new Response(text, { status: res.status, headers: { 'Content-Type': type || 'application/octet-stream', 'Cache-Control': 'no-store' } });
  }
  const out = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  for (const h of PASS_HEADERS) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers: out });
}

/** Points every address in a playlist (segments, sub-playlists, keys) at /x/seg. */
async function rewritePlaylist(env, text, base) {
  const key = await aesKey(env);
  const wrap = async (ref) => '/x/seg?t=' + (await sealUrl(key, new URL(ref, base).toString()));
  const lines = text.split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) out.push(line);
    else if (t.startsWith('#')) {
      const m = /URI="([^"]+)"/.exec(t);
      out.push(m ? t.replace(m[0], 'URI="' + (await wrap(m[1])) + '"') : t);
    } else out.push(await wrap(t));
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- helpers

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
