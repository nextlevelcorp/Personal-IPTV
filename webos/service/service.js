// Personal TV background service (runs on the TV, Node 8+ / CommonJS).
//
// Why it exists: IPTV panels rarely send CORS headers, so the packaged web app
// cannot read their API directly. This service opens a tiny HTTP server bound
// to 127.0.0.1 (unreachable from the network) that fetches provider API URLs
// for the app. Large channel lists stream through it without size limits of
// the Luna bus.
//
// Runtime: webOS 4.x TVs run this on Node.js 0.12 (ES5, no Object.assign, no URL
// class, no Buffer.from). scripts/package-webos.mjs refuses newer syntax and APIs.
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
var dns = require('dns');
var net = require('net');
var fs = require('fs');
var pathLib = require('path');

var service = new Service('com.personaliptv.app.service');

function extend(target) {
  for (var i = 1; i < arguments.length; i++) {
    var src = arguments[i];
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
  }
  return target;
}

// Some panels live under a sub-folder (http://host/panel/player_api.php), so only the file name is checked.
var ALLOWED_PATH = /\/(player_api|get|xmltv|panel_api)\.php$/i;
// Errors raised by this service (not by the provider) start with this marker, so the app can tell them apart.
var SVC_MARK = 'PTV-SVC ';
var MAX_BYTES = 80 * 1024 * 1024;
var TIMEOUT_MS = 30000;
var MAX_REDIRECTS = 3;
// Some panels only answer known player apps. Try a browser first, then common
// IPTV player identities, and remember the one that worked.
var USER_AGENTS = [
  // A phone browser first: the provider's panel answers it and refuses the TV's own identity.
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Web0S; Linux) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'IPTVSmartersPro',
  'okhttp/4.12.0',
  'VLC/3.0.20 LibVLC/3.0.20',
  'IPTV Smarters/1.0.3 (iPad; iOS 16.6; Scale/2.00)',
  'TiviMate/4.7.0 (Android 11)',
  'Lavf/58.76.100',
  'Dalvik/2.1.0 (Linux; U; Android 9; SM8000PLA Build/PKQ1)'
];
var uaIndex = 0;

