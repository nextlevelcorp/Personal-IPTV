import type { Account } from './storage';
import { GATEWAY_BASE } from './build';

// Talking to the user's own Worker (relay/src/worker.js). The phone only ever
// holds "_" placeholders; the Worker fills in the real provider account.

export function gatewayAccount(): Account {
  return { kind: 'xtream', server: location.origin + GATEWAY_BASE, username: '_', password: '_' };
}

export function isGatewayAccount(a: Account | null): boolean {
  return !!a && a.kind === 'xtream' && a.server === location.origin + GATEWAY_BASE && a.username === '_';
}

async function post(path: string, body?: unknown) {
  return fetch(GATEWAY_BASE + path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function gatewayLogin(password: string): Promise<void> {
  let res: Response;
  try {
    res = await post('/login', { password });
  } catch {
    throw new Error('Aktarıcıya ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  if (res.ok) return;
  let msg = 'Giriş yapılamadı';
  try {
    msg = (await res.json()).error || msg;
  } catch {
    /* keep default */
  }
  throw new Error(msg);
}

export async function gatewayLogout(): Promise<void> {
  try {
    await post('/logout');
  } catch {
    /* offline: the cookie expires on its own */
  }
}

export type VideoCheck = 'ok' | 'no-https' | 'unreachable' | 'unknown';

/** Can this phone play video straight from the provider over https? */
export async function checkVideo(): Promise<VideoCheck> {
  try {
    const s = await fetch(GATEWAY_BASE + '/status', { credentials: 'same-origin', cache: 'no-store' });
    if (!s.ok) return 'unknown';
    if (!(await s.json()).https) return 'no-https';
  } catch {
    return 'unknown';
  }
  try {
    // Redirects to the provider's https address; an opaque answer means it is
    // reachable with a valid certificate, a network error means it is not.
    await fetch(GATEWAY_BASE + '/probe', { mode: 'no-cors', credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer' });
    return 'ok';
  } catch {
    return 'unreachable';
  }
}

export const VIDEO_CHECK_TEXT: Record<VideoCheck, string> = {
  ok: 'Video sağlayıcıdan doğrudan https ile geliyor',
  'no-https': 'Sağlayıcın video için https sunmuyor; videolar iPhone\'da açılmaz',
  unreachable: 'Sağlayıcının https adresine ulaşılamadı; videolar iPhone\'da açılmayabilir',
  unknown: 'Kontrol edilemedi',
};
