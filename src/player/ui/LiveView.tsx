import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerController } from '../core/controller';
import type { PlaybackSource } from '../core/types';
import type { Account } from '../../lib/storage';
import type { Channel, EpgEntry } from '../../lib/types';
import { isWebOS, Keys } from '../../lib/platform';
import { useBack } from '../../lib/useBack';
import { isArchived } from '../../providers/xtream';
import { digitOf, focusDefault, revealProps, useAutoHide, useKeys, useNow, useSnapshot } from './hooks';
import { cachedEpg, dayLabel, hasEpg, hm, loadEpg, nowIndex } from './epg';
import { ErrorCard, SettingsSheet, SleepBadge, SleepWarning, StatusLayer, Timeline, type ErrorAction, type SheetPage } from './Panels';
import { GestureLayer } from './Gestures';
import { BackIcon, DownIcon, GearIcon, GuideIcon, PauseIcon, PlayIcon, StarIcon, StopIcon, UpIcon } from './icons';
import { isFavChannel, toggleFavChannel, useLibrary } from '../../lib/library';
import { fmtTime } from '../../lib/progress';

// A. Live TV screen (docs/player/PLAYER_SPEC.md §A).

const ZAP_DEBOUNCE = 250;
const IDENTITY_MS = 3000;
const NUMBER_WAIT = 1500;

interface Props {
  ctrl: PlayerController;
  account: Account;
  channel: Channel;
  channels: Channel[];
  onChannel: (c: Channel) => void;
  onCatchup: (channel: Channel, programmes: EpgEntry[], index: number) => void;
  onClose: () => void;
  onFullscreen: () => void;
}

/** Xtream servers usually offer the same live stream as MPEG-TS; the TV plays it if HLS fails. */
function liveSource(c: Channel): PlaybackSource {
  const alt = isWebOS && /\/live\/.+\.m3u8$/.test(c.url) ? [c.url.replace(/\.m3u8$/, '.ts')] : undefined;
  return { id: c.id, kind: 'live', url: c.url, alternates: alt };
}

