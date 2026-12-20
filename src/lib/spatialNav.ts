import { Keys } from './platform';

// Remote-control navigation without React re-renders: arrow keys move real DOM
// focus to the nearest focusable element in that direction. Elements opt in with
// the `data-nav` attribute. A `data-nav-scope` element (e.g. the player or a
// dialog) traps navigation while it is visible: the last one in the DOM wins.

type Dir = 'left' | 'right' | 'up' | 'down';

function activeScope(): ParentNode {
  const scopes = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-scope]')).filter(
    (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed',
  );
  return scopes.length ? scopes[scopes.length - 1] : document;
}

interface Cand { el: HTMLElement; r: ClientRect }

// Each element's box is measured once per key press (layout reads are slow on the TV).
function measured(scope: ParentNode): Cand[] {
  const out: Cand[] = [];
  const all = scope.querySelectorAll<HTMLElement>('[data-nav]');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if ((el as HTMLButtonElement).disabled) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ el, r });
  }
  return out;
}

function candidates(scope: ParentNode): HTMLElement[] {
  return measured(scope).map((c) => c.el);
}

export function focusFirst(scope?: ParentNode | null) {
  const list = candidates(scope || activeScope());
  const preferred = list.find((el) => el.hasAttribute('data-nav-default'));
  (preferred || list[0])?.focus({ preventScroll: false });
}

function move(dir: Dir): boolean {
  const scope = activeScope();
  const current = document.activeElement as HTMLElement | null;
  const list = measured(scope);
  const mine = current ? list.find((c) => c.el === current) : undefined;
  if (!current || !mine) {
    focusFirst(scope);
    return true;
  }
  const r = mine.r;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const { el, r: o } of list) {
    if (el === current) continue;
    const ox = o.left + o.width / 2;
    const oy = o.top + o.height / 2;
    let main: number;
    let cross: number;
    switch (dir) {
      case 'left':
        if (o.right > r.left + 1) continue;
        main = r.left - o.right;
        cross = Math.abs(oy - cy);
        break;
      case 'right':
        if (o.left < r.right - 1) continue;
        main = o.left - r.right;
        cross = Math.abs(oy - cy);
        break;
      case 'up':
        if (o.bottom > r.top + 1) continue;
        main = r.top - o.bottom;
        cross = Math.abs(ox - cx);
        break;
      default:
        if (o.top < r.bottom - 1) continue;
        main = o.top - r.bottom;
        cross = Math.abs(ox - cx);
    }
    // Prefer elements that line up with the current one.
    const score = main + cross * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) {
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }
  return false;
}

export const BACK_EVENT = 'ptv:back';

export function installSpatialNav() {
  window.addEventListener(
    'keydown',
    (e) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      let dir: Dir | null = null;
      switch (e.keyCode) {
        case Keys.LEFT:
          if (typing) return;
          dir = 'left';
          break;
        case Keys.RIGHT:
          if (typing) return;
          dir = 'right';
          break;
        case Keys.UP:
          dir = 'up';
          break;
        case Keys.DOWN:
          dir = 'down';
          break;
        case Keys.BACK:
        case Keys.ESC:
          e.preventDefault();
          window.dispatchEvent(new CustomEvent(BACK_EVENT));
          return;
        case Keys.BACKSPACE:
          if (typing) return;
          e.preventDefault();
          window.dispatchEvent(new CustomEvent(BACK_EVENT));
          return;
        default:
          return;
      }
      // Let screens (e.g. the player) take the key first.
      if (e.defaultPrevented) return;
      if (move(dir)) e.preventDefault();
    },
    false,
  );
}
