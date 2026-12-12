import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerController } from '../core/controller';
import type { BufferProfile, ContentKind, PlayerSnapshot, StreamStats } from '../core/types';
import { focusFirst } from '../../lib/spatialNav';
import { fmtTime } from '../../lib/progress';
import { SEEK_INTERVALS } from './seek';
import { useDelayed, useNow } from './hooks';
import { errorText } from './messages';

// Panels shared by the three player screens.

// ---------------------------------------------------------------- timeline

export function Timeline(props: {
  min: number;
  max: number;
  position: number;
  buffered: number;
  /** Seek preview (accumulated remote presses), drawn instead of the position. */
  pending?: number | null;
  label: (t: number) => string;
  left: string;
  right: string;
  disabled?: boolean;
  onSeek: (t: number) => void;
}) {
  const { min, max, label } = props;
  const span = Math.max(0.001, max - min);
  const [drag, setDrag] = useState<number | null>(null);
  const at = drag != null ? drag : props.pending != null ? props.pending : props.position;
  const frac = (t: number) => Math.min(1, Math.max(0, (t - min) / span));
  const pct = frac(at);
  const toTime = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return min + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * span;
  };
  const preview = drag != null || props.pending != null;
  return (
    <div className="timeline">
      <span className="t">{props.left}</span>
      <div
        className={'scrubber' + (preview ? ' previewing' : '')}
        data-nav={props.disabled ? undefined : true}
        tabIndex={props.disabled ? -1 : 0}
        role="slider"
        aria-label="İlerleme"
        aria-valuemin={Math.round(min)}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={label(at)}
        {...dragHandlers({
          down: (x, el) => !props.disabled && setDrag(toTime(x, el)),
          move: (x, el) => drag != null && setDrag(toTime(x, el)),
          up: (x, el) => {
            if (drag == null) return;
            props.onSeek(toTime(x, el));
            setDrag(null);
          },
          cancel: () => setDrag(null),
        })}
      >
        <div className="track">
          <div className="buf" style={{ transform: `scaleX(${frac(props.buffered)})` }} />
          <div className="fill" style={{ transform: `scaleX(${pct})` }} />
        </div>
        <div className="knob" style={{ left: `${pct * 100}%` }} />
        {preview && (
          <div className="bubble" style={{ left: `${pct * 100}%` }}>
            {label(at)}
          </div>
        )}
      </div>
      <span className="t">{props.right}</span>
    </div>
  );
}

/**
 * Pointer events where the browser has them; mouse events on webOS 4.x
 * (Chromium 53), where the Magic Remote is a mouse.
 */
const HAS_POINTER = typeof window !== 'undefined' && 'PointerEvent' in window;
type XY = (clientX: number, el: HTMLElement) => void;
export function dragHandlers(h: { down: XY; move: XY; up: XY; cancel: () => void }) {
  if (HAS_POINTER) {
    return {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        h.down(e.clientX, e.currentTarget);
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => h.move(e.clientX, e.currentTarget),
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => h.up(e.clientX, e.currentTarget),
      onPointerCancel: h.cancel,
    };
  }
  return {
    onMouseDown: (e: React.MouseEvent<HTMLElement>) => h.down(e.clientX, e.currentTarget),
    onMouseMove: (e: React.MouseEvent<HTMLElement>) => h.move(e.clientX, e.currentTarget),
    onMouseUp: (e: React.MouseEvent<HTMLElement>) => h.up(e.clientX, e.currentTarget),
    onMouseLeave: h.cancel,
  };
}

// ---------------------------------------------------------------- status

/** Spinner / recovering / offline line over the video. Errors are drawn by ErrorCard. */
export function StatusLayer({ snap, loadingText }: { snap: PlayerSnapshot; loadingText?: string }) {
  const st = snap.status;
  const slow = useDelayed(st === 'buffering', 600);
  const seekingSlow = useDelayed(st === 'seeking', 400);
  if (st === 'loading') {
    return (
      <div className="status-layer" role="status">
        <div className="spinner" aria-hidden />
        {loadingText && <p>{loadingText}</p>}
      </div>
    );
  }
  if (st === 'recovering') {
    return (
      <div className="status-layer" role="status">
        <div className="spinner" aria-hidden />
        <p>
          Bağlantı yeniden kuruluyor ({snap.recoveryAttempt}/3)
        </p>
      </div>
    );
  }
  if (slow || seekingSlow) {
    return (
      <div className="status-layer" role="status" aria-label="Yükleniyor">
        <div className="spinner" aria-hidden />
      </div>
    );
  }
  return null;
}

