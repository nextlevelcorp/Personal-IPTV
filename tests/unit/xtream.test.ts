import { describe, expect, it } from 'vitest';
import { catchupUrl, isArchived, timeshiftStart } from '../../src/providers/xtream';
import { neighbourArchived } from '../../src/player/ui/CatchupView';
import type { EpgEntry } from '../../src/lib/types';

const creds = { server: 'http://srv.test:8080', username: 'u ser', password: 'p/w' };
const H = 3600000;

function entry(startMs: number, hours = 1, hasArchive = true): EpgEntry {
  const d = new Date(startMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    title: 'P',
    start: d,
    end: new Date(startMs + hours * H),
    hasArchive,
    startRaw: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`,
  };
}

describe('catch-up helpers', () => {
  it('converts the provider start time to the timeshift format', () => {
    expect(timeshiftStart('2026-12-11 20:05:00')).toBe('2026-12-11:20-05');
    expect(timeshiftStart('2026-12-11T07:30:00')).toBe('2026-12-11:07-30');
    expect(timeshiftStart('garbage')).toBeNull();
  });

  it('builds the timeshift URL with duration in minutes and encoded credentials', () => {
    const p = entry(Date.UTC(2026, 11, 11, 18, 0), 1.5);
    p.startRaw = '2026-12-11 20:00:00';
    expect(catchupUrl(creds, 42, p, 'm3u8')).toBe('http://srv.test:8080/timeshift/u%20ser/p%2Fw/90/2026-12-11:20-00/42.m3u8');
    expect(catchupUrl(creds, 42, { ...p, startRaw: undefined })).toBeNull();
  });

  it('only past programmes inside the archive window are archived', () => {
    const now = Date.now();
    expect(isArchived(entry(now - 3 * H), 3, now)).toBe(true);
    expect(isArchived(entry(now - 0.5 * H), 3, now)).toBe(false); // still running
    expect(isArchived(entry(now - 4 * 24 * H), 3, now)).toBe(false); // too old
    expect(isArchived(entry(now - 3 * H, 1, false), 3, now)).toBe(false); // no recording
    expect(isArchived(entry(now - 3 * H), 0, now)).toBe(false); // channel has no archive
  });

  it('finds neighbouring archived programmes, skipping gaps', () => {
    const now = Date.now();
    const list = [entry(now - 5 * H), entry(now - 4 * H, 1, false), entry(now - 3 * H), entry(now - 0.5 * H)];
    expect(neighbourArchived(list, 2, -1, 3, now)).toBe(0);
    expect(neighbourArchived(list, 0, 1, 3, now)).toBe(2);
    expect(neighbourArchived(list, 2, 1, 3, now)).toBe(-1); // next one is live
  });
});
