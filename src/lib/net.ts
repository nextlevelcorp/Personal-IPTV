import { isWebOS } from './platform';
import { getSettings } from './storage';
import { GATEWAY, GATEWAY_BASE } from './build';
import { maskHost } from './url';

// All provider API traffic goes through getText().
// - On the TV the request goes to our own background service (webos/service),
//   which listens on 127.0.0.1 only. IPTV panels rarely send CORS headers for a
//   packaged app, so the service makes the request instead.
// - In a browser it is a normal fetch, optionally through a relay the user owns
//   (needed when the page is https:// and the provider is http://).

const SERVICE_URI = 'luna://com.personaliptv.app.service/';

interface LunaStart {
  returnValue: boolean;
  port?: number;
  token?: string;
  errorText?: string;
}

function lunaCall<T>(method: string, params: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const Bridge = window.PalmServiceBridge;
    if (!Bridge) {
      reject(new Error('webOS servis köprüsü bulunamadı [kod: BRIDGE]'));
      return;
    }
    const bridge = new Bridge();
    const timer = window.setTimeout(() => reject(new Error('TV bağlantı servisi yanıt vermedi. Uygulamayı kapatıp yeniden aç. [kod: SVC-WAIT]')), 15000);
    bridge.onservicecallback = (msg: string) => {
      window.clearTimeout(timer);
      try {
        resolve(JSON.parse(msg) as T);
      } catch {
        reject(new Error('Servisten okunamayan yanıt'));
      }
    };
    bridge.call(SERVICE_URI + method, JSON.stringify(params));
  });
}

let helper: Promise<{ port: number; token: string }> | null = null;

