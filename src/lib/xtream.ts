import { getJSON, getText } from './net';
import type { AccountInfo, Category, Channel, EpgEntry, LiveLibrary } from './types';
import { parseM3U } from './m3u';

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
    return `${u.protocol}//${u.host}`;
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

function api(c: XtreamCreds, params: Record<string, string> = {}): string {
  const q = new URLSearchParams({ username: c.username, password: c.password, ...params });
  return `${c.server}/player_api.php?${q.toString()}`;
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

export async function login(c: XtreamCreds): Promise<AccountInfo> {
  const data = await getJSON<XUserInfo>(api(c));
  if (!data || !data.user_info || Number(data.user_info.auth) !== 1) {
    throw new Error('Kullanıcı adı veya şifre hatalı');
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
}

export async function loadLive(c: XtreamCreds): Promise<LiveLibrary> {
  const [info, cats, streams] = await Promise.all([
    login(c),
    getJSON<XCategory[]>(api(c, { action: 'get_live_categories' })),
    getJSON<XLiveStream[]>(api(c, { action: 'get_live_streams' })),
  ]);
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
    logo: s.stream_icon || undefined,
    categoryId: s.category_id != null ? String(s.category_id) : '',
    // HLS output plays natively on webOS and iOS, and via hls.js elsewhere.
    url: `${c.server}/live/${u}/${p}/${s.stream_id}.m3u8`,
    streamId: Number(s.stream_id),
    epgId: s.epg_channel_id || undefined,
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