export function LiveView({ ctrl, account, channel, channels, onChannel, onCatchup, onClose, onFullscreen }: Props) {
  const snap = useSnapshot(ctrl);
  useLibrary();
  const fav = isFavChannel(channel.id);
  const root = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState<SheetPage | null>(null);
  const [guide, setGuide] = useState(false);
  const [digits, setDigits] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [identity, setIdentity] = useState(true);
  const [epg, setEpg] = useState<EpgEntry[]>(() => cachedEpg(channel) || []);
  const prevChannel = useRef<string | null>(null);
  const lastZap = useRef(0);
  const now = useNow(30000);
  const caps = snap.capabilities;
  const pinned = snap.status === 'paused' || snap.status === 'error' || !!sheet || guide;
  // Live opens with just the channel identity; controls come with OK / a tap.
  const ui = useAutoHide(pinned, false);

  // ---- loading with fast zapping: identity updates at once, the stream after 250 ms of quiet
  const loadedId = useRef<string | null>(null);
  useEffect(() => {
    if (loadedId.current && loadedId.current !== channel.id) prevChannel.current = loadedId.current;
    loadedId.current = channel.id;
    setIdentity(true);
    const t0 = Date.now();
    const quick = t0 - lastZap.current > 600;
    lastZap.current = t0;
    const load = window.setTimeout(() => ctrl.load(liveSource(channel)), quick ? 0 : ZAP_DEBOUNCE);
    const hide = window.setTimeout(() => setIdentity(false), IDENTITY_MS);
    return () => {
      window.clearTimeout(load);
      window.clearTimeout(hide);
    };
  }, [ctrl, channel]);

  // ---- guide data (background, never blocks playback)
  useEffect(() => {
    setEpg(cachedEpg(channel) || []);
    if (!hasEpg(account, channel)) return;
    let alive = true;
    const t = window.setTimeout(() => {
      loadEpg(account, channel).then((list) => alive && setEpg(list));
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [account, channel]);

  const idx = nowIndex(epg, now);
  const current = idx >= 0 ? epg[idx] : undefined;
  const following = idx >= 0 ? epg[idx + 1] : undefined;
  const progress = current ? Math.min(1, Math.max(0, (now - current.start.getTime()) / (current.end.getTime() - current.start.getTime()))) : 0;
  const guideAvailable = hasEpg(account, channel);

  const step = useCallback(
    (delta: number) => {
      const i = channels.findIndex((c) => c.id === channel.id);
      if (i < 0 || channels.length < 2) return;
      onChannel(channels[(i + delta + channels.length) % channels.length]);
    },
    [channels, channel, onChannel],
  );

  const toPrevious = useCallback(() => {
    const id = prevChannel.current;
    const c = id ? channels.find((x) => x.id === id) : undefined;
    if (c) onChannel(c);
  }, [channels, onChannel]);

  // ---- number entry: 1.5 s after the last digit; a lone 0 = previous channel
  useEffect(() => {
    if (!digits) return;
    const t = window.setTimeout(() => {
      setDigits('');
      if (digits === '0') return toPrevious();
      const n = Number(digits);
      const c = channels.find((x) => x.num === n);
      if (c) onChannel(c);
      else {
        setNotFound(true);
        window.setTimeout(() => setNotFound(false), 1500);
      }
    }, NUMBER_WAIT);
    return () => window.clearTimeout(t);
  }, [digits, channels, onChannel, toPrevious]);

  const showControls = useCallback(() => {
    ui.show();
    focusDefault(root.current);
  }, [ui]);

  const openGuide = useCallback(() => {
    if (!guideAvailable) return;
    setGuide(true);
  }, [guideAvailable]);

  useBack(() => {
    if (sheet) setSheet(null);
    else if (guide) setGuide(false);
    else if (ui.visible && snap.status !== 'error' && snap.status !== 'paused') ui.hide();
    else onClose();
  });

  useKeys((e) => {
    const d = digitOf(e);
    if (d != null) {
      setDigits((s) => (s + d).slice(0, 4));
      return true;
    }
    switch (e.keyCode) {
      case Keys.CH_UP:
        step(-1);
        return true;
      case Keys.CH_DOWN:
        step(1);
        return true;
      case Keys.PLAY:
      case Keys.PAUSE:
      case Keys.PLAY_PAUSE:
        ctrl.toggle();
        ui.show();
        return true;
      case Keys.STOP:
        onClose();
        return true;
      case Keys.RED:
        toggleFavChannel(channel.id);
        ui.show();
        return true;
      case Keys.GREEN:
        if (guide) setGuide(false);
        else openGuide();
        return true;
      case Keys.YELLOW:
        setSheet(sheet === 'info' ? null : 'info');
        return true;
      case Keys.BLUE:
        setSheet(sheet ? null : 'root');
        return true;
    }
    if (sheet || guide) return false; // panels are ordinary focus lists
    if (snap.status === 'error') {
      // Up / down still zap from the error card (spec A.6).
      if (e.keyCode === Keys.UP || e.keyCode === Keys.DOWN) {
        step(e.keyCode === Keys.UP ? -1 : 1);
        return true;
      }
      return false;
    }
    if (!ui.visible) {
      switch (e.keyCode) {
        case Keys.UP:
          step(-1);
          return true;
        case Keys.DOWN:
          step(1);
          return true;
        case Keys.LEFT:
        case Keys.RIGHT:
          if (guideAvailable) openGuide();
          else showControls();
          return true;
        case Keys.ENTER:
          showControls();
          return true;
      }
      return false;
    }
    if (e.keyCode === Keys.LEFT || e.keyCode === Keys.RIGHT) {
      if (document.activeElement && document.activeElement.classList.contains('scrubber')) {
        ctrl.seekBy(e.keyCode === Keys.LEFT ? -10 : 10);
        ui.show();
        return true;
      }
    }
    ui.show();
    return false;
  });

  const errorActions: ErrorAction[] = useMemo(() => {
    const k = snap.error ? snap.error.kind : null;
    if (k === 'auth') return [{ label: 'Kanallara dön', onClick: onClose }];
    if (k === 'unsupported' || k === 'notfound') return [{ label: 'Sonraki kanal', onClick: () => step(1) }];
    return [
      { label: 'Tekrar dene', onClick: () => ctrl.retry() },
      { label: 'Sonraki kanal', onClick: () => step(1) },
    ];
  }, [snap.error, ctrl, step, onClose]);

  const stopped = snap.status === 'paused' && !caps.liveDvr;
  const showDvr = caps.liveDvr && snap.seekableEnd > snap.seekableStart;
  const behind = snap.behindLive > 10;
  const sleepEnd = current ? { label: `Program bitince (${hm(current.end)})`, at: current.end.getTime() } : null;

  return (
    <div ref={root} className={'player-ui live' + (ui.visible ? ' show-ui' : '')} {...revealProps(ui.show)}>
      <GestureLayer
        onTap={() => (ui.visible ? ui.hide() : ui.show())}
        onDoubleTap={caps.fullscreen ? () => onFullscreen() : undefined}
        onSwipeV={(dir) => step(dir)}
      />

      <StatusLayer snap={snap} />
      {stopped && <div className="status-layer"><p>Canlı yayın durduruldu</p></div>}
      <ErrorCard snap={snap} kind="live" actions={errorActions} />

      {(digits || notFound) && (
        <div className="number-entry" aria-live="assertive">{notFound ? 'Kanal bulunamadı' : digits}</div>
      )}

      <div className="player-top">
        <button className="icon-btn glass" data-nav onClick={onClose} aria-label="Menüye dön"><BackIcon /></button>
        <span className={'badge live-badge' + (behind ? ' behind' : '')}>CANLI</span>
        <div className="top-right">
          <SleepBadge snap={snap} />
          <span className="clock">{hm(new Date(now))}</span>
        </div>
      </div>

      <div className={'player-bar' + (identity && !ui.visible ? ' identity' : '')}>
        <div className="now">
          <span className="now-num">{channel.num}</span>
          {channel.logo && <img className="now-logo" src={channel.logo} alt="" referrerPolicy="no-referrer" />}
          <div className="now-text">
            <h2>{channel.name}</h2>
            {current ? (
              <>
                <p className="programme"><span>{hm(current.start)}–{hm(current.end)}</span> {current.title}</p>
                {!showDvr && <div className="epg-progress" aria-hidden><div style={{ transform: `scaleX(${progress})` }} /></div>}
                {following && <p className="muted small">Sonra {hm(following.start)} {following.title}</p>}
              </>
            ) : (
              <p className="muted small">{guideAvailable ? 'Yayın akışı yükleniyor' : 'Yayın akışı bilgisi yok'}</p>
            )}
          </div>
        </div>

        {showDvr && (
          <Timeline
            min={snap.seekableStart}
            max={snap.seekableEnd}
            position={snap.position}
            buffered={snap.bufferedEnd}
            label={(t) => (snap.seekableEnd - t > 5 ? `−${fmtTime(snap.seekableEnd - t)}` : 'Canlı')}
            left={behind ? `−${fmtTime(snap.behindLive)}` : ''}
            right="Canlı"
            onSeek={(t) => ctrl.seekTo(t)}
          />
        )}

        <div className="controls">
          <button className="ctl" data-nav onClick={() => step(-1)} aria-label="Önceki kanal"><UpIcon /></button>
          <button className="ctl ctl-main" data-nav data-nav-default onClick={() => ctrl.toggle()}
            aria-label={snap.status === 'paused' ? 'Oynat' : caps.liveDvr ? 'Duraklat' : 'Durdur'}>
            {snap.status === 'paused' ? <PlayIcon /> : caps.liveDvr ? <PauseIcon /> : <StopIcon />}
          </button>
          <button className="ctl" data-nav onClick={() => step(1)} aria-label="Sonraki kanal"><DownIcon /></button>
          {showDvr && behind && (
            <button className="pill" data-nav onClick={() => ctrl.goLive()}>Canlıya dön</button>
          )}
          {guideAvailable && (
            <button className="pill" data-nav onClick={openGuide}><GuideIcon /> Yayın akışı</button>
          )}
          <button className={'ctl' + (fav ? ' on' : '')} data-nav onClick={() => toggleFavChannel(channel.id)}
            aria-pressed={fav} aria-label={fav ? 'Favorilerden çıkar' : 'Favorilere ekle'}><StarIcon on={fav} /></button>
          <button className="ctl" data-nav onClick={() => setSheet('root')} aria-label="Ayarlar"><GearIcon /></button>
        </div>
        <p className="hint tv-only">▲▼ kanal · ◀▶ yayın akışı · rakamlarla kanal no · 0 önceki kanal · kırmızı favori</p>
      </div>

      {guide && (
        <MiniGuide
          channel={channel}
          channels={channels}
          epg={epg}
          now={now}
          onChannel={(c) => onChannel(c)}
          onArchive={(i) => {
            setGuide(false);
            onCatchup(channel, epg, i);
          }}
          onClose={() => setGuide(false)}
        />
      )}

      {sheet && (
        <SettingsSheet ctrl={ctrl} snap={snap} kind="live" page={sheet} onPage={setSheet} sleepEnd={sleepEnd} />
      )}
      <SleepWarning ctrl={ctrl} snap={snap} />
    </div>
  );
}

// ---------------------------------------------------------------- mini EPG

function MiniGuide(props: {
  channel: Channel;
  channels: Channel[];
  epg: EpgEntry[];
  now: number;
  onChannel: (c: Channel) => void;
  onArchive: (index: number) => void;
  onClose: () => void;
}) {
  const { channel, channels, epg, now } = props;
  const ref = useRef<HTMLDivElement>(null);
  const cur = nowIndex(epg, now);
  // Today and the archived past only; old non-archived entries are noise.
  const visible = epg
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.end.getTime() > now - 6 * 3600000 || isArchived(p, channel.archiveDays || 0, now));
  const ci = channels.findIndex((c) => c.id === channel.id);
  const around = [-2, -1, 1, 2]
    .map((d) => channels[(ci + d + channels.length) % channels.length])
    .filter((c, i, a) => c && c.id !== channel.id && a.findIndex((x) => x.id === c.id) === i);

  useEffect(() => {
    focusDefault(ref.current);
  }, []);

  let lastDay = '';
  return (
    <div className="mini-guide" data-nav-scope ref={ref} role="dialog" aria-label="Yayın akışı">
      <div className="guide-head">
        <h3>{channel.name}</h3>
        <button className="menu-back" data-nav onClick={props.onClose} aria-label="Kapat">×</button>
      </div>
      <div className="guide-list">
        {!epg.length && <p className="muted small">Yayın akışı yükleniyor veya bu kanal için yok.</p>}
        {visible.map(({ p, i }) => {
          const day = dayLabel(p.start, new Date(now));
          const head = day !== lastDay ? day : null;
          lastDay = day;
          const archived = isArchived(p, channel.archiveDays || 0, now);
          const isNow = i === cur;
          const past = p.end.getTime() <= now;
          return (
            <div key={i}>
              {head && <p className="guide-day">{head}</p>}
              <button
                className={'guide-item' + (isNow ? ' now' : '') + (past && !archived ? ' past' : '')}
                data-nav
                data-nav-default={isNow || undefined}
                onClick={() => (archived ? props.onArchive(i) : isNow ? props.onClose() : undefined)}
                aria-label={`${hm(p.start)} ${p.title}${archived ? ', arşivden izle' : ''}`}
              >
                <span className="guide-time">{hm(p.start)}</span>
                <span className="guide-title">{p.title}</span>
                {isNow && <span className="badge">Şimdi</span>}
                {archived && <span className="badge archive" title="Arşivden izle">↺ Arşiv</span>}
              </button>
            </div>
          );
        })}
      </div>
      {around.length > 0 && (
        <div className="guide-around">
          {around.map((c) => (
            <button key={c.id} className="guide-channel" data-nav onClick={() => props.onChannel(c)}>
              <span className="num">{c.num}</span> {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
