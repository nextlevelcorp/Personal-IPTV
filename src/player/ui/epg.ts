import type { Account } from '../../lib/storage';
import type { Channel, EpgEntry } from '../../lib/types';
import { credsFromM3uUrl, fullEpg, isArchived, shortEpg, type XtreamCreds } from '../../providers/xtream';

// Programme guide for the player: one request per channel, cached for 10 minutes,
// never blocking playback.

const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; list: EpgEntry[] }>();
const inflight = new Map<string, Promise<EpgEntry[]>>();

export function credsOf(account: Account): XtreamCreds | null {
  if (account.kind === 'xtream') return account;
  if (account.kind === 'm3u') return account.plain ? null : credsFromM3uUrl(account.url);
  return null;
}

export function hasEpg(account: Account, channel: Channel) {
  return !!channel.streamId && !!credsOf(account);
}

export function cachedEpg(channel: Channel): EpgEntry[] | null {
  const c = cache.get(channel.id);
  return c && Date.now() - c.at < TTL ? c.list : null;
}

export function loadEpg(account: Account, channel: Channel): Promise<EpgEntry[]> {
  const hit = cachedEpg(channel);
  if (hit) return Promise.resolve(hit);
  const creds = credsOf(account);
  if (!creds || !channel.streamId) return Promise.resolve([]);
  const running = inflight.get(channel.id);
  if (running) return running;
  const id = channel.streamId;
  const p = fullEpg(creds, id)
    .then((list) => (list.length ? list : shortEpg(creds, id, 8)))
    .catch(() => shortEpg(creds, id, 8))
    .catch(() => [] as EpgEntry[])
    .then((list) => {
      const now = Date.now();
      const from = now - Math.max(1, channel.archiveDays || 0) * 86400000;
      const trimmed = list.filter((e) => e.end.getTime() > from && e.start.getTime() < now + 86400000).slice(-300);
      cache.set(channel.id, { at: now, list: trimmed });
      inflight.delete(channel.id);
      return trimmed;
    });
  inflight.set(channel.id, p);
  return p;
}

export function nowIndex(list: EpgEntry[], now = Date.now()) {
  return list.findIndex((p) => p.start.getTime() <= now && p.end.getTime() > now);
}

/** Past programmes of this channel that can be watched from the archive. */
export function archivedOnly(list: EpgEntry[], channel: Channel, now = Date.now()) {
  return list.filter((p) => isArchived(p, channel.archiveDays || 0, now));
}

export const hm = (d: Date) => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

export function dayLabel(d: Date, now = new Date()) {
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Dün';
  if (diff === -1) return 'Yarın';
  return d.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
}
