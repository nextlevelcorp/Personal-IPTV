import { useCallback, useEffect, useRef, useState } from 'react';
import type { Account } from '../lib/storage';
import type { Channel, EpgEntry } from '../lib/types';
import { attachStream, type Attached } from '../lib/video';
import { shortEpg } from '../lib/xtream';
import { Keys } from '../lib/platform';
import { useBack } from '../lib/useBack';

interface Props {
  account: Account;
  channel: Channel;
  channels: Channel[];
  onChange: (c: Channel) => void;
  onClose: () => void;
}

const HIDE_AFTER = 4500;

export function Player({ account, channel, channels, onChange, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'loading' | 'playing' | 'paused' | 'error'>('loading');
  const [error, setError] = useState('');
  const [overlay, setOverlay] = useState(true);
  const [epg, setEpg] = useState<EpgEntry[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const hideTimer = useRef<number | undefined>(undefined);

  const showOverlay = useCallback(() => {
    setOverlay(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setOverlay(false), HIDE_AFTER);
  }, []);

  // (Re)attach the stream whenever the channel changes. One <video> element is
  // reused for zapping: webOS has a single hardware video pipeline.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let attached: Attached | null = null;
    let cancelled = false;
    setStatus('loading');
    setError('');
    showOverlay();
    attachStream(v, channel.url, (msg) => {
      setError(msg);
      setStatus('error');
    }).then((a) => {
      if (cancelled) a.destroy();
      else {
        attached = a;
        v.play().catch(() => {
          /* autoplay may need a tap on iPhone; the play button covers it */
        });
      }
    });
    return () => {
      cancelled = true;
      attached?.destroy();
    };
  }, [channel, showOverlay]);

  // Now / next programme (Xtream only).
  useEffect(() => {
    setEpg([]);
    if (account.kind !== 'xtream' || !channel.streamId) return;
    let alive = true;
    shortEpg(account, channel.streamId, 2)
      .then((list) => alive && setEpg(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [account, channel]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);

  const step = useCallback(
    (delta: number) => {
      const i = channels.findIndex((c) => c.id === channel.id);
      if (i < 0) return;
      const next = channels[(i + delta + channels.length) % channels.length];
      onChange(next);
    },
    [channels, channel, onChange],
  );

  const togglePlay = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
    showOverlay();
  }, [showOverlay]);

  useBack(() => {
    if (overlay && status !== 'error') {
      window.clearTimeout(hideTimer.current);
      setOverlay(false);
    } else onClose();
  });

  // Remote keys. Capture phase so the global arrow navigation never sees them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (e.keyCode) {
        case Keys.UP:
        case Keys.CH_UP:
          step(-1);
          break;
        case Keys.DOWN:
        case Keys.CH_DOWN:
          step(1);
          break;
        case Keys.ENTER:
          if (!overlay) showOverlay();
          else togglePlay();
          break;
        case Keys.PLAY:
        case Keys.PAUSE:
        case Keys.PLAY_PAUSE:
          togglePlay();
          break;
        case Keys.STOP:
          onClose();
          break;
        case Keys.LEFT:
        case Keys.RIGHT:
          showOverlay();
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step, togglePlay, showOverlay, overlay, onClose]);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const current = epg.find((p) => p.start.getTime() <= now && p.end.getTime() > now) || epg[0];
  const following = current ? epg[epg.indexOf(current) + 1] : undefined;
  const progress = current
    ? Math.min(1, Math.max(0, (now - current.start.getTime()) / (current.end.getTime() - current.start.getTime())))
    : 0;
  const hm = (d: Date) => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className={'player' + (overlay ? ' show-ui' : '')} data-nav-scope onMouseMove={showOverlay}>
      <video
        ref={video}
        className="player-video"
        playsInline
        autoPlay
        onClick={showOverlay}
        onPlaying={() => setStatus('playing')}
        onPause={() => setStatus((s) => (s === 'error' ? s : 'paused'))}
        onWaiting={() => setStatus((s) => (s === 'error' ? s : 'loading'))}
        onError={() => {
          setError('Yayın açılamadı. Kanal şu an yayında olmayabilir.');
          setStatus('error');
        }}
      />

      {status === 'loading' && <div className="spinner center" aria-label="Yükleniyor" />}
      {status === 'error' && (
        <div className="player-error" role="alert">
          <p>{error}</p>
          <p className="muted">Yukarı veya aşağı tuşuyla başka kanala geçebilirsin.</p>
        </div>
      )}

      <div className="player-top">
        <button className="icon-btn glass" onClick={onClose} aria-label="Kanallara dön">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <path fill="currentColor" d="M15.4 4.6a1 1 0 0 1 0 1.4L9.4 12l6 6a1 1 0 1 1-1.4 1.4l-6.7-6.7a1 1 0 0 1 0-1.4L14 4.6a1 1 0 0 1 1.4 0Z" />
          </svg>
        </button>
      </div>

      <div className="player-bar">
        <div className="now">
          <span className="now-num">{channel.num}</span>
          <div className="now-text">
            <h2>{channel.name}</h2>
            {current ? (
              <>
                <p className="programme">
                  <span>{hm(current.start)}–{hm(current.end)}</span> {current.title}
                </p>
                <div className="epg-progress" aria-hidden>
                  <div style={{ transform: `scaleX(${progress})` }} />
                </div>
                {following && (
                  <p className="muted small">Sonra {hm(following.start)} {following.title}</p>
                )}
              </>
            ) : (
              <p className="muted small">Yayın akışı bilgisi yok</p>
            )}
          </div>
        </div>
        <div className="controls">
          <button className="ctl" onClick={() => step(-1)} aria-label="Önceki kanal">
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path fill="currentColor" d="M12 7.6 5.7 14a1 1 0 0 0 1.4 1.4L12 10.4l4.9 5a1 1 0 0 0 1.4-1.4L12 7.6Z" /></svg>
          </button>
          <button className="ctl ctl-main" onClick={togglePlay} aria-label={status === 'paused' ? 'Oynat' : 'Duraklat'}>
            {status === 'paused' ? (
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden><path fill="currentColor" d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg>
            )}
          </button>
          <button className="ctl" onClick={() => step(1)} aria-label="Sonraki kanal">
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path fill="currentColor" d="M12 16.4 18.3 10a1 1 0 0 0-1.4-1.4L12 13.6l-4.9-5A1 1 0 0 0 5.7 10l6.3 6.4Z" /></svg>
          </button>
        </div>
        <p className="hint tv-only">Yukarı ve aşağı ile kanal değiştir, OK ile duraklat, geri ile kanallara dön</p>
      </div>
    </div>
  );
}
