import { useSyncExternalStore } from 'react';

// Parental lock: categories whose names look adult are hidden behind a 4-digit
// PIN. The PIN is stored salted and hashed (a 4-digit PIN cannot be truly
// protected on the device; the hash only keeps it from being read at a glance).

const KEY = 'ptv.parental.v1';
const ADULT = /(\+\s?18|18\s?\+|\bxxx\b|adult|yetişkin|yetiskin|erotik|erotic|porn|\bsexy?\b)/i;

interface Stored {
  salt: string;
  hash: string;
}

let unlocked = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

function read(): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && s.salt && s.hash ? s : null;
  } catch {
    return null;
  }
}

function hash(pin: string, salt: string) {
  // FNV-1a over salt+pin, repeated: enough to avoid storing the PIN in clear text.
  let h = 0x811c9dc5;
  const s = salt + ':' + pin;
  for (let r = 0; r < 2000; r++) {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= r;
  }
  return h.toString(16);
}

export const isAdultName = (name: string) => ADULT.test(name);
export const hasPin = () => !!read();
export const isUnlocked = () => !hasPin() || unlocked;

/** True when content of this category must be hidden right now. */
export const isLockedCategory = (name: string) => hasPin() && !unlocked && isAdultName(name);

export function setPin(pin: string) {
  const salt = Math.random().toString(36).slice(2, 10);
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: hash(pin, salt) }));
  unlocked = false;
  emit();
}

export function removePin() {
  localStorage.removeItem(KEY);
  saveFail({ n: 0, until: 0 });
  unlocked = false;
  emit();
}

// A 4-digit PIN has only 10,000 values: after 5 wrong tries, wait (1 min, then longer).
// Kept in storage so closing and reopening the app does not reset it.
const KEY_FAIL = 'ptv.parental.fail';
function failState(): { n: number; until: number } {
  try {
    const f = JSON.parse(localStorage.getItem(KEY_FAIL) || 'null');
    return f && typeof f.n === 'number' ? f : { n: 0, until: 0 };
  } catch {
    return { n: 0, until: 0 };
  }
}
function saveFail(f: { n: number; until: number }) {
  try {
    if (f.n) localStorage.setItem(KEY_FAIL, JSON.stringify(f));
    else localStorage.removeItem(KEY_FAIL);
  } catch {
    /* ignore */
  }
}

/** Seconds until the PIN may be tried again (0 = now). */
export function pinWaitSeconds(now = Date.now()): number {
  return Math.max(0, Math.ceil((failState().until - now) / 1000));
}

/** The message to show for a wrong or blocked try. */
export function pinFailMessage(): string {
  const s = pinWaitSeconds();
  return s ? `Çok fazla yanlış deneme. ${s} saniye sonra tekrar dene.` : 'PIN yanlış, tekrar dene';
}

export function checkPin(pin: string): boolean {
  const s = read();
  if (!s || pinWaitSeconds() > 0) return false;
  if (hash(pin, s.salt) === s.hash) {
    saveFail({ n: 0, until: 0 });
    return true;
  }
  const f = failState();
  const n = f.n + 1;
  // 5th wrong try: 1 minute; each further one doubles it, up to 1 hour.
  const wait = n >= 5 ? Math.min(3600, 60 * Math.pow(2, n - 5)) * 1000 : 0;
  saveFail({ n, until: wait ? Date.now() + wait : 0 });
  return false;
}

/** Unlock for this app session (until restart or lock()). */
export function unlock(pin: string): boolean {
  if (!checkPin(pin)) return false;
  unlocked = true;
  emit();
  return true;
}

export function lock() {
  unlocked = false;
  emit();
}

export function useParental() {
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => version,
    () => version,
  );
  return { hasPin: hasPin(), unlocked: isUnlocked() };
}

/** Ids of the categories that are hidden right now. */
export function lockedIds(categories: { id: string; name: string }[]): Set<string> {
  const out = new Set<string>();
  if (!hasPin() || unlocked) return out;
  for (const c of categories) if (isAdultName(c.name)) out.add(c.id);
  return out;
}
