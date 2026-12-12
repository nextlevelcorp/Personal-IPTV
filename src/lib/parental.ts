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
  unlocked = false;
  emit();
}

export function checkPin(pin: string): boolean {
  const s = read();
  return !!s && hash(pin, s.salt) === s.hash;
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
