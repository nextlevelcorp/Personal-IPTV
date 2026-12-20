import { getJSON, getText, imageUrl, resolveRedirects } from '../lib/net';
import type {
  AccountInfo, Catalog, Category, Channel, EpgEntry, Episode, LiveLibrary, MovieDetail, SeriesDetail, SeriesItem, VodItem,
} from '../lib/types';
import { parseM3U } from './m3u';
import { safeHttpUrl } from '../lib/url';

export interface XtreamCreds {
  server: string;
  username: string;
  password: string;
}

/** Accepts "host:port", "http://host:port/", or a full player_api/get.php URL. */
export function normalizeServer(input: string): string {
  let s = input.trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    // Keep a sub-folder (http://host/panel), drop a pasted API file name and the query.
    const path = u.pathname.replace(/\/[^/]*\.php$/i, '').replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${path}`;
  } catch {
    return s.replace(/\/+$/, '');
  }
}

/** If the user pasted an Xtream style M3U link (get.php?username=..&password=..),
 *  pull the credentials out so we can use the richer Xtream API instead. */
export function credsFromM3uUrl(url: string): XtreamCreds | null {
  try {
    const u = new URL(url.trim());
    const username = u.searchParams.get('username');
    const password = u.searchParams.get('password');
    if (username && password && /get\.php$/i.test(u.pathname)) {
      return { server: `${u.protocol}//${u.host}`, username, password };
    }
  } catch {
    /* not a URL */
  }
  return null;
}

/** username=..&password=.. by hand: the TV's web engine (Chromium 53) does not accept an
 *  object passed to the URLSearchParams constructor (Chrome 61+) and turned the whole query into
 *  "%5Bobject+Object%5D=", so the panel never saw the account and answered empty. */
export function queryString(params: Record<string, string>): string {
  return Object.keys(params)
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
    .join('&');
}

export function api(c: XtreamCreds, params: Record<string, string> = {}): string {
  return `${c.server}/player_api.php?${queryString({ username: c.username, password: c.password, ...params })}`;
}

interface XUserInfo {
  user_info?: {
    auth?: number;
    status?: string;
    username?: string;
    exp_date?: string | number | null;
    max_connections?: string | number;
    active_cons?: string | number;
  };
}

function toInfo(u: XUserInfo['user_info']): AccountInfo {
  const exp = u?.exp_date ? Number(u.exp_date) : 0;
  return {
    username: u?.username,
    status: u?.status,
    expiresAt: exp > 0 ? new Date(exp * 1000) : null,
    maxConnections: u?.max_connections != null ? Number(u.max_connections) : undefined,
    activeConnections: u?.active_cons != null ? Number(u.active_cons) : undefined,
  };
}

/** Hosts that are only link shorteners / redirectors, never an IPTV panel. */
const SHORTENER = /(^|\.)(tinyurl\.com|bit\.ly|t\.ly|cutt\.ly|is\.gd|v\.gd|rebrand\.ly|shorturl\.at|tiny\.cc|ow\.ly|rb\.gy|s\.id|goo\.su|clck\.ru)$/i;

export function isShortLink(server: string): boolean {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(server.trim());
  return !!m && SHORTENER.test(m[1]);
}

