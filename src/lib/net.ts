import { isWebOS } from './platform';
import { getSettings } from './storage';
import { GATEWAY, GATEWAY_BASE } from './build';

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
      reject(new Error('webOS servis köprüsü bulunamadı'));
      return;
    }
    const bridge = new Bridge();
    const timer = window.setTimeout(() => reject(new Error('TV servisi yanıt vermedi')), 15000);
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
function tvHelper() {
  if (!helper) {
    helper = lunaCall<LunaStart>('start', {}).then((r) => {
      if (!r.returnValue || !r.port || !r.token) throw new Error(r.errorText || 'TV servisi başlatılamadı');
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

export async function getText(url: string, timeoutMs = 25000): Promise<string> {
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
    if (!res.ok) throw new HttpError(res.status, `Sunucu hata verdi (${res.status})`);
    return await res.text();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if ((e as Error).name === 'AbortError') throw new Error('Sunucu yanıt vermedi (zaman aşımı)');
    if (isWebOS) {
      helper = null;
      throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını ve sunucu adresini kontrol et.');
    }
    throw new Error(
      'Sunucuya ulaşılamadı. Tarayıcıda bu genelde sağlayıcının tarayıcı erişimine izin vermemesinden ya da http/https uyumsuzluğundan olur. TV uygulamasında bu sorun yaşanmaz.',
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getJSON<T>(url: string): Promise<T> {
  const text = await getText(url);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Sunucudan beklenmeyen yanıt geldi');
  }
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
