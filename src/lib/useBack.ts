import { useEffect, useRef } from 'react';
import { BACK_EVENT } from './spatialNav';

/** Subscribe to the remote's Back key (and Esc on a keyboard) while `active`. */
export function useBack(handler: () => void, active = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const fn = () => ref.current();
    window.addEventListener(BACK_EVENT, fn);
    return () => window.removeEventListener(BACK_EVENT, fn);
  }, [active]);
}
