import { useEffect, useState, type RefObject } from 'react';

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


/** True once the element is near the screen (at once where the browser lazy-loads by itself). */
export function useNearScreen(ref: RefObject<Element | null>, wanted: boolean): boolean {
  const [near, setNear] = useState(nativeLazy || !canObserve);
  useEffect(() => {
    if (near || !wanted || !ref.current) return;
    return watch(ref.current, () => setNear(true));
  }, [near, wanted, ref]);
  return near;
}
