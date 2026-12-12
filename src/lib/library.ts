import { useSyncExternalStore } from 'react';
import type { SeriesItem, VodItem } from './types';

// The user's own lists, kept only on this device: favourite channels / films /
// series and recently watched channels. Items are stored as small snapshots
// (name, poster, ids) so the home screen can draw them without loading catalogs.
// No stream URLs and no credentials are stored here.

const KEY = 'ptv.library.v1';
const MAX_RECENT = 20;

export type FavKind = 'movie' | 'series';
export interface FavItem {
  kind: FavKind;
  id: string;
  at: number;
  item: VodItem | SeriesItem;
}

interface State {
  channels: string[];
  recent: string[];
  items: FavItem[];
}

let state: State | null = null;
let version = 0;
const listeners = new Set<() => void>();

function load(): State {
  if (!state) {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      state = {
        channels: Array.isArray(raw.channels) ? raw.channels : [],
        recent: Array.isArray(raw.recent) ? raw.recent : [],
        items: Array.isArray(raw.items) ? raw.items : [],
      };
    } catch {
      state = { channels: [], recent: [], items: [] };
    }
  }
  return state!;
}

function commit(next: State) {
  state = next;
  version++;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full: keep in memory */
  }
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Re-renders the caller whenever favourites or recents change. */
export function useLibrary(): State {
  useSyncExternalStore(subscribe, () => version, () => version);
  return load();
}

export const favChannelIds = () => load().channels;
export const isFavChannel = (id: string) => load().channels.indexOf(id) >= 0;
export function toggleFavChannel(id: string): boolean {
  const s = load();
  const on = s.channels.indexOf(id) < 0;
  commit({ ...s, channels: on ? [id].concat(s.channels) : s.channels.filter((x) => x !== id) });
  return on;
}

export const recentChannelIds = () => load().recent;
export function pushRecentChannel(id: string) {
  const s = load();
  if (s.recent[0] === id) return;
  commit({ ...s, recent: [id].concat(s.recent.filter((x) => x !== id)).slice(0, MAX_RECENT) });
}

/** Snapshot without anything that could carry credentials. */
function snapshot(kind: FavKind, item: VodItem | SeriesItem): VodItem | SeriesItem {
  const { id, name, poster, categoryId, rating, year } = item;
  if (kind === 'movie') {
    const v = item as VodItem;
    return { id, name, poster, categoryId, rating, year, streamId: v.streamId, ext: v.ext, added: v.added };
  }
  const s = item as SeriesItem;
  return { id, name, poster, categoryId, rating, year, seriesId: s.seriesId, plot: s.plot };
}

export const favItems = (kind?: FavKind) => load().items.filter((f) => !kind || f.kind === kind);
export const isFavItem = (kind: FavKind, id: string) => load().items.some((f) => f.kind === kind && f.id === id);
export function toggleFavItem(kind: FavKind, item: VodItem | SeriesItem): boolean {
  const s = load();
  const on = !s.items.some((f) => f.kind === kind && f.id === item.id);
  commit({
    ...s,
    items: on
      ? [{ kind, id: item.id, at: Date.now(), item: snapshot(kind, item) }].concat(s.items)
      : s.items.filter((f) => !(f.kind === kind && f.id === item.id)),
  });
  return on;
}

export function clearFavourites() {
  commit({ ...load(), channels: [], items: [] });
}
export function clearRecent() {
  commit({ ...load(), recent: [] });
}