// webOS stops an idle service after a few seconds; HTTP calls to it do not count as
// activity, an open subscription does. Hold one for as long as the app runs.
let keeper: InstanceType<NonNullable<Window['PalmServiceBridge']>> | null = null;
function holdServiceOpen() {
  const Bridge = window.PalmServiceBridge;
  if (keeper || !Bridge) return;
  keeper = new Bridge();
  keeper.onservicecallback = () => {};
  keeper.call(SERVICE_URI + 'keepAlive', JSON.stringify({ subscribe: true }));
}
function tvHelper() {
  if (!helper) {
    helper = lunaCall<LunaStart>('start', {}).then((r) => {
      if (!r.returnValue || !r.port || !r.token) throw new Error('TV bağlantı servisi başlatılamadı [kod: SVC-START' + (r.errorText ? ': ' + r.errorText : '') + ']');
      holdServiceOpen();
      return { port: r.port, token: r.token };
    });
    helper.catch(() => {
      helper = null;
    });
  }
  return helper;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function withRelay(url: string): string {
  if (GATEWAY) return url;
  const relay = getSettings().relayUrl.trim();
  if (!relay) return url;
  return relay.replace(/\/+$/, '') + '/?url=' + encodeURIComponent(url);
}

const SVC_MARK = 'PTV-SVC ';

/** Turns an HTTP failure into a Turkish sentence with a short code Utku can report back. */
export function explainFailure(status: number, body = ''): string {
  if (body.indexOf(SVC_MARK) === 0) {
    const m = body.slice(SVC_MARK.length);
    if (m === 'Upstream timeout') return 'Sunucu yanıt vermedi (zaman aşımı). Adresi ve portu kontrol et. [kod: T1]';
    if (m.indexOf('TLS') === 0) return 'Sunucunun güvenlik sertifikası doğrulanamadı. Adresi http:// ile dene. [kod: ' + m.replace(/\s+/g, '-') + ']';
    if (m.indexOf('DNS') === 0) return 'Sunucu adresi bulunamadı. Adreste yazım hatası olabilir. [kod: ' + m.replace(/\s+/g, '-') + ']';
    if (m.indexOf('ECONNREFUSED') >= 0)
      return 'Sunucu bağlantıyı kabul etmedi. Adreste port (ör. :8080) eksik ya da yanlış olabilir. [kod: REFUSED]';
    if (m.indexOf('HPE_') >= 0 || m.indexOf('Internal') === 0 || m === 'Bad upstream reply')
      return 'Sunucunun yanıtı okunamadı. Adres bir yönlendirme ya da kısa link ise asıl sunucu adresini dene. [kod: ' + m.replace(/\s+/g, '-') + ']';
    if (m.indexOf('Network') === 0) return 'Sunucuya bağlanılamadı. [kod: ' + m.replace(/\s+/g, '-') + ']';
    if (m.indexOf('Empty reply') === 0)
      return 'Sunucu boş yanıt verdi. Bu sunucular yanlış şifreye çoğu zaman böyle cevap verir: "Şifreyi göster" ile şifreyi harf harf kontrol et (büyük/küçük harf). [kod: EMPTY ' + m.slice(12) + ']';
    if (m === 'Bad URL') return 'Sunucu adresi okunamadı. http:// ile başlayan tam adresi yaz. [kod: URL]';
    if (m === 'Not allowed') return 'Bu adres bir Xtream sunucusu gibi görünmüyor. [kod: PATH]';
    return 'Bağlantı servisi hata verdi. [kod: ' + m.replace(/\s+/g, '-') + ']';
  }
  if (status === 401 || status === 403)
    return `Sağlayıcı girişi reddetti (${status}). Kullanıcı adı ve şifreyi büyük/küçük harfe dikkat ederek kontrol et. Hesap başka bir cihaza kilitliyse sağlayıcının izin vermesi gerekir.`;
  if (status === 400) return 'Sağlayıcı isteği kabul etmedi (400). Sunucu adresini kontrol et. [kod: 400]';
  if (status === 404) return 'Sunucu adresinde Xtream girişi bulunamadı (404). Adresi ve portu kontrol et.';
  if (status === 418) return 'Sağlayıcı bu uygulamanın bağlantısını reddetti (418). Denenen kimliklerin hiçbiri kabul edilmedi. [kod: 418]';
  if (status === 429) return 'Sağlayıcı çok fazla deneme nedeniyle geçici olarak engelledi (429). Birkaç dakika sonra dene.';
  if (status >= 500) return `Sağlayıcının sunucusu hata verdi (${status}). Biraz sonra tekrar dene.`;
  return `Sunucu hata verdi (${status})` + (body.trim() ? '. ' + describeReply(body) : '');
}

// Hosts the TV could only reach through the service's public-DNS fallback, and the
// address it found. Video on those hosts must use the address, as the TV's own
// player would ask the same (blocked) DNS.
const knownIps: Record<string, string> = {};

/** On the TV, swap a DNS-blocked host in a media URL for the address the service found. */
export function viaKnownIp(url: string): string {
  const m = /^(https?:\/\/)([^/:?#]+)(.*)$/i.exec(url);
  if (!m) return url;
  const ip = knownIps[m[2].toLowerCase()];
  return ip ? m[1] + ip + m[3] : url;
}

/** Set once a direct request from the TV's web engine worked: later calls go that way first. */
let preferDirect = false;
/** Why the last direct attempt failed (short, no URLs), shown in the error for diagnosis. */
let directNote = '';

/** On the TV, ask the server straight from the web engine (as other TV IPTV apps do).
 *  Works when the server allows it (CORS); returns null when it does not or the reply is empty. */
async function directText(url: string, timeoutMs: number): Promise<string | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  let timer = 0;
  try {
    const res = await Promise.race([
      fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
    if (!res.ok) {
      directNote = 'doğrudan: ' + res.status;
      return null;
    }
    const text = await res.text();
    if (!text.trim()) {
      directNote = 'doğrudan: boş';
      return null;
    }
    directNote = '';
    return text;
  } catch (e) {
    directNote = (e as Error).message === 'timeout' ? 'doğrudan: zaman aşımı' : 'doğrudan: engellendi';
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** On the TV, provider requests go one at a time: the panel answers parallel requests from
 *  one account with an empty body (seen with a 1-connection account). */
let tvQueue: Promise<unknown> = Promise.resolve();

export function getText(url: string, timeoutMs = 25000): Promise<string> {
  if (!(isWebOS && window.PalmServiceBridge)) return getTextNow(url, timeoutMs);
  const run = tvQueue.then(() => getTextNow(url, timeoutMs));
  tvQueue = run.catch(() => undefined);
  return run;
}

async function getTextNow(url: string, timeoutMs: number): Promise<string> {
  const tv = isWebOS && !!window.PalmServiceBridge;
  directNote = ''; // a note from an earlier request would mislead this one's error
  if (tv && preferDirect) {
    const d = await directText(url, timeoutMs);
    if (d !== null) return d;
  }
  let text: string;
  try {
    try {
      text = await getTextOnce(url, timeoutMs);
    } catch (e) {
      // The TV may have stopped and restarted the local service (new port): start it again once.
      if (isWebOS && /\[kod: LOCAL\]/.test((e as Error).message)) text = await getTextOnce(url, timeoutMs);
      else throw e;
    }
  } catch (e) {
    // Only when the service could not get any answer: an empty or refused one would just be
    // asked again (every extra request counts against the panel's flood limit).
    if (!tv || preferDirect || (e instanceof HttpError && /\[kod: (EMPTY|4\d\d)|\((4\d\d)\)/.test(e.message))) throw e;
    const d = await directText(url, timeoutMs);
    if (d === null) {
      if (directNote) (e as Error).message += ' · ' + directNote;
      throw e;
    }
    preferDirect = true;
    return d;
  }
  return text;
}

/** For error messages: how the direct route went, if it was tried. */
export function directHint(): string {
  return directNote ? ' · ' + directNote : '';
}

async function getTextOnce(url: string, timeoutMs: number): Promise<string> {
  let target = withRelay(url);
  if (isWebOS && window.PalmServiceBridge) {
    const h = await tvHelper();
    target = `http://127.0.0.1:${h.port}/fetch?t=${h.token}&url=${encodeURIComponent(url)}`;
  }
  // webOS 4.x (Chromium 53) has no AbortController: the timeout then races the request.
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      if (ctrl) ctrl.abort();
      const e = new Error('timeout');
      e.name = 'AbortError';
      reject(e);
    }, timeoutMs);
  });
  timeout.catch(() => {}); // the loser of the race must not raise "unhandled rejection"
  try {
    const res = await Promise.race([
      fetch(target, {
        signal: ctrl ? ctrl.signal : undefined,
        // The gateway session is a same-origin HttpOnly cookie; nothing else gets cookies.
        credentials: GATEWAY ? 'same-origin' : 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      }),
      timeout,
    ]);
    if (GATEWAY && res.status === 401) throw new HttpError(401, 'Oturum kapandı. Erişim şifreni tekrar gir.');
    if (!res.ok) {
      let body = '';
      if (isWebOS) {
        try {
          body = (await res.text()).slice(0, 200);
        } catch {
          /* ignore */
        }
      }
      let msg = explainFailure(res.status, body);
      // Which host failed (shortened), so a short link's target can be checked from a screenshot.
      if (body.indexOf(SVC_MARK) === 0) msg += ' (' + maskHost(url) + ')';
      throw new HttpError(res.status, msg);
    }
    const pair = res.headers.get('X-PTV-Ip');
    if (pair && pair.indexOf('=') > 0) {
      const [host, ip] = pair.split('=');
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) knownIps[host.toLowerCase()] = ip;
    }
    return await res.text();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if ((e as Error).name === 'AbortError') throw new Error('Sunucu yanıt vermedi (zaman aşımı) [kod: T2]');
    if (isWebOS) {
      helper = null;
      throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını ve sunucu adresini kontrol et. [kod: LOCAL]');
    }
    throw new Error(
      'Sunucuya ulaşılamadı. Tarayıcıda bu genelde sağlayıcının tarayıcı erişimine izin vermemesinden ya da http/https uyumsuzluğundan olur. TV uygulamasında bu sorun yaşanmaz.',
    );
  } finally {
    window.clearTimeout(timer);
  }
}

/** A provider may hand out a short link (tinyurl, bit.ly…) as the server address.
 *  On the TV, follow its redirects once and return where it really points. */
export async function resolveRedirects(url: string): Promise<string> {
  if (!(isWebOS && window.PalmServiceBridge)) return url;
  const ask = async () => {
    const h = await tvHelper();
    const res = await fetch(`http://127.0.0.1:${h.port}/resolve?t=${h.token}&url=${encodeURIComponent(url)}`, {
      credentials: 'omit',
      cache: 'no-store',
    });
    return (await res.json()) as { url?: string; error?: string };
  };
  let data: { url?: string; error?: string };
  try {
    data = await ask();
  } catch {
    helper = null; // the service may have been restarted: start it again once
    try {
      data = await ask();
    } catch {
      helper = null;
      throw new Error('TV bağlantı servisine ulaşılamadı. Uygulamayı kapatıp yeniden aç. [kod: LOCAL-R]');
    }
  }
  if (!data.url) throw new Error(explainFailure(502, SVC_MARK + (data.error || 'Upstream error')).replace('[kod: ', '[kod: KISA-LINK-'));
  return data.url;
}

export async function getJSON<T>(url: string): Promise<T> {
  const text = await getText(url);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      'Sunucudan beklenmeyen yanıt geldi. Adres bir Xtream sunucusu olmayabilir. [kod: JSON] ' +
        describeReply(text) + ' (' + maskHost(url) + ')' + directHint(),
    );
  }
}

