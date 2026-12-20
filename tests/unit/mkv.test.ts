import { describe, expect, it } from 'vitest';
import { mkvTracks } from '../../src/lib/mkv';

const idBytes = (id: number) => {
  const out: number[] = [];
  while (id > 0) { out.unshift(id & 0xff); id = Math.floor(id / 256); }
  return out;
};
const el = (id: number, data: number[], unknown = false) =>
  unknown ? [...idBytes(id), 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...data]
    : [...idBytes(id), 0x80 | data.length, ...data];
const str = (s: string) => Array.from(new TextEncoder().encode(s));
const track = (type: number, lang?: string, name?: string, forced = false) =>
  el(0xae, [
    ...el(0x83, [type]),
    ...(lang ? el(0x22b59c, str(lang)) : []),
    ...(name ? el(0x536e, str(name)) : []),
    ...(forced ? el(0x55aa, [1]) : []),
  ]);

describe('mkvTracks', () => {
  it('reads subtitle languages and names from the header (unknown-size segment)', () => {
    const tracks = el(0x1654ae6b, [...track(1), ...track(2, 'tur'), ...track(17, 'tur', 'Türkçe'), ...track(17, 'eng', '', true)]);
    const file = new Uint8Array([
      ...el(0x1a45dfa3, [0x42, 0x86, 0x81, 0x01]),
      ...el(0x18538067, [...el(0x1549a966, [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]), ...tracks], true),
    ]);
    const subs = mkvTracks(file).filter((t) => t.type === 'subtitle');
    expect(subs).toEqual([
      { type: 'subtitle', language: 'tur', name: 'Türkçe', forced: false },
      { type: 'subtitle', language: 'eng', name: '', forced: true },
    ]);
  });

  it('returns nothing for a non-Matroska file', () => {
    expect(mkvTracks(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]))).toEqual([]);
  });
});
