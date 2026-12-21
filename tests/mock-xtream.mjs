// A fake Xtream Codes panel for local tests. No real provider is contacted.
import http from 'node:http';
import { existsSync, statSync, createReadStream } from 'node:fs';
import { execFileSync } from 'node:child_process';

const VIDEO = new URL('./fixtures/sample.webm', import.meta.url).pathname;
function ensureVideo() {
  if (existsSync(VIDEO)) return;
  execFileSync('mkdir', ['-p', new URL('./fixtures/', import.meta.url).pathname]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440',
    '-t', '90', '-c:v', 'libvpx', '-b:v', '80k', '-deadline', 'realtime', '-c:a', 'libvorbis', '-b:a', '48k', '-shortest', VIDEO]);
}

function sendVideo(req, res) {
  const size = statSync(VIDEO).size;
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : size - 1;
    res.writeHead(206, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return createReadStream(VIDEO, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': size });
  createReadStream(VIDEO).pipe(res);
}

const cats = [
  { category_id: '1', category_name: 'Ulusal' },
  { category_id: '2', category_name: 'Haber' },
  { category_id: '3', category_name: 'Spor' },
];
const names = ['Kanal Bir', 'Kanal İki', 'Haber Merkez', 'Gündem 24', 'Spor Arena', 'Maç Saati', 'Belgesel Plus', 'Çocuk Dünyası'];
const streams = Array.from({ length: 140 }, (_, i) => ({
  num: i + 1,
  name: `${names[i % names.length]} ${i >= names.length ? Math.floor(i / names.length) + 1 : ''}`.trim(),
  stream_id: 1000 + i,
  stream_icon: '',
  epg_channel_id: null,
  category_id: String((i % 3) + 1),
  // The first ten channels keep a 3-day catch-up archive.
  tv_archive: i < 10 ? 1 : 0,
  tv_archive_duration: i < 10 ? '3' : '0',
}));

// Server-time "YYYY-MM-DD HH:MM:SS" (the mock runs in the test's time zone).
const pad = (n) => String(n).padStart(2, '0');
const local = (sec) => { const d = new Date(sec * 1000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`; };
function dayTable(streamId) {
  const b = (s) => Buffer.from(s).toString('base64');
  const now = Math.floor(Date.now() / 1000);
  const slot = 3600;
  const base = now - (now % slot);
  const titles = ['Sabah Haberleri', 'Belgesel Kuşağı', 'Öğle Bülteni', 'Akşam Haberleri', 'Gece Filmi', 'Spor Özeti'];
  const archived = streamId < 1010;
  return Array.from({ length: 12 }, (_, k) => {
    const start = base + (k - 8) * slot;
    const stop = start + slot;
    return { title: b(titles[(k + 1) % titles.length]), description: b('Test programı'), start: local(start), end: local(stop),
      start_timestamp: String(start), stop_timestamp: String(stop), has_archive: archived && stop <= now ? 1 : 0, now_playing: start <= now && stop > now ? 1 : 0 };
  });
}

const vodCats = [{ category_id: '10', category_name: 'Aksiyon' }, { category_id: '11', category_name: 'Komedi' }];
const vods = Array.from({ length: 30 }, (_, i) => ({
  stream_id: 5000 + i, name: `Film ${i + 1}`, stream_icon: '', category_id: i % 2 ? '11' : '10',
  rating: (5 + (i % 5)).toString(), container_extension: 'webm', added: String(1700000000 + i * 1000),
}));
const seriesCats = [{ category_id: '20', category_name: 'Yerli diziler' }];
const series = [{ series_id: 77, name: 'Örnek Dizi', cover: '', category_id: '20', rating: '8.4', plot: 'Test için bir dizi.', releaseDate: '2024-01-01' }];
const seriesInfo = {
  info: { plot: 'Test için iki sezonluk dizi.', genre: 'Dram' },
  seasons: [{ season_number: 1, name: '1. Sezon' }, { season_number: 2, name: '2. Sezon' }],
  episodes: {
    1: [1, 2, 3].map((n) => ({ id: String(900 + n), episode_num: n, title: `Bölüm ${n}`, container_extension: 'webm', season: 1, info: { duration_secs: 90, plot: `Birinci sezon ${n}. bölüm.` } })),
    2: [1, 2].map((n) => ({ id: String(910 + n), episode_num: n, title: `Yeni sezon ${n}`, container_extension: 'webm', season: 2, info: { duration_secs: 90 } })),
  },
};

export function startMock(port = 8089) {
  ensureVideo();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (/^\/(movie|series)\/test\/secret\/\d+\.webm$/.test(u.pathname)) return sendVideo(req, res);
    // Live HLS like real panels: the panel redirects to a stream server with a token, the playlist has relative segments.
    const live = /^\/live\/test\/secret\/(\d+)\.m3u8$/.exec(u.pathname);
    if (live) { res.writeHead(302, { Location: `/hls/${live[1]}/index.m3u8?token=secret-token` }); return res.end(); }
    if (/^\/hls\/\d+\/index\.m3u8$/.test(u.pathname)) {
      if (u.searchParams.get('token') !== 'secret-token') { res.writeHead(403); return res.end(); }
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      return res.end('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin?token=secret-token"\n#EXTINF:4.0,\nseg1.ts?token=secret-token\n#EXTINF:4.0,\n/hls/abs/seg2.ts\n');
    }
    if (/^\/hls\/.+\.(ts|bin)$/.test(u.pathname)) { res.setHeader('Content-Type', 'video/mp2t'); return res.end('SEGMENT:' + u.pathname); }
    // Catch-up: like many panels, only the MPEG-TS form exists (HLS gives 404); the body is the test webm.
    if (/^\/timeshift\/test\/secret\/\d+\/\d{4}-\d\d-\d\d:\d\d-\d\d\/\d+\.ts$/.test(u.pathname)) return sendVideo(req, res);
    // "m3uonly" account: like some panels, the API answers empty and only get.php works.
    if (u.searchParams.get('username') === 'm3uonly') {
      if (u.pathname === '/get.php' && u.searchParams.get('password') === 'secret') {
        res.setHeader('Content-Type', 'audio/x-mpegurl');
        return res.end('#EXTM3U\n#EXTINF:-1 group-title="Liste",Liste Kanal 1\nhttp://127.0.0.1:1/live/1.ts\n#EXTINF:-1 group-title="Liste",Liste Kanal 2\nhttp://127.0.0.1:1/live/2.ts\n');
      }
      res.writeHead(200);
      return res.end();
    }
    if (u.pathname !== '/player_api.php') { res.writeHead(404); return res.end(); }
    const ok = u.searchParams.get('username') === 'test' && u.searchParams.get('password') === 'secret';
    const action = u.searchParams.get('action');
    res.setHeader('Content-Type', 'application/json');
    if (!action) {
      return res.end(JSON.stringify(ok
        ? { user_info: { auth: 1, status: 'Active', username: 'test', exp_date: String(Math.floor(Date.now() / 1000) + 86400 * 90), max_connections: '1', active_cons: '0' } }
        : { user_info: { auth: 0 } }));
    }
    if (!ok) return res.end('[]');
    if (action === 'get_live_categories') return res.end(JSON.stringify(cats));
    if (action === 'get_live_streams') return res.end(JSON.stringify(streams));
    if (action === 'get_vod_categories') return res.end(JSON.stringify(vodCats));
    if (action === 'get_vod_streams') return res.end(JSON.stringify(vods));
    if (action === 'get_vod_info') return res.end(JSON.stringify({ info: { plot: 'Kısa bir test filmi.', genre: 'Aksiyon', director: 'Test Yönetmen', cast: 'Oyuncu A, Oyuncu B', duration_secs: 90, releasedate: '2023-05-01' } }));
    if (action === 'get_series_categories') return res.end(JSON.stringify(seriesCats));
    if (action === 'get_series') return res.end(JSON.stringify(series));
    if (action === 'get_series_info') return res.end(JSON.stringify(seriesInfo));
    if (action === 'get_simple_data_table') return res.end(JSON.stringify({ epg_listings: dayTable(Number(u.searchParams.get('stream_id'))) }));
    if (action === 'get_short_epg') {
      const now = Math.floor(Date.now() / 1000);
      const b = (s) => Buffer.from(s).toString('base64');
      return res.end(JSON.stringify({ epg_listings: [
        { title: b('Akşam Haberleri'), start_timestamp: now - 1200, stop_timestamp: now + 2400 },
        { title: b('Gece Filmi'), start_timestamp: now + 2400, stop_timestamp: now + 9000 },
      ] }));
    }
    res.end('[]');
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}
