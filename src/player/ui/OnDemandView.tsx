import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlayerController } from '../core/controller';
import type { ContentKind, PlaybackSource, PlayerSnapshot } from '../core/types';
import { Keys } from '../../lib/platform';
import { useBack } from '../../lib/useBack';
import { fmtTime } from '../../lib/progress';
import { focusDefault, revealProps, useAutoHide, useKeys, useSnapshot } from './hooks';
import { fmtDelta, useSeekAccumulator } from './seek';
import { ErrorCard, SettingsSheet, SleepBadge, SleepWarning, StatusLayer, Timeline, type ErrorAction, type SheetPage, type SleepEndOption } from './Panels';
import { GestureLayer } from './Gestures';
import { BackIcon, FullIcon, GearIcon, PauseIcon, PipIcon, PlayIcon, SkipIcon } from './icons';

// Shared screen for content with a timeline: B. VOD and C. catch-up
// (docs/player/PLAYER_SPEC.md §B, §C). The wrappers add what differs.

const INTERVAL_KEY = 'ptv.seekInterval.v1';
const SAVE_EVERY = 10000;

function savedInterval() {
  const n = Number(localStorage.getItem(INTERVAL_KEY));
  return [5, 10, 15, 30].indexOf(n) >= 0 ? n : 10;
}

export interface OnDemandProps {
  ctrl: PlayerController;
  kind: Exclude<ContentKind, 'live'>;
  source: PlaybackSource;
  title: string;
  subtitle?: string;
  loadingText?: string;
  /** Timeline labels; default is elapsed / remaining. */
  clock?: { label: (t: number) => string; left: (s: PlayerSnapshot) => string; right: (s: PlayerSnapshot) => string };
  /** Extra pills on the right of the control bar. */
  extraButtons?: ReactNode;
  /** Extra pill in the top bar (e.g. "Canlıya geç"). */
  topAction?: ReactNode;
  /** Cards drawn over the video (up next, end of programme ...). */
  overlay?: (snap: PlayerSnapshot) => ReactNode;
  /** Keys handled by the wrapper first (CH+/−, red). */
  extraKeys?: (e: KeyboardEvent) => boolean;
  errorActions: (snap: PlayerSnapshot) => ErrorAction[];
  sleepEnd?: SleepEndOption | null;
  /** Called every 10 s while playing, on pause, on hide and on close. */
  onSave?: (position: number, duration: number) => void;
  onClose: () => void;
  onFullscreen: () => void;
  onPip: () => void;
}