/** A short, credential-free hint of what came back instead of JSON (page title or first words). */
export function describeReply(text: string): string {
  const t = text.trim();
  if (!t) return 'Yanıt: boş';
  const title = /<title[^>]*>([^<]{0,200})<\/title>/i.exec(t);
  let hint = title ? title[1] : t.replace(/<[^>]*>/g, ' ');
  hint = hint
    .replace(/https?:\/\/\S+/gi, '[adres]')
    .replace(/(username|password|user|pass)=[^&\s"']*/gi, '$1=…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return 'Yanıt: "' + (hint || t.slice(0, 1)) + '"';
}

/** Media (video/images) is loaded straight by the <video>/<img> element.
 *  In a https page with an http provider, route it via the relay too. */
export function mediaUrl(url: string): string {
  if (isWebOS) return url;
  const relay = getSettings().relayUrl.trim();
  if (relay && url.startsWith('http://') && location.protocol === 'https:') return withRelay(url);
  return url;
}

/** Posters and logos: in the gateway build, http:// images go through the
 *  user's Worker (iPhone Safari blocks http images on an https page). */
export function imageUrl(url: string | undefined): string | undefined {
  if (!url || !GATEWAY || !/^http:\/\//i.test(url)) return url;
  return GATEWAY_BASE + '/img?u=' + encodeURIComponent(url);
}

/** TV only: one request through the service and one straight from the web engine, with a full,
 *  credential-free account of each answer. For a photo when login fails in a way we cannot see. */
export async function diagnose(url: string, secrets: string[]): Promise<string> {
  const hide = (t: string) => {
    let out = t;
    for (const s of secrets) if (s) out = out.split(s).join('•••').split(encodeURIComponent(s)).join('•••');
    return out.replace(/[\u0000-\u0008\u000b-\u001f]/g, '·');
  };
  const lines: string[] = ['Sürüm ' + __APP_VERSION__ + ' · ' + maskHost(url)];
  // 1) Through the TV service (Node.js), one request, phone-browser identity.
  try {
    const h = await tvHelper();
    const res = await fetch(`http://127.0.0.1:${h.port}/diag?t=${h.token}&url=${encodeURIComponent(url)}`, { credentials: 'omit', cache: 'no-store' });
    const r = (await res.json()) as Record<string, unknown>;
    lines.push('— Servis —');
    if (r.error) lines.push('hata: ' + String(r.error));
    else {
      lines.push(`durum: ${r.status} · HTTP/${r.httpVersion} · ${r.rawBytes} bayt · ${r.ms} ms · ${String(r.ra).indexOf(':') >= 0 ? 'IPv6' : 'IPv4'}`);
      const hd = (r.headers || {}) as Record<string, string>;
      for (const k of Object.keys(hd)) if (k !== 'set-cookie') lines.push(`  ${k}: ${String(hd[k]).slice(0, 80)}`);
      lines.push('gövde: ' + (String(r.body || '').trim() ? JSON.stringify(String(r.body).slice(0, 300)) : '(boş)'));
    }
  } catch (e) {
    lines.push('— Servis — ulaşılamadı: ' + (e as Error).message);
  }
  // 2) Straight from the web engine, one request.
  lines.push('— Doğrudan —');
  try {
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    const text = await res.text();
    lines.push(`durum: ${res.status} · ${text.length} karakter · tür: ${res.headers.get('content-type') || '-'}`);
    lines.push('gövde: ' + (text.trim() ? JSON.stringify(text.slice(0, 300)) : '(boş)'));
  } catch (e) {
    lines.push('engellendi: ' + (e as Error).message);
  }
  return hide(lines.join('\n'));
}

/** TV only: the first part (≤1 MB) of a film/episode file, for the track names in its header. */
export async function fileHead(url: string): Promise<Uint8Array | null> {
  if (!(isWebOS && window.PalmServiceBridge)) return null;
  try {
    const h = await tvHelper();
    const res = await fetch(`http://127.0.0.1:${h.port}/head?t=${h.token}&url=${encodeURIComponent(url)}`, { credentials: 'omit', cache: 'no-store' });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}
