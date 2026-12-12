import { useCallback, useEffect, useRef, useState } from 'react';

// Smart seek (spec B.3): repeated presses accelerate (10 → 30 → 60 s), are
// collected for 600 ms and applied once, so the TV does not issue a network
// request on every press.

export const SEEK_COMMIT_MS = 600;
export const SEEK_INTERVALS = [5, 10, 15, 30];

/** Step for the n-th press (1-based) of a streak. */
export function seekStep(press: number, base: number): number {
  if (press <= 3) return base;
  if (press <= 6) return Math.max(base, 30);
  return Math.max(base, 60);
}

export function fmtDelta(sec: number): string {
  const sign = sec < 0 ? '−' : '+';
  const a = Math.abs(Math.round(sec));
  if (a < 60) return `${sign}${a} sn`;
  const m = Math.floor(a / 60);
  const s = a % 60;
  return `${sign}${m}:${String(s).padStart(2, '0')}`;
}

interface Target {
  /** Where playback will land. */
  at: number;
  /** Total jump of this streak. */
  delta: number;
}

/**
 * `press(dir)` adds a step; after SEEK_COMMIT_MS without presses `commit(at)` is called.
 * `pending` is the preview to draw on the timeline, null when idle.
 */
export function useSeekAccumulator(opts: {
  base: number;
  position: () => number;
  min: number;
  max: number;
  commit: (at: number) => void;
}) {
  const [pending, setPending] = useState<Target | null>(null);
  const streak = useRef({ count: 0, dir: 0, from: 0, delta: 0 });
  const timer = useRef(0);
  const o = useRef(opts);
  o.current = opts;

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const s = streak.current;
    if (s.count) {
      const at = clamp(s.from + s.delta, o.current.min, o.current.max);
      o.current.commit(at);
    }
    streak.current = { count: 0, dir: 0, from: 0, delta: 0 };
    setPending(null);
  }, []);

  const press = useCallback(
    (dir: 1 | -1, fixed?: number) => {
      const s = streak.current;
      if (!s.count || s.dir !== dir) {
        // New streak (or direction change): start from where we are or were heading.
        const from = s.count ? clamp(s.from + s.delta, o.current.min, o.current.max) : o.current.position();
        streak.current = { count: 0, dir, from, delta: 0 };
      }
      const cur = streak.current;
      cur.count++;
      cur.delta += dir * (fixed != null ? fixed : seekStep(cur.count, o.current.base));
      const at = clamp(cur.from + cur.delta, o.current.min, o.current.max);
      setPending({ at, delta: at - cur.from });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SEEK_COMMIT_MS);
    },
    [flush],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { pending, press, flush };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