export function OnDemandView(p: OnDemandProps) {
  const { ctrl, source } = p;
  const snap = useSnapshot(ctrl);
  const caps = snap.capabilities;
  const root = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState<SheetPage | null>(null);
  const [interval, setIntervalState] = useState(savedInterval);
  const pinned = snap.status === 'paused' || snap.status === 'error' || snap.status === 'ended' || !!sheet;
  const ui = useAutoHide(pinned);

  // ---- load
  useEffect(() => {
    ctrl.load(source);
    // source.id identifies the content; a new object for the same id must not reload
  }, [ctrl, source.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- progress saving (spec B.4)
  const saveRef = useRef(p.onSave);
  saveRef.current = p.onSave;
  const lastSaved = useRef(-1);
  const save = useCallback(() => {
    const s = ctrl.getSnapshot();
    if (!saveRef.current || !s.duration || s.source?.id !== source.id) return;
    const pos = Math.floor(ctrl.video.currentTime || s.position);
    if (pos === lastSaved.current) return;
    lastSaved.current = pos;
    saveRef.current(pos, s.duration);
  }, [ctrl, source.id]);
  useEffect(() => {
    lastSaved.current = -1;
    const t = window.setInterval(() => {
      if (ctrl.getSnapshot().status === 'playing') save();
    }, SAVE_EVERY);
    const onHide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      save();
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [ctrl, save]);
  useEffect(() => {
    if (snap.status === 'paused' || snap.status === 'ended') save();
  }, [snap.status, save]);

  // ---- seeking
  const min = snap.seekableStart;
  const max = snap.duration || snap.seekableEnd;
  const seek = useSeekAccumulator({
    base: interval,
    position: () => ctrl.video.currentTime,
    min,
    max: Math.max(min, max - 0.5),
    commit: (at) => ctrl.seekTo(at),
  });
  const press = (dir: 1 | -1, fixed?: number) => {
    if (!caps.seek) return;
    seek.press(dir, fixed);
    ui.show();
  };

  const setInterval = (s: number) => {
    setIntervalState(s);
    try { localStorage.setItem(INTERVAL_KEY, String(s)); } catch { /* ignore */ }
  };

  const showControls = () => {
    ui.show();
    focusDefault(root.current);
  };

  useBack(() => {
    if (sheet) {
      setSheet(null);
      showControls();
    } else if (ui.visible && (snap.status === 'playing' || snap.status === 'buffering')) ui.hide();
    else p.onClose();
  });

  useKeys((e) => {
    if (p.extraKeys && p.extraKeys(e)) return true;
    switch (e.keyCode) {
      case Keys.PLAY:
      case Keys.PAUSE:
      case Keys.PLAY_PAUSE:
        ctrl.toggle();
        ui.show();
        return true;
      case Keys.FF:
        press(1, 30);
        return true;
      case Keys.RW:
        press(-1, 30);
        return true;
      case Keys.STOP:
        p.onClose();
        return true;
      case Keys.GREEN:
        if (caps.subtitleTracks) setSheet(sheet === 'text' ? null : 'text');
        return true;
      case Keys.YELLOW:
        setSheet(sheet === 'info' ? null : 'info');
        return true;
      case Keys.BLUE:
        setSheet(sheet ? null : 'root');
        return true;
    }
    if (sheet) return false;
    const onBar = !!document.activeElement && document.activeElement.classList.contains('scrubber');
    if (!ui.visible) {
      switch (e.keyCode) {
        case Keys.LEFT:
        case Keys.RIGHT: {
          press(e.keyCode === Keys.LEFT ? -1 : 1);
          // Further presses keep seeking from the timeline (like YouTube on TV).
          const bar = root.current ? root.current.querySelector<HTMLElement>('.scrubber') : null;
          if (bar) bar.focus({ preventScroll: true });
          return true;
        }
        case Keys.ENTER:
          ctrl.toggle();
          ui.show();
          focusDefault(root.current);
          return true;
        case Keys.UP:
        case Keys.DOWN:
          showControls();
          return true;
      }
      return false;
    }
    if ((e.keyCode === Keys.LEFT || e.keyCode === Keys.RIGHT) && (onBar || seek.pending)) {
      press(e.keyCode === Keys.LEFT ? -1 : 1);
      return true;
    }
    if (e.keyCode === Keys.ENTER && onBar) {
      seek.flush();
      ctrl.toggle();
      return true;
    }
    ui.show();
    return false;
  });

  const remaining = Math.max(0, snap.duration - snap.position);
  const clock = p.clock || { label: (t: number) => fmtTime(t), left: (s: PlayerSnapshot) => fmtTime(s.position), right: () => '−' + fmtTime(remaining) };
  const paused = snap.status === 'paused' || snap.status === 'ended';

  return (
    <div ref={root} className={'player-ui vod' + (ui.visible ? ' show-ui' : '')} {...revealProps(ui.show)}>
      <GestureLayer
        onTap={() => (ui.visible ? ui.hide() : ui.show())}
        onDoubleTap={(zone) => {
          if (zone === 'center') {
            if (caps.fullscreen) p.onFullscreen();
            return;
          }
          press(zone === 'left' ? -1 : 1);
        }}
      />

      <StatusLayer snap={snap} loadingText={p.loadingText} />
      {seek.pending && <div className="nudge">{fmtDelta(seek.pending.delta)}</div>}
      <ErrorCard snap={snap} kind={p.kind} actions={p.errorActions(snap)} />

      <div className="player-top">
        <button className="icon-btn glass" data-nav onClick={p.onClose} aria-label="Geri dön"><BackIcon /></button>
        <div className="top-title">
          <h2>{p.title}</h2>
          {p.subtitle && <p>{p.subtitle}</p>}
        </div>
        <div className="top-right">
          {p.topAction}
          <SleepBadge snap={snap} />
        </div>
      </div>

      <div className="player-bar">
        {caps.seek ? (
          <Timeline
            min={min}
            max={max}
            position={snap.position}
            buffered={snap.bufferedEnd}
            pending={seek.pending ? seek.pending.at : null}
            label={clock.label}
            left={clock.left(snap)}
            right={clock.right(snap)}
            onSeek={(t) => ctrl.seekTo(t)}
          />
        ) : (
          <div className="timeline static"><span className="t">{clock.left(snap)}</span></div>
        )}

        <div className="vod-controls">
          <div className="group">
            {caps.seek && (
              <button className="ctl" data-nav onClick={() => press(-1, interval)} aria-label={`${interval} saniye geri`}>
                <SkipIcon back sec={interval} />
              </button>
            )}
            <button className="ctl ctl-main" data-nav data-nav-default onClick={() => ctrl.toggle()} aria-label={paused ? 'Oynat' : 'Duraklat'}>
              {paused ? <PlayIcon /> : <PauseIcon />}
            </button>
            {caps.seek && (
              <button className="ctl" data-nav onClick={() => press(1, interval)} aria-label={`${interval} saniye ileri`}>
                <SkipIcon sec={interval} />
              </button>
            )}
          </div>
          <div className="group right">
            {caps.playbackRate && (
              <button className="pill" data-nav onClick={() => setSheet('speed')}>Hız {snap.rate === 1 ? 'Normal' : snap.rate + 'x'}</button>
            )}
            {caps.subtitleTracks && (
              <button className="pill" data-nav onClick={() => setSheet('text')}>
                Altyazı{snap.textSel >= 0 && snap.textTracks[snap.textSel] ? `: ${snap.textTracks[snap.textSel].label}` : ''}
              </button>
            )}
            {caps.audioTracks && (
              <button className="pill" data-nav onClick={() => setSheet('audio')}>
                Ses: {snap.audioTracks[snap.audioSel] ? snap.audioTracks[snap.audioSel].label : '—'}
              </button>
            )}
            {p.extraButtons}
            {caps.pictureInPicture && (
              <button className="ctl small" data-nav onClick={p.onPip} aria-label="Resim içinde resim"><PipIcon /></button>
            )}
            {caps.fullscreen && (
              <button className="ctl small" data-nav onClick={p.onFullscreen} aria-label="Tam ekran"><FullIcon /></button>
            )}
            <button className="ctl small" data-nav onClick={() => setSheet('root')} aria-label="Ayarlar"><GearIcon /></button>
          </div>
        </div>
      </div>

      {p.overlay && p.overlay(snap)}

      {sheet && (
        <SettingsSheet
          ctrl={ctrl}
          snap={snap}
          kind={p.kind}
          page={sheet}
          onPage={(pg) => {
            setSheet(pg);
            if (!pg) showControls();
          }}
          seekInterval={interval}
          onSeekInterval={setInterval}
          sleepEnd={p.sleepEnd}
        />
      )}
      <SleepWarning ctrl={ctrl} snap={snap} remainingContent={snap.duration ? remaining : undefined} />
    </div>
  );
}
