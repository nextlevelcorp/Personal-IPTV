// Everything is stored only on this device (localStorage). Nothing is sent
// anywhere except to the IPTV provider the user configured.

export type Account =
  | { kind: 'xtream'; server: string; username: string; password: string }
  /** plain: use the list only, never the Xtream API (for panels that answer only get.php). */
  | { kind: 'm3u'; url: string; plain?: boolean }
  | { kind: 'demo' };

export interface Settings {
  /** Optional https relay the user owns, for iPhone / GitHub Pages with an http:// provider. */
  relayUrl: string;
}

const KEY_ACCOUNT = 'ptv.account.v1';
const KEY_SETTINGS = 'ptv.settings.v1';
const KEY_LAST = 'ptv.lastChannel.v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the app keeps working for this session */
  }
}

/**
 * Credentials are remembered only on the TV, and only when the user ticks
 * "Bu cihazda hatırla" (docs/SECURITY.md, decision ADR-006). A phone or a browser
 * can be lost and its storage is not a safe vault, so there they live in memory only.
 */
export function canRememberCredentials() {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('is-tv');
}

export const loadAccount = () => read<Account | null>(KEY_ACCOUNT, null);
export const saveAccount = (a: Account) => write(KEY_ACCOUNT, a);
/** TV only, opt-in ("Bu cihazda hatırla"): the login form as last typed, kept even when the
 *  login failed, so a new app version or a retry does not mean typing it all again. */
export interface LoginDraft { mode: 'xtream' | 'm3u'; server: string; username: string; password: string; m3u: string }
const KEY_DRAFT = 'ptv.loginDraft';
export const loadLoginDraft = () => (canRememberCredentials() ? read<LoginDraft | null>(KEY_DRAFT, null) : null);
export const saveLoginDraft = (d: LoginDraft) => {
  if (canRememberCredentials()) write(KEY_DRAFT, d);
};
export const clearLoginDraft = () => localStorage.removeItem(KEY_DRAFT);
export const clearAccount = () => {
  localStorage.removeItem(KEY_DRAFT);
  localStorage.removeItem(KEY_ACCOUNT);
  localStorage.removeItem(KEY_LAST);
};

let settingsCache: Settings | null = null;
export function getSettings(): Settings {
  if (!settingsCache) settingsCache = { relayUrl: '', ...read<Partial<Settings>>(KEY_SETTINGS, {}) };
  return settingsCache;
}
export function saveSettings(s: Settings) {
  settingsCache = s;
  write(KEY_SETTINGS, s);
}

export const loadLastChannel = () => read<string | null>(KEY_LAST, null);
export const saveLastChannel = (id: string) => write(KEY_LAST, id);
