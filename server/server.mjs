// Personal TV – your own small server for iPhone (docs/KURULUM-IPHONE-SUNUCU.md).
//
// Runs the same gateway code as the Cloudflare Worker (relay/src/worker.js) on Node.js,
// with MEDIA_PROXY=1 so video is carried too (for providers without https).
// It listens on 127.0.0.1 only; Caddy in front of it gives the public https address.
//
// Settings come from environment variables (server/.env, written by kurulum.sh):
//   XTREAM_SERVER, XTREAM_USER, XTREAM_PASS, ACCESS_PASSWORD   (required)
//   PORT (default 8080), HOST (default 127.0.0.1), APP_DIR (default ../dist-gateway)
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { Readable } from 'node:stream';
import worker from '../relay/src/worker.js';

const here = new URL('.', import.meta.url).pathname;
const APP_DIR = resolve(process.env.APP_DIR || join(here, '../dist-gateway'));
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

/** The app's static files, like Cloudflare's ASSETS binding (unknown paths get index.html). */
const ASSETS = {
  async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    let file = normalize(join(APP_DIR, path));
    if (!file.startsWith(APP_DIR)) return new Response(null, { status: 404 });
    let info = await stat(file).catch(() => null);
    if (!info || info.isDirectory()) {
      file = join(APP_DIR, 'index.html');
      info = await stat(file).catch(() => null);
      if (!info) return new Response('Uygulama derlenmemiş (npm run build:gateway)', { status: 500 });
    }
    const type = TYPES[extname(file)] || 'application/octet-stream';
    const cache = /\/assets\//.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache';
    return new Response(Readable.toWeb(createReadStream(file)), {
      headers: { 'Content-Type': type, 'Content-Length': String(info.size), 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
    });
  },
};

const env = {
  XTREAM_SERVER: process.env.XTREAM_SERVER,
  XTREAM_USER: process.env.XTREAM_USER,
  XTREAM_PASS: process.env.XTREAM_PASS,
  ACCESS_PASSWORD: process.env.ACCESS_PASSWORD,
  XTREAM_HTTPS: process.env.XTREAM_HTTPS,
  MEDIA_PROXY: '1',
  ASSETS,
};

const missing = ['XTREAM_SERVER', 'XTREAM_USER', 'XTREAM_PASS', 'ACCESS_PASSWORD'].filter((k) => !env[k]);
if (missing.length) {
  console.error('Eksik ayar: ' + missing.join(', '));
  process.exit(1);
}
if (env.ACCESS_PASSWORD.length < 12) {
  console.error('ACCESS_PASSWORD en az 12 karakter olmalı');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const ac = new AbortController();
  res.on('close', () => ac.abort());
  try {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const url = `${proto}://${req.headers.host || 'localhost'}${req.url}`;
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(url, {
      method: req.method, headers, signal: ac.signal,
      body: hasBody ? Readable.toWeb(req) : undefined, duplex: hasBody ? 'half' : undefined,
    });
    const response = await worker.fetch(request, env);
    const out = {};
    response.headers.forEach((v, k) => { out[k] = v; });
    const cookies = response.headers.getSetCookie?.() || [];
    if (cookies.length) out['set-cookie'] = cookies;
    out['referrer-policy'] = 'no-referrer';
    res.writeHead(response.status, out);
    if (!response.body || req.method === 'HEAD') return res.end();
    Readable.fromWeb(response.body).on('error', () => res.destroy()).pipe(res);
  } catch {
    // No details: they could contain the provider address.
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end('{"error":"Sunucu hatası"}');
  }
});

server.listen(PORT, HOST, () => console.log(`Personal TV sunucusu hazır: http://${HOST}:${PORT}`));
