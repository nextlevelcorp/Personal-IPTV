import { useRef } from 'react';

// Touch / mouse gestures over the video (spec A.4, B.6). One layer, no libraries.

export type Zone = 'left' | 'center' | 'right';

const DOUBLE_MS = 300;
const STREAK_MS = 700;
const SWIPE_MIN = 60;
const SWIPE_MAX_CROSS = 30;
const TAP_SLOP = 10;
/** webOS 4.x (Chromium 53) has no pointer events: the Magic Remote sends mouse events. */
const HAS_POINTER = typeof window !== 'undefined' && 'PointerEvent' in window;

export function GestureLayer(props: {
  onTap: () => void;
  /** Double tap (and further taps of a streak) on a side of the screen. */
  onDoubleTap?: (zone: Zone) => void;
  /** Vertical swipe: 1 = up (next), -1 = down (previous). */
  onSwipeV?: (dir: 1 | -1) => void;
}) {
  const down = useRef<{ x: number; y: number } | null>(null);
  const last = useRef<{ t: number; zone: Zone } | null>(null);
  const streak = useRef<{ until: number; zone: Zone } | null>(null);
  const single = useRef(0);
  const p = useRef(props);
  p.current = props;

  const zoneOf = (x: number, el: HTMLElement): Zone => {
    const r = el.getBoundingClientRect();
    const f = (x - r.left) / r.width;
    return f < 1 / 3 ? 'left' : f > 2 / 3 ? 'right' : 'center';
  };

  return (
    <div
      className="gesture-layer"
      {...(HAS_POINTER
        ? { onPointerDown: start, onPointerUp: end }
        : { onMouseDown: start, onMouseUp: end })}
    />
  );

  function start(e: { clientX: number; clientY: number }) {
    down.current = { x: e.clientX, y: e.clientY };
  }

  function end(e: { clientX: number; clientY: number; currentTarget: HTMLElement }) {
    const d = down.current;
    down.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (p.current.onSwipeV && Math.abs(dy) >= SWIPE_MIN && Math.abs(dx) <= SWIPE_MAX_CROSS) {
      p.current.onSwipeV(dy < 0 ? 1 : -1);
      return;
    }
    if (Math.abs(dx) > TAP_SLOP || Math.abs(dy) > TAP_SLOP) return;
    const now = Date.now();
    const zone = zoneOf(e.clientX, e.currentTarget);
    const dbl = p.current.onDoubleTap;
    if (!dbl) {
      p.current.onTap();
      return;
    }
    // Continuing a seek streak: every further tap on the same side seeks again.
    if (streak.current && now < streak.current.until && streak.current.zone === zone && zone !== 'center') {
      streak.current.until = now + STREAK_MS;
      dbl(zone);
      return;
    }
    if (last.current && now - last.current.t < DOUBLE_MS && last.current.zone === zone) {
      window.clearTimeout(single.current);
      last.current = null;
      streak.current = { until: now + STREAK_MS, zone };
      dbl(zone);
      return;
    }
    last.current = { t: now, zone };
    window.clearTimeout(single.current);
    single.current = window.setTimeout(() => {
      last.current = null;
      p.current.onTap();
    }, DOUBLE_MS);
  }
}
