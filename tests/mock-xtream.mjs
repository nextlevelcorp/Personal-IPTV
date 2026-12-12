// A fake Xtream Codes panel for local tests. No real provider is contacted.
import http from 'node:http';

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
}));

export function startMock(port = 8089) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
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
