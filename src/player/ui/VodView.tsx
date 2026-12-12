import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerController } from '../core/controller';
import type { PlaybackSource } from '../core/types';
import type { Playable } from '../../lib/types';
import { fmtTime, resumeAt, saveProgress } from '../../lib/progress';
import { focusFirst } from '../../lib/spatialNav';
import { useBack } from '../../lib/useBack';
import { usePrefs } from '../../lib/prefs';
import { OnDemandView } from './OnDemandView';
import { knownUnsupported } from './messages';

// B. Movie / episode screen (docs/player/PLAYER_SPEC.md §B).

const UP_NEXT_LEAD = 25;

interface Props {
  ctrl: PlayerController;
  item: Playable;
  /** Start here instead of the saved position ("Baştan başla" = 0). */
  startAt?: number;
  next?: Playable | null;
  onNext?: () => void;
  onClose: () => void;
  onFullscreen: () => void;
  onPip: () => void;
}

export function VodView({ ctrl, item, startAt, next, onNext, onClose, onFullscreen, onPip }: Props) {
  const [dismissed, setDismissed] = useState(false);
  const autoplay = usePrefs().autoplayNext;
  const from = useMemo(() => (startAt != null ? startAt : resumeAt(item.key)), [item.key, startAt]);
  const source: PlaybackSource = useMemo(
    () => ({ id: item.key, kind: 'vod', url: item.url, startAt: from }),
    [item.key, item.url, from],
  );
  useEffect(() => setDismissed(false), [item.key]);

  if (knownUnsupported(item.url)) return <Unsupported title={item.title} onClose={onClose} />;

  return (
    <OnDemandView
      ctrl={ctrl}
      kind="vod"
      source={source}
      title={item.title}
      subtitle={item.subtitle}
      loadingText={from > 0 ? `Kaldığın yerden devam: ${fmtTime(from)}` : undefined}
      extraButtons={next && onNext ? <button className="pill" data-nav onClick={onNext}>Sonraki bölüm</button> : null}
      errorActions={() => [
        { label: 'Tekrar dene', onClick: () => ctrl.retry() },
        { label: 'Kapat', onClick: onClose },
      ]}
      sleepEnd={{ label: item.kind === 'episode' ? 'Bölüm bitince' : 'Film bitince', at: 'end' }}
      onSave={(pos, dur) => saveProgress(item, pos, dur)}
      overlay={(snap) => {
        const remaining = snap.duration - snap.position;
        if (snap.status === 'ended') {
          if (next && onNext && !dismissed && autoplay) return <AutoNext onNext={onNext} />;
          return <EndCard onReplay={() => ctrl.play()} onNext={next && onNext ? onNext : undefined} onClose={onClose} />;
        }
        if (next && onNext && !dismissed && autoplay && snap.duration > 60 && remaining > 0 && remaining <= UP_NEXT_LEAD) {
          return (
            <div className="up-next" data-nav-scope>
              <p className="muted small">Sonraki bölüm {Math.ceil(remaining)} sn içinde</p>
              <p className="up-next-title">{next.title}</p>
              {next.subtitle && <p className="muted small">{next.subtitle}</p>}
              <div className="up-next-actions">
                <button className="pill solid" data-nav data-nav-default autoFocus onClick={onNext}>Şimdi oynat</button>
                <button className="pill" data-nav onClick={() => setDismissed(true)}>İptal</button>
              </div>
            </div>
          );
        }
        return null;
      }}
      onClose={onClose}
      onFullscreen={onFullscreen}
      onPip={onPip}
    />
  );
}

function AutoNext({ onNext }: { onNext: () => void }) {
  useEffect(() => {
    onNext();
  }, [onNext]);
  return null;
}

function EndCard({ onReplay, onNext, onClose }: { onReplay: () => void; onNext?: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.setTimeout(() => focusFirst(ref.current), 0);
  }, []);
  return (
    <div className="player-error" data-nav-scope ref={ref}>
      <p>Bitti</p>
      <div className="error-actions">
        {onNext && <button className="pill solid" data-nav data-nav-default onClick={onNext}>Sonraki bölüm</button>}
        <button className={'pill' + (onNext ? '' : ' solid')} data-nav data-nav-default={!onNext || undefined} onClick={onReplay}>Tekrar izle</button>
        <button className="pill" data-nav onClick={onClose}>Kapat</button>
      </div>
    </div>
  );
}

function Unsupported({ title, onClose }: { title: string; onClose: () => void }) {
  useBack(onClose);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.setTimeout(() => focusFirst(ref.current), 0);
  }, []);
  return (
    <div className="player-ui show-ui">
      <div className="player-error" role="alert" ref={ref}>
        <p>{title}</p>
        <p className="muted">Bu dosya biçimi (MKV/AVI) bu cihazda oynatılamıyor. TV uygulamasında açılır.</p>
        <div className="error-actions">
          <button className="pill solid" data-nav data-nav-default onClick={onClose}>Kapat</button>
        </div>
      </div>
    </div>
  );
}
