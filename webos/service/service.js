// Personal TV background service (runs on the TV, Node 8+ / CommonJS).
//
// Why it exists: IPTV panels rarely send CORS headers, so the packaged web app
// cannot read their API directly. This service opens a tiny HTTP server bound
// to 127.0.0.1 (unreachable from the network) that fetches provider API URLs
// for the app. Large channel lists stream through it without size limits of
// the Luna bus.
//
// Safety rules:
//  - listens on 127.0.0.1 only, and every request needs a random per-start token
//  - only Xtream / M3U API paths are fetched (not an open proxy)
//  - TLS certificates are verified; responses are capped in size and time
'use strict';

var Service = require('webos-service');
var http = require('http');
var https = require('https');
var zlib = require('zlib');
var crypto = require('crypto');
var urlLib = require('url');

var service = new Service('com.personaliptv.app.service');

var ALLOWED_PATH = /^\/(player_api\.php|get\.php|xmltv\.php|panel_api\.php)$/i;
var MAX_BYTES = 80 * 1024 * 1024;
var TIMEOUT_MS = 30000;
var MAX_REDIRECTS = 3;

var token = crypto.randomBytes(18).toString('hex');
var port = 0;
var server = null;
var agents = {
  'http:': new http.Agent({ keepAlive: true, maxSockets: 4 }),
  'https:': new https.Agent({ keepAlive: true, maxSockets: 4 })
};

function allowed(u, isRedirect) {
  if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:')) return false;
  // The first hop must be an IPTV API path. Redirects (to a CDN) may go anywhere http(s).
  return isRedirect || ALLOWED_PATH.test(u.pathname);
}

function fetchUpstream(target, hops, cb) {
  var u;
  try { u = new urlLib.URL(target); } catch (e) { return cb({ status: 400, msg: 'Bad URL' }); }
  if (!allowed(u, hops > 0)) return cb({ status: 403, msg: 'Not allowed' });
  var lib = u.protocol === 'https:' ? https : http;
  var req = lib.request({
    protocol: u.protocol,
    hostname: u.hostname,
    port: u.port || (u.protocol === 'https:' ? 443 : 80),
    path: u.pathname + u.search,
    method: 'GET',
    agent: agents[u.protocol],
    headers: {
      'User-Agent': 'Mozilla/5.0 (Web0S; Linux) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0 Safari/537.36',
      'Accept': '*/*',
      'Accept-Encoding': 'gzip, deflate'
    }
  }, function (res) {
    var loc = res.headers.location;
    if (res.statusCode >= 300 && res.statusCode < 400 && loc) {
      res.resume();
      if (hops >= MAX_REDIRECTS) return cb({ status: 508, msg: 'Too many redirects' });
      var next;
      try { next = new urlLib.URL(loc, target).toString(); } catch (e) { return cb({ status: 502, msg: 'Bad redirect' }); }
      return fetchUpstream(next, hops + 1, cb);
    }
    cb(null, res);
  });
  req.setTimeout(TIMEOUT_MS, function () { req.destroy(new Error('timeout')); });
  req.on('error', function (err) { cb({ status: 502, msg: err && err.message === 'timeout' ? 'Upstream timeout' : 'Upstream error' }); });
  req.end();
}

function handle(req, res) {
  var u = urlLib.parse(req.url, true);
  var cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  if (u.pathname !== '/fetch' || u.query.t !== token || req.method !== 'GET') {
    res.writeHead(404, cors);
    return res.end();
  }
  fetchUpstream(String(u.query.url || ''), 0, function (err, up) {
    if (err) {
      res.writeHead(err.status, cors);
      return res.end(err.msg);
    }
    var enc = (up.headers['content-encoding'] || '').toLowerCase();
    var stream = up;
    if (enc === 'gzip') stream = up.pipe(zlib.createGunzip());
    else if (enc === 'deflate') stream = up.pipe(zlib.createInflate());
    var headers = Object.assign({}, cors, {
      'Content-Type': up.headers['content-type'] || 'text/plain; charset=utf-8',
      'X-Upstream-Status': String(up.statusCode)
    });
    res.writeHead(up.statusCode, headers);
    var total = 0;
    stream.on('data', function (chunk) {
      total += chunk.length;
      if (total > MAX_BYTES) { up.destroy(); res.destroy(); return; }
      res.write(chunk);
    });
    stream.on('end', function () { res.end(); });
    stream.on('error', function () { res.destroy(); });
    res.on('close', function () { up.destroy(); });
  });
}

function ensureServer(cb) {
  if (server && port) return cb();
  server = http.createServer(handle);
  server.on('error', function () { server = null; port = 0; cb(new Error('listen failed')); });
  // Port 0 = let the OS pick a free port.
  server.listen(0, '127.0.0.1', function () {
    port = server.address().port;
    cb();
  });
}

service.register('start', function (message) {
  ensureServer(function (err) {
    if (err) return message.respond({ returnValue: false, errorText: 'Yerel servis başlatılamadı' });
    message.respond({ returnValue: true, port: port, token: token });
  });
});

process.on('uncaughtException', function (e) { console.error('[ptv-service]', String(e && e.message).replace(/https?:\/\/\S+/g, '[url]')); });

// Keep the service alive while the app uses it.
service.activityManager.create('ptv-keepalive', function () {});