// A browser identity also gets the other headers a browser sends, or it does not look like one.
function browserLike(ua, h) {
  if (ua.indexOf('Mozilla/') !== 0) return h;
  h['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  h['Accept-Language'] = 'tr-TR,tr;q=0.9,en;q=0.8';
  h['Upgrade-Insecure-Requests'] = '1';
  return h;
}
var MAX_TRIES = 2;
var RETRY_GAP_MS = 700;
// 429: the panel's flood protection. Asking again only extends the ban.
// (418 is not: this provider uses it to refuse an identity, so the next one is tried.)
var FLOOD_STATUS = { 429: 1 };
var RETRY_STATUS = { 400: 1, 401: 1, 403: 1, 405: 1, 406: 1, 444: 1, 451: 1, 456: 1, 502: 1, 503: 1, 512: 1, 520: 1, 521: 1, 884: 1 };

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

// Some home internet providers hide IPTV hosts in their DNS. When the TV's normal
// lookup fails, ask public resolvers instead (only for that host name) and connect
// to the address they give, still sending the real host name.
var PUBLIC_DNS = ['1.1.1.1', '8.8.8.8', '9.9.9.9'];
var dnsCache = {};
var dnsVia = {};
var publicReady = false;

// Encrypted lookup (DNS over HTTPS) first: plain DNS on port 53, even to public
// resolvers, can be intercepted and answered by the internet provider. Resolvers
// are reached by IP; their certificates are verified against the roots shipped
// in doh-roots.pem (the TV's Node.js 0.12 has a 2015 root store).
var DOH_CA = [];
var newRoots = {};
var tried4 = {};

// What an empty reply looked like, without anything personal: server software, length, IP family.
function emptyInfo(res, ra) {
  var h = res.headers || {};
  var srv = String(h['server'] || '-').replace(/[^\w.\/-]/g, '').slice(0, 16);
  var cl = h['content-length'] != null ? String(h['content-length']).slice(0, 6) : (h['transfer-encoding'] ? 'chunked' : '-');
  var fam = ra ? (ra.indexOf(':') >= 0 && ra.indexOf('::ffff:') !== 0 ? 'v6' : 'v4') : '-';
  return 'srv=' + srv + ' len=' + cl + ' ' + fam + ' ' + res.statusCode;
}
try {
  DOH_CA = fs.readFileSync(pathLib.join(__dirname, 'doh-roots.pem'), 'utf8')
    .match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
} catch (e) { /* no bundle: DoH is skipped */ }
var DOH = [
  { ip: '1.1.1.1', port: 443, path: '/dns-query?type=A&name=', name: 'cloudflare-dns.com' },
  { ip: '8.8.8.8', port: 443, path: '/resolve?type=A&name=', name: 'dns.google' },
  { ip: '9.9.9.9', port: 5053, path: '/dns-query?type=A&name=', name: 'dns.quad9.net' }
];
function dohLookup(host, cb, i) {
  i = i || 0;
  if (!DOH_CA.length || i >= DOH.length) return cb(new Error('doh failed'));
  var d = DOH[i];
  var finished = false;
  function next() { if (!finished) { finished = true; dohLookup(host, cb, i + 1); } }
  var req;
  try {
    req = https.request({
      host: d.ip, port: d.port, path: d.path + encodeURIComponent(host), method: 'GET',
      servername: d.name, ca: DOH_CA, agent: false,
      headers: { 'Accept': 'application/dns-json', 'Host': d.name }
    }, function (res) {
      var body = '';
      res.setEncoding('utf8');
      res.on('data', function (c) { if (body.length < 65536) body += c; });
      res.on('end', function () {
        if (finished) return;
        var found = null;
        try {
          var ans = JSON.parse(body).Answer || [];
          for (var k = 0; k < ans.length; k++) if (ans[k].type === 1 && net.isIP(ans[k].data)) { found = ans[k].data; break; }
        } catch (e) { /* not JSON */ }
        if (!found) return next();
        finished = true;
        cb(null, found);
      });
    });
  } catch (e) { return next(); }
  // The certificate is checked against the resolver's name, not its IP.
  req.on('socket', function (s) {
    s.on('secureConnect', function () {
      var cert = s.getPeerCertificate ? s.getPeerCertificate() : null;
      var names = cert ? String(cert.subjectaltname || '') : '';
      if (!s.authorized || names.indexOf(d.name) < 0) { req.abort(); next(); }
    });
  });
  req.setTimeout(8000, function () { req.abort(); next(); });
  req.on('error', next);
  req.end();
}

function publicLookup(host, cb) {
  if (dnsCache[host]) return cb(null, dnsCache[host]);
  dohLookup(host, function (err, found) {
    if (!err) { dnsCache[host] = found; dnsVia[host] = 'doh'; return cb(null, found); }
    udpLookup(host, cb);
  });
}

function udpLookup(host, cb) {
  try {
    if (!publicReady) { dns.setServers(PUBLIC_DNS); publicReady = true; }
  } catch (e) { return cb(e); }
  dns.resolve4(host, function (err, list) {
    if (err || !list || !list.length) return cb(err || new Error('no address'));
    dnsCache[host] = list[0];
    dnsVia[host] = 'udp';
    cb(null, list[0]);
  });
}

function fetchUpstream(target, hops, cb, ua, first) {
  if (ua == null) ua = uaIndex;
  if (first == null) first = ua;
  // The next identity to try, going round the list once from the one that worked last.
  var nextUa = (ua + 1) % USER_AGENTS.length;
  // At most 2 identities per request, a moment apart: panels ban an address that asks too often.
  var canRetry = nextUa !== first && (ua - first + USER_AGENTS.length) % USER_AGENTS.length < MAX_TRIES - 1;
  var u;
  // Legacy url.parse on purpose: the WHATWG URL class is missing in the Node.js of older TVs (webOS 4.x).
  try { u = urlLib.parse(target); } catch (e) { u = null; }
  if (!u || !u.hostname) return cb({ status: 400, msg: 'Bad URL' });
  if (!allowed(u, hops > 0)) return cb({ status: 403, msg: 'Not allowed' });
  var lib = u.protocol === 'https:' ? https : http;
  var ip = dnsCache[u.hostname];
  // This TV's Node.js has an old list of certificate authorities (no Let's Encrypt):
  // after a certificate error, verify again against the bundled current roots.
  var useRoots = u.protocol === 'https:' && !!newRoots[u.hostname] && DOH_CA.length > 0;
  // Login (player_api without an action) and M3U lists must not be empty.
  var isApi = /player_api\.php$/i.test(u.pathname);
  var plainLogin = isApi && !/[?&]action=/.test(u.search || '');
  var checkEmpty = isApi || /get\.php$/i.test(u.pathname);
  var req;
  try {
    req = makeRequest();
  } catch (e) {
    // e.g. a redirect to an address with characters Node refuses
    return cb({ status: 502, msg: 'Bad address ' + (e && e.code ? e.code : 'error') });
  }
  function makeRequest() { return lib.request({
    protocol: u.protocol,
    hostname: ip || u.hostname,
    servername: u.hostname,
    port: u.port || (u.protocol === 'https:' ? 443 : 80),
    path: u.path || '/',
    method: 'GET',
    // API replies get their own connection, closed after the reply, like the diagnostic
    // request that the panel answers (a reused keep-alive connection got empty replies).
    agent: useRoots || checkEmpty ? false : agents[u.protocol],
    ca: useRoots ? DOH_CA : undefined,
    headers: browserLike(USER_AGENTS[ua], {
      'Host': u.host,
      'User-Agent': USER_AGENTS[ua],
      'Accept': '*/*',
      // Uncompressed for the login call, so an empty answer can be recognised.
      // Browsers always ask for compressed replies; a panel may expect that from a browser.
      'Accept-Encoding': plainLogin && USER_AGENTS[ua].indexOf('Mozilla/') !== 0 ? 'identity' : 'gzip, deflate',
      'Connection': checkEmpty ? 'close' : 'keep-alive'
    })
  }, function (res) {
    // Anything thrown here would surface as a cryptic parser error (HPE_CB_headers_complete).
    try { onResponse(res); } catch (e) {
      res.resume();
      if (done) return;
      done = true;
      cb({ status: 502, msg: 'Internal ' + (e && (e.code || e.name) ? (e.code || e.name) : 'error') });
    }
  }); }
  function onResponse(res) {
    var loc = res.headers.location;
    if (res.statusCode >= 300 && res.statusCode < 400 && loc) {
      res.resume();
      done = true;
      if (hops >= MAX_REDIRECTS) return cb({ status: 508, msg: 'Too many redirects' });
      var next;
      try { next = urlLib.resolve(target, loc); } catch (e) { return cb({ status: 502, msg: 'Bad redirect' }); }
      return fetchUpstream(next, hops + 1, cb, ua, first);
    }
    // The Xtream API answers JSON. A web page instead often means the panel shows
    // unknown clients something else: try the next player identity.
    var webPage = /player_api\.php$/i.test(u.pathname) && /html/i.test(String(res.headers['content-type'] || ''));
    // Any refusal except "not found" may be about the player identity (some panels use 455/456).
    var refused = !FLOOD_STATUS[res.statusCode] && (RETRY_STATUS[res.statusCode] || res.statusCode >= 400 && res.statusCode < 500 && res.statusCode !== 404);
    if ((refused || webPage) && canRetry) {
      res.resume();
      done = true;
      return setTimeout(function () { fetchUpstream(target, hops, cb, nextUa, first); }, RETRY_GAP_MS);
    }
    if (checkEmpty && res.statusCode < 300) return checkNotEmpty(res);
    if (res.statusCode < 400) uaIndex = ua;
    done = true;
    cb(null, res);
  }
  // Some panels answer 200 with an empty body to clients they do not know. Read the whole
  // API reply and decode it first: a gzip-compressed empty body is ~20 bytes, which looked
  // like a real answer to the old first-bytes check and reached the app as "".
  function checkNotEmpty(res) {
    var chunks = [];
    var size = 0;
    var over = false;
    res.on('data', function (c) {
      if (over) return;
      size += c.length;
      if (size > MAX_BYTES) { over = true; chunks = []; res.destroy(); return; }
      chunks.push(c);
    });
    res.on('error', function () {
      if (done) return;
      done = true;
      cb({ status: 502, msg: 'Network read error' });
    });
    res.once('end', function () {
      if (done) return;
      if (over) { done = true; return cb({ status: 502, msg: 'Reply too large' }); }
      var raw = Buffer.concat(chunks, size);
      var enc = String(res.headers['content-encoding'] || '').toLowerCase();
      function decoded(err, body) {
        if (done) return;
        // A reply that says gzip but is not: use the bytes as they came.
        if (err || !body) body = raw;
        if (/\S/.test(body.toString('binary'))) {
          uaIndex = ua;
          done = true;
          var h = extend({}, res.headers);
          delete h['content-encoding'];
          delete h['content-length'];
          delete h['transfer-encoding'];
          return cb(null, { statusCode: res.statusCode, headers: h, body: body, destroy: function () {} });
        }
        onEmpty(res, raw.length);
      }
      if (enc === 'gzip' && raw.length) return zlib.gunzip(raw, decoded);
      if (enc === 'deflate' && raw.length) return zlib.inflate(raw, decoded);
      decoded(null, raw);
    });
  }
  function onEmpty(res, rawLen) {
    done = true;
    if (canRetry) return setTimeout(function () { fetchUpstream(target, hops, cb, nextUa, first); }, RETRY_GAP_MS);
    var ra = res.socket && res.socket.remoteAddress ? String(res.socket.remoteAddress) : '';
    var info = emptyInfo(res, ra) + ' raw=' + rawLen + (res.headers['content-encoding'] ? ' ' + String(res.headers['content-encoding']).slice(0, 8) : '');
    // Reached over IPv6: the panel may only serve its IPv4 address properly. Try that once.
    if (!ip && ra.indexOf(':') >= 0 && ra.indexOf('::ffff:') !== 0 && !net.isIP(u.hostname) && !tried4[u.hostname]) {
      tried4[u.hostname] = true;
      return dns.lookup(u.hostname, 4, function (err, addr) {
        if (err || !addr) return cb({ status: 502, msg: 'Empty reply sys ' + info });
        dnsCache[u.hostname] = addr;
        dnsVia[u.hostname] = 'v4';
        fetchUpstream(target, hops, cb, first, first);
      });
    }
    cb({ status: 502, msg: 'Empty reply ' + (ip ? ip + '/' + dnsVia[u.hostname] : 'sys') + ' ' + info });
  }
  var done = false;
  req.setTimeout(TIMEOUT_MS, function () { req.destroy(new Error('timeout')); });
  req.on('error', function (err) {
    if (done) return;
    done = true;
    var code = err && err.code ? String(err.code) : '';
    // A reset connection is how some panels refuse an unknown player: try the next identity.
    if ((code === 'ECONNRESET' || code === 'EPIPE') && canRetry) return setTimeout(function () { fetchUpstream(target, hops, cb, nextUa, first); }, RETRY_GAP_MS);
    if ((code === 'ENOTFOUND' || code === 'EAI_AGAIN') && !ip && !net.isIP(u.hostname)) {
      return publicLookup(u.hostname, function (lookupErr) {
        if (lookupErr) return cb({ status: 502, msg: 'DNS ' + code });
        fetchUpstream(target, hops, cb, ua, first);
      });
    }
    if (u.protocol === 'https:' && !useRoots && DOH_CA.length && /CERT|SIGNATURE|ISSUER/.test(code)) {
      newRoots[u.hostname] = true;
      return fetchUpstream(target, hops, cb, ua, first);
    }
    if (/CERT|SIGNATURE|ISSUER/.test(code)) return cb({ status: 502, msg: 'TLS ' + code });
    var msg = err && err.message === 'timeout' ? 'Upstream timeout'
      : code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? 'DNS ' + code
      : code ? 'Network ' + code : 'Upstream error';
    // A broken reply from one host may be fine with another client identity.
    if (code.indexOf('HPE_') === 0 && canRetry) return setTimeout(function () { fetchUpstream(target, hops, cb, nextUa, first); }, RETRY_GAP_MS);
    cb({ status: 502, msg: msg });
  });
  req.end();
}

// Some providers hand out a short link (tinyurl, bit.ly) as the "server address".
// Follow its redirects once and report only where it ends (no body is read).
// Stops as soon as a redirect leaves the short-link host: the panel itself is never asked
// (its home page often redirects again, to a web page that is not the API).
function resolveBase(target, hops, cb, startHost) {
  var u;
  try { u = urlLib.parse(target); } catch (e) { u = null; }
  if (!u || !u.hostname || (u.protocol !== 'http:' && u.protocol !== 'https:')) return cb('Bad URL');
  if (startHost == null) startHost = u.hostname.toLowerCase();
  else if (u.hostname.toLowerCase() !== startHost) return cb(null, target);
  var lib = u.protocol === 'https:' ? https : http;
  var finished = false;
  function finish(err, url) { if (!finished) { finished = true; cb(err, url); } }
  var req;
  try {
    req = lib.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.path || '/',
      method: 'GET',
      headers: { 'User-Agent': USER_AGENTS[uaIndex], 'Accept': '*/*' }
    }, function (res) {
      try {
        res.resume();
        var loc = res.headers.location;
        if (res.statusCode >= 300 && res.statusCode < 400 && loc && hops < 6) {
          finished = true;
          return resolveBase(urlLib.resolve(target, loc), hops + 1, cb, startHost);
        }
        finish(null, target);
      } catch (e) { finish('Bad redirect'); }
    });
  } catch (e) { return cb('Bad URL'); }
  req.setTimeout(15000, function () { req.abort(); finish('Upstream timeout'); });
  req.on('error', function (err) { finish(err && err.code ? 'Network ' + err.code : 'Upstream error'); });
  req.end();
}

