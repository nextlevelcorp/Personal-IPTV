import { useCallback, useEffect, useRef, useState } from 'react';
import type { Playable } from '../lib/types';
import { attachStream, type Attached, type TrackOption } from '../lib/video';
import { Keys } from '../lib/platform';
import { useBack } from '../lib/useBack';
import { focusFirst } from '../lib/spatialNav';
import { fmtTime, resumeAt, saveProgress } from '../lib/progress';

interface Props {
  item: Playable;
  /** Start from this second instead of the saved position (e.g. "Baştan başla" = 0). */
  startAt?: number;
  /** Next episode, if any. */
  next?: Playable | null;
  onPlayNext?: () => void;
  onClose: () => void;
}

const HIDE_AFTER = 4500;
const SKIP = 10;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const UP_NEXT_LEAD = 25; // seconds before the end the "next episode" card appears

type Menu = null | 'speed' | 'text' | 'audio';

export function VodPlayer({ item, startAt, next, onPlayNext, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const attached = useRef<Attached | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'playing' | 'paused' | 'error'>('loading');
  const [error, setError] = useState('');
  const [ui, setUi] = useState(true);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [menu, setMenu] = useState<Menu>(null);
  const [texts, setTexts] = useState<TrackOption[]>([]);
  const [audios, setAudios] = useState<TrackOption[]>([]);
  const [textSel, setTextSel] = useState(-1);
  const [audioSel, setAudioSel] = useState(0);
  const [nudge, setNudge] = useState<string | null>(null);
  const [upNextDismissed, setUpNextDismissed] = useState(false);
  const hideTimer = useRef<number | undefined>(undefined);
  const nudgeTimer = useRef<number | undefined>(undefined);
  const lastSave = useRef(0);

  const showUi = useCallback((focus = false) => {
    setUi(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      // Keep the controls up while paused or a menu is open.
      const v = video.current;
      if (v && !v.paused) setUi(false);
    }, HIDE_AFTER);
    if (focus) window.setTimeout(() => {
      const el = root.current?.querySelector<HTMLElement>('[data-nav-default]');
      el?.focus();
    }, 0);
  }, []);

  const save = useCallback(() => {
    const v = video.current;
    if (v && v.duration > 0) saveProgress(item, v.currentTime, v.duration);
  }, [item]);

  // Attach the stream, resuming where the user left off.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let cancelled = false;
    setStatus('loading');
    setError('');
    setTime(0);
    setDur(0);
    setUpNextDismissed(false);
    const from = startAt != null ? startAt : resumeAt(item.key);
    attachStream(v, item.url, (msg) => {
      setError(msg);
      setStatus('error');
    }, from).then((a) => {
      if (cancelled) return a.destroy();
      attached.current = a;
      v.playbackRate = speed;
      v.play().catch(() => setStatus('paused'));
    });
    showUi();
    return () => {
      cancelled = true;
      save();
      attached.current?.destroy();
      attached.current = null;
    };
    // speed is applied on attach only; changes go through setRate
  }, [item, startAt]);

  const refreshTracks = useCallback(() => {
    const a = attached.current;
    if (!a) return;
    setTexts(a.textTracks());
    setAudios(a.audioTracks());
    setTextSel(a.currentText());
    setAudioSel(Math.max(0, a.currentAudio()));
  }, []);

  const flash = (text: string) => {
    setNudge(text);
    window.clearTimeout(nudgeTimer.current);
    nudgeTimer.current = window.setTimeout(() => setNudge(null), 700);
  };

  const seekBy = useCallback(
    (delta: number) => {
      const v = video.current;
      if (!v || !(v.duration > 0)) return;
      v.currentTime = Math.min(Math.max(0, v.currentTime + delta), v.duration - 1);
      setTime(v.currentTime);
      flash(delta > 0 ? `+${delta} sn` : `${delta} sn`);
      showUi();
    },
    [showUi],
  );

  const togglePlay = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
    showUi();
  }, [showUi]);

  const setRate = (r: number) => {
    setSpeed(r);
    if (video.current) video.current.playbackRate = r;
    setMenu(null);
  };

  const closeMenu = () => {
    setMenu(null);
    showUi(true);
  };

  useBack(() => {
    if (menu) closeMenu();
    else if (ui && status === 'playing') {
      window.clearTimeout(hideTimer.current);
      setUi(false);
    } else onClose();
  });

  // Remote keys (capture phase, before the global arrow navigation).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (menu) return; // the menu is a normal focus list
      const onBar = document.activeElement?.classList.contains('scrubber');
      let handled = true;
      switch (e.keyCode) {
        case Keys.PLAY:
        case Keys.PAUSE:
        case Keys.PLAY_PAUSE:
          togglePlay();
          break;
        case Keys.FF:
          seekBy(SKIP * 3);
          break;
        case Keys.RW:
          seekBy(-SKIP * 3);
          break;
        case Keys.STOP:
          onClose();
          break;
        case Keys.LEFT:
        case Keys.RIGHT:
          if (!ui || onBar) {
            seekBy(e.keyCode === Keys.LEFT ? -SKIP : SKIP);
            // Keep seeking with further presses, like YouTube on TV.
            root.current?.querySelector<HTMLElement>('.scrubber')?.focus();
          } else handled = false;
          break;
        case Keys.UP:
        case Keys.DOWN:
          if (!ui) showUi(true);
          else {
            handled = false;
            showUi();
          }
          break;
        case Keys.ENTER:
          if (!ui) togglePlay();
          else {
            handled = false;
            showUi();
          }
          break;
        default:
          handled = false;
          if (ui) showUi();
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [menu, ui, togglePlay, seekBy, showUi, onClose]);

  useEffect(() => {
    if (menu) window.setTimeout(() => focusFirst(root.current?.querySelector('.menu')), 0);
  }, [menu]);

  useEffect(
    () => () => {
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(nudgeTimer.current);
    },
    [],
  );

  // Pointer scrubbing on the progress bar (mouse and touch).
  const scrubTo = (clientX: number, el: HTMLElement) => {
    const v = video.current;
    if (!v || !(v.duration > 0)) return;
    const r = el.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    v.currentTime = f * v.duration;
    setTime(v.currentTime);
    showUi();
  };

  const remaining = dur - time;
  const showUpNext = !!next && !upNextDismissed && dur > 60 && remaining > 0 && remaining <= UP_NEXT_LEAD;
  const pct = dur > 0 ? time / dur : 0;
  const bufPct = dur > 0 ? buffered / dur : 0;

  return (
    <div
      ref={root}
      className={'player vod' + (ui ? ' show-ui' : '')}
      data-nav-scope
      onMouseMove={() => showUi()}
    >
      <video
        ref={video}
        className="player-video"
        playsInline
        autoPlay
        onClick={() => (ui ? togglePlay() : showUi())}
        onPlaying={() => setStatus('playing')}
        onPause={() => {
          setStatus((s) => (s === 'error' ? s : 'paused'));
          save();
          setUi(true);
        }}
        onWaiting={() => setStatus((s) => (s === 'error' ? s : 'loading'))}
        onLoadedMetadata={(e) => {
          setDur(e.currentTarget.duration);
          refreshTracks();
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setTime(v.currentTime);
          if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1));
          if (Date.now() - lastSave.current > 5000) {
            lastSave.current = Date.now();
            save();
          }
        }}
        onEnded={() => {
          const v = video.current;
          if (v) saveProgress(item, v.duration, v.duration);
          if (next && onPlayNext) onPlayNext();
          else setUi(true);
        }}
        onError={() => {
          setError(
            /\.(mkv|avi)$/i.test(item.url) && !document.documentElement.classList.contains('is-tv')
              ? 'Bu dosya biçimi bu tarayıcıda oynatılamıyor. TV uygulamasında açılır.'
              : 'Video açılamadı. Bağlantını kontrol edip tekrar dene.',
          );
          setStatus('error');
        }}
      />

      {status === 'loading' && <div className="spinner center" aria-label="Yükleniyor" />}
      {nudge && <div className="nudge">{nudge}</div>}
      {status === 'error' && (
        <div className="player-error" role="alert">
          <p>{error}</p>
        </div>
      )}

      <div className="player-top">
        <button className="icon-btn glass" data-nav onClick={onClose} aria-label="Geri dön">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path fill="currentColor" d="M15.4 4.6a1 1 0 0 1 0 1.4L9.4 12l6 6a1 1 0 1 1-1.4 1.4l-6.7-6.7a1 1 0 0 1 0-1.4L14 4.6a1 1 0 0 1 1.4 0Z" />
          </svg>
        </button>
        <div className="top-title">
          <h2>{item.title}</h2>
          {item.subtitle && <p>{item.subtitle}</p>}
        </div>
      </div>

      <div className="player-bar">
        <div className="timeline">
          <span className="t">{fmtTime(time)}</span>
          <div
            className="scrubber"
            data-nav
            tabIndex={0}
            role="slider"
            aria-label="İlerleme"
            aria-valuemin={0}
            aria-valuemax={Math.round(dur)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={`${fmtTime(time)} / ${fmtTime(dur)}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubTo(e.clientX, e.currentTarget);
            }}
            onPointerMove={(e) => {
              if (e.buttons) scrubTo(e.clientX, e.currentTarget);
            }}
          >
            <div className="track">
              <div className="buf" style={{ transform: `scaleX(${bufPct})` }} />
              <div className="fill" style={{ transform: `scaleX(${pct})` }} />
            </div>
            <div className="knob" style={{ left: `${pct * 100}%` }} />
          </div>
          <span className="t">-{fmtTime(Math.max(0, remaining))}</span>
        </div>

        <div className="vod-controls">
          <div className="group">
            <button className="ctl" data-nav onClick={() => seekBy(-SKIP)} aria-label="10 saniye geri">
              <SkipIcon back />
            </button>
            <button className="ctl ctl-main" data-nav data-nav-default onClick={togglePlay}
              aria-label={status === 'paused' ? 'Oynat' : 'Duraklat'}>
              {status === 'paused' ? <PlayIcon /> : <PauseIcon />}
            </button>
            <button className="ctl" data-nav onClick={() => seekBy(SKIP)} aria-label="10 saniye ileri">
              <SkipIcon />
            </button>
          </div>
          <div className="group right">
            <button className="pill" data-nav onClick={() => setMenu('speed')}>
              Hız {speed === 1 ? 'Normal' : speed + 'x'}
            </button>
            <button className="pill" data-nav onClick={() => { refreshTracks(); setMenu('text'); }}>
              Altyazı{textSel >= 0 && texts[textSel] ? `: ${texts[textSel].label}` : ''}
            </button>
            {audios.length > 1 && (
              <button className="pill" data-nav onClick={() => { refreshTracks(); setMenu('audio'); }}>
                Ses: {audios[audioSel]?.label || '—'}
              </button>
            )}
            {next && onPlayNext && (
              <button className="pill" data-nav onClick={onPlayNext}>Sonraki bölüm</button>
            )}
          </div>
        </div>
      </div>

      {showUpNext && next && (
        <div className="up-next" data-nav-scope>
          <p className="muted small">Sonraki bölüm {Math.ceil(remaining)} sn içinde</p>
          <p className="up-next-title">{next.title}</p>
          {next.subtitle && <p className="muted small">{next.subtitle}</p>}
          <div className="up-next-actions">
            <button className="pill solid" data-nav data-nav-default autoFocus onClick={onPlayNext}>Şimdi oynat</button>
            <button className="pill" data-nav onClick={() => { setUpNextDismissed(true); showUi(true); }}>İptal</button>
          </div>
        </div>
      )}

      {menu && (
        <div className="menu-backdrop" onClick={closeMenu}>
          <div className="menu" data-nav-scope role="menu" onClick={(e) => e.stopPropagation()}>
            {menu === 'speed' && (
              <>
                <h3>Oynatma hızı</h3>
                {SPEEDS.map((r) => (
                  <MenuItem key={r} selected={r === speed} onClick={() => setRate(r)}>
                    {r === 1 ? 'Normal' : r + 'x'}
                  </MenuItem>
                ))}
              </>
            )}
            {menu === 'text' && (
              <>
                <h3>Altyazı</h3>
                <MenuItem selected={textSel < 0} onClick={() => { attached.current?.setText(-1); setTextSel(-1); closeMenu(); }}>
                  Kapalı
                </MenuItem>
                {texts.map((t) => (
                  <MenuItem key={t.id} selected={t.id === textSel}
                    onClick={() => { attached.current?.setText(t.id); setTextSel(t.id); closeMenu(); }}>
                    {t.label}
                  </MenuItem>
                ))}
                {!texts.length && <p className="muted small menu-note">Bu videoda altyazı bulunamadı.</p>}
              </>
            )}
            {menu === 'audio' && (
              <>
                <h3>Ses dili</h3>
                {audios.map((t) => (
                  <MenuItem key={t.id} selected={t.id === audioSel}
                    onClick={() => { attached.current?.setAudio(t.id); setAudioSel(t.id); closeMenu(); }}>
                    {t.label}
                  </MenuItem>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MenuItem({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={'menu-item' + (selected ? ' selected' : '')} data-nav data-nav-default={selected || undefined}
      role="menuitemradio" aria-checked={selected} onClick={onClick}>
      <span className="check" aria-hidden>{selected ? '✓' : ''}</span>
      {children}
    </button>
  );
}

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
);
const PauseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden><path fill="currentColor" d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>
);
function SkipIcon({ back }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden style={back ? undefined : { transform: 'scaleX(-1)' }}>
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path fill="currentColor" d="M4 3.5v5h5z" />
      <text x="12" y="15.2" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="currentColor"
        style={back ? undefined : { transform: 'scaleX(-1)', transformOrigin: '12px 12px' }}>10</text>
    </svg>
  );
}

