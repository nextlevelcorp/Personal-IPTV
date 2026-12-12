// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe('library (favourites, recents)', () => {
  it('toggles favourite channels and keeps the newest first', async () => {
    const lib = await import('../../src/lib/library');
    expect(lib.toggleFavChannel('a')).toBe(true);
    lib.toggleFavChannel('b');
    expect(lib.favChannelIds()).toEqual(['b', 'a']);
    expect(lib.toggleFavChannel('a')).toBe(false);
    expect(lib.isFavChannel('a')).toBe(false);
  });

  it('keeps at most 20 recent channels without duplicates', async () => {
    const lib = await import('../../src/lib/library');
    for (let i = 0; i < 25; i++) lib.pushRecentChannel(String(i));
    lib.pushRecentChannel('10');
    const r = lib.recentChannelIds();
    expect(r.length).toBe(20);
    expect(r[0]).toBe('10');
    expect(r.filter((x) => x === '10').length).toBe(1);
  });

  it('stores film snapshots without stream URLs', async () => {
    const lib = await import('../../src/lib/library');
    const film = { id: 'm1', streamId: 1, name: 'Film', categoryId: 'c', ext: 'mp4', url: 'http://h/movie/user/pass/1.mp4' };
    lib.toggleFavItem('movie', film);
    expect(localStorage.getItem('ptv.library.v1')).not.toContain('pass');
    expect(lib.isFavItem('movie', 'm1')).toBe(true);
    lib.clearFavourites();
    expect(lib.favItems().length).toBe(0);
  });
});

describe('parental lock', () => {
  it('locks adult categories only once a PIN exists, and never stores the PIN', async () => {
    const p = await import('../../src/lib/parental');
    const cats = [{ id: '1', name: 'Haber' }, { id: '2', name: 'XXX +18' }, { id: '3', name: 'Adult' }];
    expect(p.lockedIds(cats).size).toBe(0);
    p.setPin('4321');
    expect(localStorage.getItem('ptv.parental.v1')).not.toContain('4321');
    expect([...p.lockedIds(cats)].sort()).toEqual(['2', '3']);
    expect(p.unlock('0000')).toBe(false);
    expect(p.unlock('4321')).toBe(true);
    expect(p.lockedIds(cats).size).toBe(0);
    p.lock();
    expect(p.isLockedCategory('Adult')).toBe(true);
    p.removePin();
    expect(p.isLockedCategory('Adult')).toBe(false);
  });
});

describe('progress history', () => {
  it('drops URLs that carry credentials', async () => {
    const pr = await import('../../src/lib/progress');
    pr.saveProgress({ key: 'movie:1', kind: 'movie', title: 'F', url: 'http://h:80/movie/user/pass/1.mp4', ref: { streamId: 1, ext: 'mp4' } }, 100, 1000);
    expect(localStorage.getItem('ptv.progress.v1')).not.toContain('pass');
    expect(pr.getProgress('movie:1')?.item.ref?.streamId).toBe(1);
    pr.clearAllProgress();
    expect(pr.getProgress('movie:1')).toBeUndefined();
  });
});