// Diagnosis: exactly ONE request (no retries, no redirects followed) with the phone-browser
// identity, and a full account of what came back. The app masks the credentials before
// showing it.
function diagOnce(target, cb) {
  var u;
  try { u = urlLib.parse(target); } catch (e) { u = null; }
  if (!u || !u.hostname || !allowed(u, false)) return cb({ error: 'Bad URL' });
  var lib = u.protocol === 'https:' ? https : http;
  var sent = browserLike(USER_AGENTS[0], {
    'Host': u.host,
    'User-Agent': USER_AGENTS[0],
    'Accept': '*/*',
    'Accept-Encoding': 'gzip, deflate',
    'Connection': 'close'
  });
  var started = Date.now();
  var finished = false;
  function finish(r) { if (!finished) { finished = true; r.ms = Date.now() - started; r.sent = sent; cb(r); } }
  var req;
  try {
    req = lib.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.path || '/',
      method: 'GET',
      agent: false,
      headers: sent
    }, function (res) {
      var ra = res.socket && res.socket.remoteAddress ? String(res.socket.remoteAddress) : '';
      var chunks = [];
      var size = 0;
      res.on('data', function (c) { if (size < 4096) chunks.push(c); size += c.length; });
      res.on('end', function () {
        var raw = Buffer.concat(chunks);
        var enc = String(res.headers['content-encoding'] || '').toLowerCase();
        function done(text) {
          finish({
            status: res.statusCode,
            httpVersion: res.httpVersion,
            headers: res.headers,
            rawBytes: size,
            ra: ra,
            body: text.slice(0, 400)
          });
        }
        if (enc === 'gzip' && raw.length) return zlib.gunzip(raw, function (e, out) { done(e ? '[gzip error]' : out.toString('utf8')); });
        if (enc === 'deflate' && raw.length) return zlib.inflate(raw, function (e, out) { done(e ? '[deflate error]' : out.toString('utf8')); });
        done(raw.toString('utf8'));
      });
      res.on('error', function () { finish({ error: 'read error' }); });
    });
  } catch (e) { return cb({ error: 'Bad address' }); }
  req.setTimeout(TIMEOUT_MS, function () { req.abort(); finish({ error: 'timeout' }); });
  req.on('error', function (err) { finish({ error: err && err.code ? String(err.code) : 'error' }); });
  req.end();
}