export interface ErrorAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

export function ErrorCard({ snap, kind, actions }: { snap: PlayerSnapshot; kind: ContentKind; actions: ErrorAction[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const e = snap.error;
  useEffect(() => {
    if (e) window.setTimeout(() => focusFirst(ref.current), 0);
  }, [e]);
  if (snap.status !== 'error' || !e) return null;
  return (
    <div className="player-error" role="alert" ref={ref}>
      <p>{errorText(e, kind, snap.source ? snap.source.url : undefined)}</p>
      {actions.length > 0 && (
        <div className="error-actions">
          {actions.map((a, i) => (
            <button key={a.label} className={'pill' + (a.primary || i === 0 ? ' solid' : '')} data-nav
              data-nav-default={i === 0 || undefined} onClick={a.onClick}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- settings

export type SheetPage = 'root' | 'speed' | 'text' | 'audio' | 'sleep' | 'interval' | 'buffer' | 'info';

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const BUFFER_LABELS: Record<BufferProfile, string> = {
  fast: 'Hızlı geçiş',
  balanced: 'Dengeli',
  stable: 'Kararlı',
};
const SLEEP_MINUTES = [15, 30, 60, 90];

export interface SleepEndOption {
  label: string;
  /** Absolute time (live: programme end) or 'end' (VOD: when the video ends). */
  at: number | 'end';
}

export function SettingsSheet(props: {
  ctrl: PlayerController;
  snap: PlayerSnapshot;
  kind: ContentKind;
  page: SheetPage;
  onPage: (p: SheetPage | null) => void;
  seekInterval?: number;
  onSeekInterval?: (s: number) => void;
  sleepEnd?: SleepEndOption | null;
}) {
  const { ctrl, snap, page, onPage } = props;
  const caps = snap.capabilities;
  const ref = useRef<HTMLDivElement>(null);
  const now = useNow(1000, !!snap.sleepAt);

  useEffect(() => {
    window.setTimeout(() => focusFirst(ref.current), 0);
  }, [page]);

  const back = () => onPage(page === 'root' ? null : 'root');
  const done = () => onPage(null);
  const textLabel = snap.textSel >= 0 && snap.textTracks[snap.textSel] ? snap.textTracks[snap.textSel].label : 'Kapalı';
  const audioLabel = snap.audioSel >= 0 && snap.audioTracks[snap.audioSel] ? snap.audioTracks[snap.audioSel].label : '—';
  const sleepLabel = snap.sleepAtEnd
    ? 'Bitince'
    : snap.sleepAt
      ? `${Math.max(1, Math.ceil((snap.sleepAt - now) / 60000))} dk`
      : 'Kapalı';

  let body: ReactNode;
  switch (page) {
    case 'speed':
      body = SPEEDS.map((r) => (
        <Item key={r} selected={r === snap.rate} onClick={() => { ctrl.setRate(r); done(); }}>
          {r === 1 ? 'Normal' : r + 'x'}
        </Item>
      ));
      break;
    case 'text':
      body = (
        <>
          <Item selected={snap.textSel < 0} onClick={() => { ctrl.setText(-1); done(); }}>Kapalı</Item>
          {snap.textTracks.map((t) => (
            <Item key={t.id} selected={t.id === snap.textSel} onClick={() => { ctrl.setText(t.id); done(); }}>{t.label}</Item>
          ))}
        </>
      );
      break;
    case 'audio':
      body = snap.audioTracks.map((t) => (
        <Item key={t.id} selected={t.id === snap.audioSel} onClick={() => { ctrl.setAudio(t.id); done(); }}>{t.label}</Item>
      ));
      break;
    case 'sleep':
      body = (
        <>
          <Item selected={!snap.sleepAt && !snap.sleepAtEnd} onClick={() => { ctrl.setSleepAt(null); ctrl.setSleepAtEnd(false); done(); }}>
            Kapalı
          </Item>
          {SLEEP_MINUTES.map((m) => (
            <Item key={m} selected={false} onClick={() => { ctrl.setSleepMinutes(m); done(); }}>{m} dakika</Item>
          ))}
          {props.sleepEnd && (
            <Item
              selected={snap.sleepAtEnd || (typeof props.sleepEnd.at === 'number' && snap.sleepAt === props.sleepEnd.at)}
              onClick={() => {
                const at = props.sleepEnd!.at;
                if (at === 'end') ctrl.setSleepAtEnd(true);
                else ctrl.setSleepAt(at);
                done();
              }}
            >
              {props.sleepEnd.label}
            </Item>
          )}
        </>
      );
      break;
    case 'interval':
      body = SEEK_INTERVALS.map((s) => (
        <Item key={s} selected={s === props.seekInterval} onClick={() => { props.onSeekInterval?.(s); done(); }}>{s} saniye</Item>
      ));
      break;
    case 'buffer':
      body = (Object.keys(BUFFER_LABELS) as BufferProfile[]).map((p) => (
        <Item key={p} selected={ctrl.bufferProfile === p} onClick={() => { ctrl.setBufferProfile(p); done(); }}>{BUFFER_LABELS[p]}</Item>
      ));
      break;
    case 'info':
      body = <TechInfo ctrl={ctrl} snap={snap} kind={props.kind} />;
      break;
    default:
      body = (
        <>
          {caps.playbackRate && <Row label="Oynatma hızı" value={snap.rate === 1 ? 'Normal' : snap.rate + 'x'} onClick={() => onPage('speed')} />}
          {caps.subtitleTracks && <Row label="Altyazı" value={textLabel} onClick={() => onPage('text')} />}
          {caps.audioTracks && <Row label="Ses dili" value={audioLabel} onClick={() => onPage('audio')} />}
          <Row label="Uyku zamanlayıcısı" value={sleepLabel} onClick={() => onPage('sleep')} />
          {caps.seek && props.kind !== 'live' && props.seekInterval && (
            <Row label="Sarma aralığı" value={`${props.seekInterval} sn`} onClick={() => onPage('interval')} />
          )}
          {caps.bufferProfiles && <Row label="Tampon" value={BUFFER_LABELS[ctrl.bufferProfile]} onClick={() => onPage('buffer')} />}
          <Row label="Teknik bilgi" value="" onClick={() => onPage('info')} />
        </>
      );
  }

  const titles: Record<SheetPage, string> = {
    root: 'Ayarlar',
    speed: 'Oynatma hızı',
    text: 'Altyazı',
    audio: 'Ses dili',
    sleep: 'Uyku zamanlayıcısı',
    interval: 'Sarma aralığı',
    buffer: 'Tampon',
    info: 'Teknik bilgi',
  };

  return (
    <div className="menu-backdrop" onClick={done}>
      <div className={'menu' + (page === 'info' ? ' wide' : '')} data-nav-scope role="menu" ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="menu-head">
          {page !== 'root' && (
            <button className="menu-back" data-nav onClick={back} aria-label="Geri">‹</button>
          )}
          <h3>{titles[page]}</h3>
        </div>
        {body}
      </div>
    </div>
  );
}

function Item({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className={'menu-item' + (selected ? ' selected' : '')} data-nav data-nav-default={selected || undefined}
      role="menuitemradio" aria-checked={selected} onClick={onClick}>
      <span className="check" aria-hidden>{selected ? '✓' : ''}</span>
      {children}
    </button>
  );
}

function Row({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button className="menu-item row" data-nav role="menuitem" onClick={onClick}>
      <span className="row-label">{label}</span>
      <span className="row-value">{value} ›</span>
    </button>
  );
}

// ---------------------------------------------------------------- tech info

const KIND_LABEL: Record<ContentKind, string> = { live: 'Canlı yayın', vod: 'Film / dizi', catchup: 'Arşiv' };

/** Technical stream details. Shows only what the platform can read; never URLs or credentials. */
export function TechInfo({ ctrl, snap, kind }: { ctrl: PlayerController; snap: PlayerSnapshot; kind: ContentKind }) {
  const [stats, setStats] = useState<StreamStats>(() => ctrl.stats());
  const fpsRef = useRef<{ frames: number; at: number } | null>(null);
  const [measuredFps, setMeasuredFps] = useState<number | undefined>(undefined);
  useEffect(() => {
    const t = window.setInterval(() => {
      const s = ctrl.stats();
      setStats(s);
      if (s.totalFrames != null) {
        const prev = fpsRef.current;
        const now = performance.now();
        if (prev && now > prev.at) setMeasuredFps(Math.round(((s.totalFrames - prev.frames) * 1000) / (now - prev.at)));
        fpsRef.current = { frames: s.totalFrames, at: now };
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [ctrl]);
  const fps = stats.fps || (measuredFps && measuredFps > 0 ? measuredFps : undefined);
  const rows: [string, string | undefined][] = [
    ['İçerik', KIND_LABEL[kind]],
    ['Oynatıcı', stats.adapter],
    ['Çözünürlük', stats.width ? `${stats.width}×${stats.height}` : undefined],
    ['Kare hızı', fps ? `${fps} fps` : undefined],
    ['Bit hızı', stats.bitrateKbps ? mbps(stats.bitrateKbps) : undefined],
    ['Bant genişliği', stats.bandwidthKbps ? mbps(stats.bandwidthKbps) : undefined],
    ['Video codec', stats.videoCodec || undefined],
    ['Ses codec', stats.audioCodec || undefined],
    ['Biçim', stats.container],
    ['Tampon', stats.bufferAheadSec != null ? `${stats.bufferAheadSec} sn` : undefined],
    ['Düşen kare', stats.droppedFrames != null && stats.totalFrames ? `${stats.droppedFrames} / ${stats.totalFrames}` : undefined],
    ['Bağlantı', stats.connection],
    ['Süre', kind !== 'live' && snap.duration ? fmtTime(snap.duration) : undefined],
  ];
  return (
    <dl className="tech-info" data-nav tabIndex={0}>
      {rows.filter((r) => r[1]).map(([k, v]) => (
        <div key={k} className="tech-row">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function mbps(kbps: number) {
  return kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbit/sn` : `${kbps} kbit/sn`;
}

// ---------------------------------------------------------------- sleep warning

/** "Still watching?" card, 60 s before the sleep timer fires (spec 0.5). */
export function SleepWarning({ ctrl, snap, remainingContent }: { ctrl: PlayerController; snap: PlayerSnapshot; remainingContent?: number }) {
  const now = useNow(1000, !!snap.sleepAt || snap.sleepAtEnd);
  const left = snap.sleepAt
    ? (snap.sleepAt - now) / 1000
    : snap.sleepAtEnd && remainingContent != null
      ? remainingContent
      : Infinity;
  const ref = useRef<HTMLDivElement>(null);
  const show = left <= 60 && left > 0;
  useEffect(() => {
    if (show) window.setTimeout(() => focusFirst(ref.current), 0);
  }, [show]);
  if (!show) return null;
  return (
    <div className="sleep-card" data-nav-scope ref={ref} role="alertdialog" aria-label="Uyku zamanlayıcısı">
      <p className="sleep-title">Uyumaya devam mı?</p>
      <p className="muted small">Oynatma {Math.ceil(left)} sn içinde duracak.</p>
      <div className="up-next-actions">
        <button className="pill solid" data-nav data-nav-default onClick={() => ctrl.setSleepMinutes(30)}>
          30 dk uzat
        </button>
        <button className="pill" data-nav onClick={() => { ctrl.setSleepAt(null); ctrl.setSleepAtEnd(false); }}>
          Zamanlayıcıyı kapat
        </button>
      </div>
    </div>
  );
}

/** Small "⏾ 23 dk" badge for the top bar. */
export function SleepBadge({ snap }: { snap: PlayerSnapshot }) {
  const now = useNow(15000, !!snap.sleepAt);
  if (snap.sleepAtEnd) return <span className="badge">⏾ Bitince</span>;
  if (!snap.sleepAt) return null;
  return <span className="badge">⏾ {Math.max(1, Math.ceil((snap.sleepAt - now) / 60000))} dk</span>;
}
