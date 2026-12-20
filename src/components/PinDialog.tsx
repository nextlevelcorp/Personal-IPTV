import { useEffect, useRef, useState } from 'react';
import { useBack } from '../lib/useBack';
import { focusFirst } from '../lib/spatialNav';
import { pinFailMessage, unlock } from '../lib/parental';

// 4-digit PIN entry: on-screen keypad (touch, remote) and the remote's number keys.

interface Props {
  title: string;
  hint?: string;
  /** Return an error message to stay open and clear the entry, or nothing to close. */
  onSubmit: (pin: string) => string | void;
  onCancel: () => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'sil', '0', 'ok'];

export function PinDialog({ title, hint, onSubmit, onCancel }: Props) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const pinRef = useRef(pin);
  pinRef.current = pin;
  useBack(onCancel);

  useEffect(() => {
    const t = window.setTimeout(() => focusFirst(root.current), 0);
    return () => window.clearTimeout(t);
  }, []);

  const submit = (value: string) => {
    const err = onSubmit(value);
    if (err) {
      setError(err);
      setPin('');
    }
  };

  const press = (k: string) => {
    if (k === 'sil') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (k === 'ok') {
      if (pinRef.current.length === 4) submit(pinRef.current);
      return;
    }
    const next = (pinRef.current + k).slice(0, 4);
    setPin(next);
    setError('');
    if (next.length === 4) window.setTimeout(() => submit(next), 120);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.keyCode;
      const d = k >= 48 && k <= 57 ? k - 48 : k >= 96 && k <= 105 ? k - 96 : -1;
      if (d >= 0) {
        e.preventDefault();
        e.stopPropagation();
        press(String(d));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return (
    <div className="sheet-backdrop" onClick={onCancel}>
      <div className="sheet pin-sheet" ref={root} data-nav-scope role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {hint && <p className="muted small">{hint}</p>}
        <div className={'pin-dots' + (error ? ' shake' : '')} aria-label={`${pin.length} / 4 rakam`}>
          {[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? 'on' : undefined} />)}
        </div>
        <p className="pin-error" role="alert">{error}</p>
        <div className="keypad">
          {KEYS.map((k) => (
            <button key={k} data-nav data-nav-default={k === '5' || undefined}
              className={'key' + (k === 'ok' || k === 'sil' ? ' key-fn' : '')}
              aria-label={k === 'sil' ? 'Sil' : k === 'ok' ? 'Tamam' : k}
              onClick={() => press(k)}>
              {k === 'sil' ? '⌫' : k === 'ok' ? 'Tamam' : k}
            </button>
          ))}
        </div>
        <button className="secondary" data-nav onClick={onCancel}>Vazgeç</button>
      </div>
    </div>
  );
}

/** Ask for the parental PIN before running `then` (e.g. opening a locked category). */
export function useUnlock() {
  const [pending, setPending] = useState<{ then: () => void } | null>(null);
  const ask = (then: () => void) => setPending({ then });
  const dialog = pending ? (
    <PinDialog
      title="Ebeveyn kilidi"
      hint="Bu kategori kilitli. Açmak için PIN'i gir."
      onSubmit={(p) => {
        if (!unlock(p)) return pinFailMessage();
        const f = pending.then;
        setPending(null);
        f();
      }}
      onCancel={() => setPending(null)}
    />
  ) : null;
  return { ask, dialog };
}