// The first bytes of a film or episode file (Xtream /movie/ or /series/ path), for the track
// names in its header. One request, at most HEAD_BYTES, redirects followed (CDNs).
var HEAD_BYTES = 1024 * 1024;
var MEDIA_PATH = /^\/(?:[^\/]+\/)?(movie|series)\//i;
function headOnce(target, hops, cb) {
  var u;
  try { u = urlLib.parse(target); } catch (e) { u = null; }
  if (!u || !u.hostname || (u.protocol !== 'http:' && u.protocol !== 'https:')) return cb(null);
  if (hops === 0 && !MEDIA_PATH.test(u.pathname || '')) return cb(null);
  var lib = u.protocol === 'https:' ? https : http;
  var finished = false;
  function finish(buf) { if (!finished) { finished = true; cb(buf); } }
  var req;
  try {
    req = lib.request({
      hostname: dnsCache[u.hostname] || u.hostname,
      servername: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.path || '/',
      method: 'GET',
      agent: false,
      headers: { 'Host': u.host, 'User-Agent': USER_AGENTS[uaIndex], 'Range': 'bytes=0-' + (HEAD_BYTES - 1), 'Connection': 'close' }
    }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < MAX_REDIRECTS) {
        res.resume();
        var next;
        try { next = urlLib.resolve(target, res.headers.location); } catch (e) { return finish(null); }
        finished = true;
        return headOnce(next, hops + 1, cb);
      }
      if (res.statusCode >= 300) { res.resume(); return finish(null); }
      var chunks = [];
      var size = 0;
      res.on('data', function (c) {
        if (finished) return;
        chunks.push(c);
        size += c.length;
        if (size >= HEAD_BYTES) { finish(Buffer.concat(chunks, size).slice(0, HEAD_BYTES)); req.abort(); }
      });
      res.on('end', function () { finish(Buffer.concat(chunks, size)); });
      res.on('error', function () { finish(size ? Buffer.concat(chunks, size) : null); });
    });
  } catch (e) { return cb(null); }
  req.setTimeout(15000, function () { req.abort(); finish(null); });
  req.on('error', function () { finish(null); });
  req.end();
}

