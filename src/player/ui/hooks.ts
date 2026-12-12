import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerController } from '../core/controller';
import type { PlayerSnapshot } from '../core/types';

/** Re-renders when the engine's state changes. */
export function useSnapshot(ctrl: PlayerController): PlayerSnapshot {
  return useSyncExternalStore(ctrl.subscribe, ctrl.getSnapshot, ctrl.getSnapshot);
}

/** Controls fade out after `ms` without input, unless pinned (paused, menu, error). */
export const HIDE_AFTER = 4000;

export function useAutoHide(pinned: boolean, initial = true, ms = HIDE_AFTER) {
  const [visible, setVisible] = useState(initial);
  const timer = useRef(0);
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;

  const arm = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!pinnedRef.current) setVisible(false);
    }, ms);
  }, [ms]);

  const show = useCallback(() => {
    setVisible(true);
    arm();
  }, [arm]);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setVisible(false);
  }, []);

  // Re-arm when unpinned so the bar does not hang around after a menu closes.
  useEffect(() => {
    if (pinned) setVisible(true);
    else arm();
  }, [pinned, arm]);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { visible: visible || pinned, show, hide };
}

/** Wall clock that ticks every `ms`. */
export function useNow(ms = 1000, active = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms, active]);
  return now;
}

/** True once `on` has stayed true for `delay` ms (avoids spinner flashes). */
export function useDelayed(on: boolean, delay: number) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) {
      setShown(false);
      return;
    }
    const t = window.setTimeout(() => setShown(true), delay);
    return () => window.clearTimeout(t);
  }, [on, delay]);
  return shown;
}

/**
 * Remote keys in the capture phase, before the global arrow navigation.
 * Return true from the handler to consume the key.
 */
export function useKeys(handler: (e: KeyboardEvent) => boolean | void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (ref.current(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

/** Number keys on the remote (top row and numpad). */
export function digitOf(e: KeyboardEvent): number | null {
  const k = e.keyCode;
  if (k >= 48 && k <= 57) return k - 48;
  if (k >= 96 && k <= 105) return k - 96;
  return null;
}

/** Focus the element marked data-nav-default inside `root` (next tick, after render). */
export function focusDefault(root: HTMLElement | null, selector = '[data-nav-default]') {
  window.setTimeout(() => {
    const el = root ? root.querySelector<HTMLElement>(selector) : null;
    if (el) el.focus({ preventScroll: true });
  }, 0);
}

const HAS_POINTER_EVENTS = typeof window !== 'undefined' && 'PointerEvent' in window;

/**
 * Props for the player root that bring the controls back on real mouse movement
 * and keep them up while the user is pressing controls.
 * Touch taps also fire a compatibility "mousemove" on iOS; reacting to it made a
 * tap show and then immediately hide the controls, so touch is ignored here
 * (the gesture layer handles taps).
 */
export function revealProps(show: () => void) {
  const onControls = (t: EventTarget | null) =>
    !!(t && (t as Element).closest && (t as Element).closest('.player-bar, .player-top, .menu, .up-next, .mini-guide'));
  if (HAS_POINTER_EVENTS) {
    return {
      onPointerMove: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse') show();
      },
      onPointerDown: (e: React.PointerEvent) => {
        if (onControls(e.target)) show();
      },
    };
  }
  // webOS 4.x: no pointer events, the Magic Remote is a mouse.
  return { onMouseMove: show, onMouseDown: show };
}
