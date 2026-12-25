// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllProgress, continueWatching, getProgress, hideAllFromContinue, hideFromContinue, saveProgress } from '../../src/lib/progress';
import type { Playable } from '../../src/lib/types';

const ep = (n: number): Playable => ({ key: 'ep:' + n, kind: 'episode', title: 'Dizi', url: '', seriesId: 7 });
const film: Playable = { key: 'movie:1', kind: 'movie', title: 'Film', url: '' };
const keys = () => continueWatching().map((p) => p.key);
let now = 0;
const watch = (item: Playable, pos = 100) => {
  vi.setSystemTime(++now * 1000);
  saveProgress(item, pos, 1000);
};

describe('continue watching', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearAllProgress();
  });

  it('lists only the last watched episode of a series', () => {
    watch(ep(1));
    watch(film);
    watch(ep(2));
    watch(ep(3));
    expect(keys()).toEqual(['ep:3', 'movie:1']);
  });

  it('keeps a finished episode so the next one can be started', () => {
    watch(ep(1));
    watch(ep(2), 990);
    expect(keys()).toEqual(['ep:2']);
  });

  it('drops a finished film and a finished series finale', () => {
    watch(film, 990);
    watch(ep(1));
    watch({ ...ep(2), last: true }, 990);
    expect(keys()).toEqual([]);
  });

  it('removes a whole series but keeps positions, and watching brings it back', () => {
    watch(ep(1));
    watch(ep(2));
    watch(film);
    hideFromContinue('ep:2');
    expect(keys()).toEqual(['movie:1']);
    expect(getProgress('ep:1')?.pos).toBe(100);
    watch(ep(1), 200);
    expect(keys()).toEqual(['ep:1', 'movie:1']);
  });

  it('removes everything', () => {
    watch(ep(1));
    watch(film);
    hideAllFromContinue();
    expect(keys()).toEqual([]);
  });
});
