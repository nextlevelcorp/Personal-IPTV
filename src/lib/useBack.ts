import { useEffect, useRef } from 'react';
import { BACK_EVENT } from './spatialNav';

// The remote's Back key (and Esc on a keyboard) goes only to the most recently
// mounted active handler: the player above a detail screen above the browser.
const stack: { current: () => void }[] = [];
let installed = false;

function install() {
  if (installed) return;
  installed = true;
  window.addEventListener(BACK_EVENT, () => {
    const top = stack[stack.length - 1];
    if (top) top.current();
  });
}

export function useBack(handler: () => void, active = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    install();
    stack.push(ref);
    return () => {
      const i = stack.lastIndexOf(ref);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}
