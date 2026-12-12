import { useSyncExternalStore } from 'react';

// Viewing preferences (device-local, no secrets).

export interface Prefs {
  /** Play the next episode automatically when one ends. */
  autoplayNext: boolean;
  /** Seek step for the remote / buttons, seconds. */
  seekInterval: number;
  /** Screen the app opens on. */
  startScreen: 'home' | 'live' | 'last';
}

const KEY = 'ptv.prefs.v1';
const DEFAULTS: Prefs = { autoplayNext: true, seekInterval: 10, startScreen: 'home' };
let cache: Prefs | null = null;
let version = 0;
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
  if (!cache) {
    try {
      cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    } catch {
      cache = { ...DEFAULTS };
    }
    // The player stored its seek interval separately before prefs existed.
    const old = Number(localStorage.getItem('ptv.seekInterval.v1'));
    if ([5, 10, 15, 30].indexOf(old) >= 0 && !localStorage.getItem(KEY)) cache!.seekInterval = old;
  }
  return cache!;
}

export function setPrefs(patch: Partial<Prefs>) {
  cache = { ...getPrefs(), ...patch };
  version++;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function usePrefs(): Prefs {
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
  return getPrefs();
}
