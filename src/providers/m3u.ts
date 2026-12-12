import type { Category, Channel, LiveLibrary } from '../lib/types';
import { safeHttpUrl } from '../lib/url';

/** Minimal, forgiving #EXTM3U parser (tvg-logo, tvg-id, group-title). */
export function parseM3U(text: string): LiveLibrary {
  if (!/#EXTM3U/i.test(text.slice(0, 2048))) throw new Error('Bu bağlantı bir M3U listesi döndürmedi');
  const lines = text.split(/\r?\n/);
  const cats = new Map<string, Category>();
  const channels: Channel[] = [];
  let pending: { name: string; logo?: string; group: string; epgId?: string } | null = null;

  const attr = (line: string, key: string) => {
    const m = line.match(new RegExp(key + '="([^"]*)"', 'i'));
    return m ? m[1] : undefined;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const comma = line.lastIndexOf(',');
      pending = {
        name: (comma >= 0 ? line.slice(comma + 1) : '').trim().slice(0, 200) || 'Kanal',
        logo: attr(line, 'tvg-logo'),
        group: (attr(line, 'group-title') || 'Diğer').slice(0, 120),
        epgId: attr(line, 'tvg-id'),
      };
    } else if (line.startsWith('#EXTGRP:') && pending) {
      pending.group = line.slice(8).trim() || pending.group;
    } else if (!line.startsWith('#') && pending) {
      // Movies/series inside M3U files are skipped here. Only http(s) stream URLs are accepted.
      const url = safeHttpUrl(line);
      if (url && !/\/(movie|series)\//i.test(url)) {
        const catId = 'g:' + pending.group;
        if (!cats.has(catId)) cats.set(catId, { id: catId, name: pending.group });
        channels.push({
          id: 'm' + channels.length,
          num: channels.length + 1,
          name: pending.name,
          logo: safeHttpUrl(pending.logo),
          categoryId: catId,
          url,
          epgId: pending.epgId,
        });
      }
      pending = null;
    }
  }
  return { categories: [...cats.values()], channels, info: {} };
}
