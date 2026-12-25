import type { Playable } from './types';
import { redactUrl } from './url';

// Watch progress for movies and episodes, kept only on this device.
// Used for "continue where you left off" and progress bars on posters/episodes.

export interface Progress {
  key: string;
  pos: number; // seconds
  dur: number; // seconds
  at: number; // last update (ms)
  item: Playable;
  /** Removed from "continue watching" by the user; watching it again brings it back. */
  hidden?: boolean;
}

const KEY = 'ptv.progress.v1';
const MAX = 300;
let cache: Record<string, Progress> | null = null;

function all(): Record<string, Progress> {
  if (!cache) {
    try {
      cache = JSON.parse(localStorage.getItem(KEY) || '{}');
      // Older versions stored the stream URL (with credentials) here: drop it.
      let dirty = false;
      for (const k of Object.keys(cache!)) {
        const it = cache![k].item;
        if (it && it.url && redactUrl(it.url) !== it.url) {
          cache![k].item = { ...it, url: '' };
          dirty = true;
        }
      }
      if (dirty) localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      cache = {};
    }
  }
  return cache!;
}

function persist() {
  const map = all();
  const keys = Object.keys(map);
  if (keys.length > MAX) {
    keys.sort((a, b) => map[a].at - map[b].at);
    for (const k of keys.slice(0, keys.length - MAX)) delete map[k];
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** Fraction watched after which an item counts as finished. */
export const DONE_AT = 0.94;

export function getProgress(key: string): Progress | undefined {
  return all()[key];
}

export function isFinished(p?: Progress) {
  return !!p && p.dur > 0 && p.pos / p.dur >= DONE_AT;
}

/** Resume position, or 0 if not started / finished / only a few seconds in. */
export function resumeAt(key: string): number {
  const p = all()[key];
  if (!p || isFinished(p) || p.pos < 15) return 0;
  return Math.max(0, p.pos - 3);
}

export function saveProgress(item: Playable, pos: number, dur: number) {
  if (item.kind === 'live' || !isFinite(dur) || dur <= 0) return;
  // Never persist a URL that carries credentials; `ref` rebuilds it at play time.
  const safe: Playable = redactUrl(item.url) === item.url ? item : { ...item, url: '' };
  all()[item.key] = { key: item.key, pos, dur, at: Date.now(), item: safe };
  persist();
}

export function clearProgress(key: string) {
  delete all()[key];
  persist();
}

/** One film, or one series with all its episodes. */
function showOf(p: Progress) {
  return p.item.kind === 'episode' && p.item.seriesId != null ? 'series:' + p.item.seriesId : p.key;
}

/** An episode that is not the final one of its series. */
function hasNext(p: Progress) {
  return p.item.kind === 'episode' && p.item.seriesId != null && !p.item.last;
}

/** The episode of a series that was watched last (finished or not). */
export function lastEpisode(seriesId: number): Progress | undefined {
  return Object.values(all())
    .filter((p) => p.item.seriesId === seriesId && p.pos >= 15)
    .sort((a, b) => b.at - a.at)[0];
}

/**
 * Started but not finished, newest first. A series shows only the episode watched last;
 * if that one is finished it stays, so the next episode is one click away.
 */
export function continueWatching(limit = 20): Progress[] {
  const seen: Record<string, boolean> = {};
  return Object.values(all())
    .filter((p) => p.pos >= 15)
    .sort((a, b) => b.at - a.at)
    .filter((p) => {
      const show = showOf(p);
      if (seen[show]) return false;
      seen[show] = true;
      return !p.hidden && (!isFinished(p) || hasNext(p));
    })
    .slice(0, limit);
}

/** Take one film or series off "continue watching". Positions and watched marks stay. */
export function hideFromContinue(key: string) {
  const target = all()[key];
  if (!target) return;
  const show = showOf(target);
  for (const p of Object.values(all())) if (showOf(p) === show) p.hidden = true;
  persist();
}

export function hideAllFromContinue() {
  for (const p of Object.values(all())) p.hidden = true;
  persist();
}

export function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
}

/** Forget all watch history on this device. */
export function clearAllProgress() {
  cache = {};
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