function handle(req, res) {
  var u = urlLib.parse(req.url, true);
  var cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  if (u.pathname === '/resolve' && u.query.t === token && req.method === 'GET') {
    return resolveBase(String(u.query.url || ''), 0, function (err, finalUrl) {
      res.writeHead(err ? 502 : 200, extend({}, cors, { 'Content-Type': 'application/json' }));
      res.end(JSON.stringify(err ? { error: err } : { url: finalUrl }));
    });
  }
  if (u.pathname === '/diag' && u.query.t === token && req.method === 'GET') {
    return diagOnce(String(u.query.url || ''), function (report) {
      res.writeHead(200, extend({}, cors, { 'Content-Type': 'application/json' }));
      res.end(JSON.stringify(report));
    });
  }
  if (u.pathname === '/head' && u.query.t === token && req.method === 'GET') {
    return headOnce(String(u.query.url || ''), 0, function (buf) {
      res.writeHead(buf ? 200 : 404, extend({}, cors, { 'Content-Type': 'application/octet-stream' }));
      res.end(buf || undefined);
    });
  }
  if (u.pathname !== '/fetch' || u.query.t !== token || req.method !== 'GET') {
    res.writeHead(404, cors);
    return res.end();
  }
  fetchUpstream(String(u.query.url || ''), 0, function (err, up) {
    if (err) {
      res.writeHead(err.status, cors);
      return res.end(SVC_MARK + err.msg);
    }
    var enc = up.body ? '' : (up.headers['content-encoding'] || '').toLowerCase();
    var stream = up;
    if (enc === 'gzip') stream = up.pipe(zlib.createGunzip());
    else if (enc === 'deflate') stream = up.pipe(zlib.createInflate());
    var headers = extend({}, cors, {
      'Content-Type': up.headers['content-type'] || 'text/plain; charset=utf-8',
      'X-Upstream-Status': String(up.statusCode),
      'Access-Control-Expose-Headers': 'X-PTV-Ip'
    });
    // Tell the app when this host only works through the public DNS answer, so video
    // URLs on the same host can use that address too.
    var asked = urlLib.parse(String(u.query.url || ''));
    if (asked && asked.hostname && dnsCache[asked.hostname]) headers['X-PTV-Ip'] = asked.hostname + '=' + dnsCache[asked.hostname];
    if (up.body) {
      headers['Content-Length'] = String(up.body.length);
      res.writeHead(up.statusCode, headers);
      return res.end(up.body);
    }
    try {
      res.writeHead(up.statusCode, headers);
    } catch (e) {
      up.resume();
      res.writeHead(502, cors);
      return res.end(SVC_MARK + 'Bad upstream reply');
    }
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

// The app holds this subscription open while it runs. An open subscription keeps
// the service from being stopped by webOS's 5-second idle timer, because the
// app's HTTP requests to 127.0.0.1 do not count as service activity.
var keepers = [];
service.register('keepAlive', function (message) {
  message.respond({ returnValue: true, subscribed: !!message.isSubscription });
  if (message.isSubscription) keepers.push(message);
}, function (message) {
  var i = keepers.indexOf(message);
  if (i >= 0) keepers.splice(i, 1);
});
// Extra margin between app requests (seconds); ignored by libraries without it.
try { service.activityManager.idleTimeout = 60; } catch (e) { /* older library */ }

// Keep the service alive while the app uses it.
service.activityManager.create('ptv-keepalive', function () {});
