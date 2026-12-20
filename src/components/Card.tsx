import type { HTMLAttributes, KeyboardEvent } from 'react';

/**
 * A focusable card (poster, tile) that is not a <button>. In the TV's old web engine
 * (Chromium 53) a <button> lays its content out in an inner box of its own, where the
 * percentage sizes of a poster stop working: posters came out in their image's own size
 * and overlapped. A plain block behaves the same everywhere; Enter activates it like a button.
 */
export function Card({ onClick, onKeyDown, className, ...rest }: HTMLAttributes<HTMLDivElement> & { 'data-item-id'?: string }) {
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (onKeyDown) onKeyDown(e);
    if (e.defaultPrevented) return;
    if ((e.keyCode === 13 || e.keyCode === 32) && onClick) {
      e.preventDefault();
      onClick(e as unknown as Parameters<NonNullable<typeof onClick>>[0]);
    }
  };
  return <div role="button" tabIndex={0} data-nav className={className} onClick={onClick} onKeyDown={key} {...rest} />;
}
