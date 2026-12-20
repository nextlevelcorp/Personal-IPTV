import { memo, useEffect, useRef, useState } from 'react';

// The TV's web engine (Chromium 53) ignores loading="lazy" and would fetch and decode every
// poster of a page at once, which stalls focus moves. Load a poster only when it nears the screen.
const nativeLazy = typeof HTMLImageElement !== 'undefined' && 'loading' in HTMLImageElement.prototype;
const canObserve = typeof window !== 'undefined' && 'IntersectionObserver' in window;
let observer: IntersectionObserver | null = null;
const waiting = new Map<Element, () => void>();
function watch(el: Element, show: () => void) {
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const f = waiting.get(e.target);
          waiting.delete(e.target);
          observer!.unobserve(e.target);
          if (f) f();
        }
      },
      { rootMargin: '600px' },
    );
  }
  waiting.set(el, show);
  observer.observe(el);
  return () => {
    waiting.delete(el);
    observer!.unobserve(el);
  };
}

// 2:3 poster with a graceful fallback and an optional watch-progress line.
export const Poster = memo(function Poster({
  src,
  title,
  progress,
}: {
  src?: string;
  title: string;
  progress?: number;
}) {
  const [failed, setFailed] = useState(false);
  const [near, setNear] = useState(nativeLazy || !canObserve);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (near || !src || !box.current) return;
    return watch(box.current, () => setNear(true));
  }, [near, src]);
  const hue = Array.from(title).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <span className="poster" ref={box}>
      {src && !failed && near ? (
        <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="poster-fallback" style={{ background: `linear-gradient(160deg, hsl(${hue},38%,86%), hsl(${(hue + 40) % 360},30%,72%))` }}>
          {title}
        </span>
      )}
      {progress != null && progress > 0 && (
        <span className="poster-progress" aria-hidden>
          <span style={{ transform: `scaleX(${Math.min(1, progress)})` }} />
        </span>
      )}
    </span>
  );
});