/** Turns a short-link server address into the panel it points to (TV only; elsewhere unchanged). */
/** Other likely addresses of the same panel: the other scheme, and the common panel port 8080. */
export function serverVariants(server: string): string[] {
  const m = /^(https?):\/\/([^/:?#]+)(?::(\d+))?(\/[^?#]*)?$/i.exec(server.trim());
  if (!m) return [];
  const scheme = m[1].toLowerCase();
  const other = scheme === 'http' ? 'https' : 'http';
  const host = m[2];
  const path = (m[4] || '').replace(/\/+$/, '');
  const out: string[] = [];
  const add = (sch: string, port?: string) => {
    const u = sch + '://' + host + (port ? ':' + port : '') + path;
    if (u !== server.replace(/\/+$/, '') && out.indexOf(u) < 0) out.push(u);
  };
  if (m[3]) {
    add(other, m[3]);
  } else {
    // Only the likeliest one: every try counts against the panel's flood limit.
    add(scheme, '8080');
  }
  return out;
}

export async function resolveServer(server: string): Promise<string> {
  if (!isShortLink(server)) return server;
  const finalUrl = await resolveRedirects(server);
  // Other players use only the host the link points to; a path there (a portal page,
  // /c/ for set-top boxes…) is not where the Xtream API lives.
  const m = /^(https?:\/\/[^/?#]+)/i.exec(finalUrl.trim());
  const real = normalizeServer(m ? m[1] : finalUrl);
  if (isShortLink(real)) throw new Error('Kısa link bir sunucuya yönlendirmedi. Sağlayıcıdan asıl sunucu adresini iste. [kod: KISA-LINK]');
  return real;
}

export async function login(c: XtreamCreds): Promise<AccountInfo> {
  const data = await getJSON<XUserInfo>(api(c));
  if (!data || !data.user_info || Number(data.user_info.auth) !== 1) {
    throw new Error('Kullanıcı adı veya şifre hatalı. Büyük/küçük harflere dikkat et. [kod: AUTH]');
  }
  const st = (data.user_info.status || '').toLowerCase();
  if (st && st !== 'active') throw new Error(`Hesap durumu: ${data.user_info.status}`);
  return toInfo(data.user_info);
}

interface XCategory {
  category_id: string | number;
  category_name: string;
}
interface XLiveStream {
  num?: number | string;
  name: string;
  stream_id: number | string;
  stream_icon?: string;
  epg_channel_id?: string | null;
  category_id?: string | number | null;
  tv_archive?: number | string;
  tv_archive_duration?: number | string;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Names the step in an error, so a photo of it says which request failed. */
async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    (e as Error).message += ' · adım: ' + name;
    throw e;
  }
}

export async function loadLive(c: XtreamCreds): Promise<LiveLibrary> {
  // One request at a time: this kind of panel answers parallel requests from one account
  // (max 1 connection) with an empty body, and bans an address that sends bursts.
  const info = await step('giriş', () => login(c));
  await pause(400);
  const cats = await step('kategoriler', () => getJSON<XCategory[]>(api(c, { action: 'get_live_categories' })));
  await pause(400);
  const streams = await step('kanallar', () => getJSON<XLiveStream[]>(api(c, { action: 'get_live_streams' })));
  const categories: Category[] = (Array.isArray(cats) ? cats : []).map((x) => ({
    id: String(x.category_id),
    name: x.category_name,
  }));
  const u = encodeURIComponent(c.username);
  const p = encodeURIComponent(c.password);
  const channels: Channel[] = (Array.isArray(streams) ? streams : []).map((s, i) => ({
    id: 'x' + s.stream_id,
    num: Number(s.num) || i + 1,
    name: (s.name || '').trim(),
    logo: imageUrl(safeHttpUrl(s.stream_icon)),
    categoryId: s.category_id != null ? String(s.category_id) : '',
    // HLS output plays natively on webOS and iOS, and via hls.js elsewhere.
    url: `${c.server}/live/${u}/${p}/${s.stream_id}.m3u8`,
    streamId: Number(s.stream_id),
    epgId: s.epg_channel_id || undefined,
    archiveDays: Number(s.tv_archive) === 1 ? Number(s.tv_archive_duration) || 1 : 0,
  }));
  return { info, categories, channels };
}

function b64(s: string): string {
  try {
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return s;
  }
}

interface XEpg {
  epg_listings?: {
    title: string;
    description?: string;
    start_timestamp: string | number;
    stop_timestamp: string | number;
  }[];
}

export async function shortEpg(c: XtreamCreds, streamId: number, limit = 4): Promise<EpgEntry[]> {
  const data = await getJSON<XEpg>(api(c, { action: 'get_short_epg', stream_id: String(streamId), limit: String(limit) }));
  return (data.epg_listings || []).map((e) => ({
    title: b64(e.title),
    description: e.description ? b64(e.description) : undefined,
    start: new Date(Number(e.start_timestamp) * 1000),
    end: new Date(Number(e.stop_timestamp) * 1000),
  }));
}

export async function loadM3U(url: string): Promise<LiveLibrary> {
  const text = await getText(url.trim(), 60000);
  return parseM3U(text);
}

// ---------------- Movies & series ----------------


interface XVod {
  stream_id: number | string;
  name: string;
  stream_icon?: string;
  category_id?: string | number | null;
  rating?: string | number;
  rating_5based?: string | number;
  container_extension?: string;
  added?: string | number;
  year?: string;
}
interface XSeries {
  series_id: number | string;
  name: string;
  cover?: string;
  category_id?: string | number | null;
  rating?: string | number;
  plot?: string;
  releaseDate?: string;
  release_date?: string;
  year?: string;
}

const num = (v: unknown) => {
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : undefined;
};
const yearOf = (...vals: (string | undefined)[]) => {
  for (const v of vals) {
    const m = v && String(v).match(/(19|20)\d{2}/);
    if (m) return m[0];
  }
  return undefined;
};

export async function loadMovies(c: XtreamCreds): Promise<Catalog<VodItem>> {
  const cats = await getJSON<XCategory[]>(api(c, { action: 'get_vod_categories' }));
  await pause(400);
  const list = await getJSON<XVod[]>(api(c, { action: 'get_vod_streams' }));
  return {
    categories: (Array.isArray(cats) ? cats : []).map((x) => ({ id: String(x.category_id), name: x.category_name })),
    items: (Array.isArray(list) ? list : []).map((v) => ({
      id: 'v' + v.stream_id,
      streamId: Number(v.stream_id),
      name: (v.name || '').trim(),
      poster: imageUrl(safeHttpUrl(v.stream_icon)),
      categoryId: v.category_id != null ? String(v.category_id) : '',
      rating: num(v.rating),
      year: yearOf(v.year, v.name),
      ext: v.container_extension || 'mp4',
      added: num(v.added),
    })),
  };
}

export async function loadSeries(c: XtreamCreds): Promise<Catalog<SeriesItem>> {
  const cats = await getJSON<XCategory[]>(api(c, { action: 'get_series_categories' }));
  await pause(400);
  const list = await getJSON<XSeries[]>(api(c, { action: 'get_series' }));
  return {
    categories: (Array.isArray(cats) ? cats : []).map((x) => ({ id: String(x.category_id), name: x.category_name })),
    items: (Array.isArray(list) ? list : []).map((s) => ({
      id: 's' + s.series_id,
      seriesId: Number(s.series_id),
      name: (s.name || '').trim(),
      poster: imageUrl(safeHttpUrl(s.cover)),
      categoryId: s.category_id != null ? String(s.category_id) : '',
      rating: num(s.rating),
      year: yearOf(s.year, s.releaseDate, s.release_date),
      plot: s.plot || undefined,
    })),
  };
}

function parseDuration(info: { duration_secs?: unknown; duration?: unknown }): number | undefined {
  const secs = num(info.duration_secs);
  if (secs) return secs;
  const d = typeof info.duration === 'string' ? info.duration.split(':').map(Number) : [];
  if (d.length === 3 && d.every((x) => isFinite(x))) return d[0] * 3600 + d[1] * 60 + d[2] || undefined;
  return undefined;
}

const firstOf = (v: unknown): string | undefined =>
  Array.isArray(v) ? (v[0] as string | undefined) : typeof v === 'string' && v ? v : undefined;

export async function movieDetail(c: XtreamCreds, streamId: number): Promise<MovieDetail> {
  const data = await getJSON<{ info?: any }>(api(c, { action: 'get_vod_info', vod_id: String(streamId) }));
  const i = data && data.info ? data.info : {};
  return {
    plot: i.plot || i.description || undefined,
    genre: i.genre || undefined,
    cast: i.cast || i.actors || undefined,
    director: i.director || undefined,
    durationSec: parseDuration(i),
    backdrop: imageUrl(safeHttpUrl(firstOf(i.backdrop_path))),
    year: yearOf(i.releasedate, i.release_date),
  };
}

export async function seriesDetail(c: XtreamCreds, seriesId: number): Promise<SeriesDetail> {
  const data = await getJSON<{ info?: any; seasons?: any[]; episodes?: Record<string, any[]> | any[] }>(
    api(c, { action: 'get_series_info', series_id: String(seriesId) }),
  );
  const info = (data && data.info) || {};
  const names = new Map<number, string>();
  for (const s of data.seasons || []) if (s && s.season_number != null) names.set(Number(s.season_number), s.name);
  // Some panels return episodes as an object keyed by season, others as an array of arrays.
  const groups: unknown[][] = Array.isArray(data.episodes)
    ? (data.episodes as unknown[][])
    : Object.values(data.episodes || {});
  const seasons = new Map<number, Episode[]>();
  for (const group of groups) {
    for (const raw of group || []) {
          const e = raw as any;
      const season = Number(e.season) || 1;
      const ep: Episode = {
        id: 'e' + e.id,
        episodeId: String(e.id),
        season,
        num: Number(e.episode_num) || 0,
        title: (e.title || '').trim(),
        ext: e.container_extension || 'mp4',
        plot: e.info?.plot || undefined,
        still: imageUrl(safeHttpUrl(e.info?.movie_image)),
        durationSec: e.info ? parseDuration(e.info) : undefined,
      };
      if (!seasons.has(season)) seasons.set(season, []);
      seasons.get(season)!.push(ep);
    }
  }
  return {
    plot: info.plot || undefined,
    genre: info.genre || undefined,
    cast: info.cast || undefined,
    backdrop: imageUrl(safeHttpUrl(firstOf(info.backdrop_path))),
    seasons: [...seasons.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([season, episodes]) => ({
        season,
        name: names.get(season) || `${season}. Sezon`,
        episodes: episodes.sort((a, b) => a.num - b.num),
      })),
  };
}

export function movieUrl(c: XtreamCreds, v: VodItem) {
  return `${c.server}/movie/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${v.streamId}.${v.ext}`;
}
export function episodeUrl(c: XtreamCreds, e: Episode) {
  return `${c.server}/series/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${e.episodeId}.${e.ext}`;
}

// ---------------- Full EPG & catch-up ----------------

interface XEpgFull {
  epg_listings?: {
    title: string;
    description?: string;
    start?: string;
    end?: string;
    start_timestamp: string | number;
    stop_timestamp: string | number;
    has_archive?: number | string;
  }[];
}

/** All programmes the panel knows for a channel (usually past days + today + tomorrow). */
export async function fullEpg(c: XtreamCreds, streamId: number): Promise<EpgEntry[]> {
  const data = await getJSON<XEpgFull>(api(c, { action: 'get_simple_data_table', stream_id: String(streamId) }));
  return (data && Array.isArray(data.epg_listings) ? data.epg_listings : [])
    .map((e) => ({
      title: b64(e.title),
      description: e.description ? b64(e.description) : undefined,
      start: new Date(Number(e.start_timestamp) * 1000),
      end: new Date(Number(e.stop_timestamp) * 1000),
      hasArchive: Number(e.has_archive) === 1,
      startRaw: e.start,
    }))
    .filter((e) => isFinite(e.start.getTime()) && e.end > e.start)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** "2026-12-12 20:00:00" -> "2026-12-12:20-00" (the panel's own time zone is kept). */
export function timeshiftStart(raw: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(raw || '');
  return m ? `${m[1]}:${m[2]}-${m[3]}` : null;
}

/** Catch-up URL for a past programme, or null if the programme has no usable start time. */
export function catchupUrl(c: XtreamCreds, streamId: number, p: EpgEntry, ext: 'ts' | 'm3u8' = 'ts'): string | null {
  const start = p.startRaw ? timeshiftStart(p.startRaw) : null;
  if (!start) return null;
  const minutes = Math.max(1, Math.round((p.end.getTime() - p.start.getTime()) / 60000));
  return `${c.server}/timeshift/${encodeURIComponent(c.username)}/${encodeURIComponent(c.password)}/${minutes}/${start}/${streamId}.${ext}`;
}

/** Whether a programme can be watched from the archive right now. */
export function isArchived(p: EpgEntry, archiveDays: number, now = Date.now()): boolean {
  if (!archiveDays || !p.hasArchive) return false;
  if (p.end.getTime() > now) return false;
  return now - p.start.getTime() <= archiveDays * 86400000;
}
