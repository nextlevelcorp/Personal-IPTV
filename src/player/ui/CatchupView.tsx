import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerController } from '../core/controller';
import type { PlaybackSource } from '../core/types';
import type { Account } from '../../lib/storage';
import type { Channel, EpgEntry } from '../../lib/types';
import { isWebOS, Keys } from '../../lib/platform';
import { focusFirst } from '../../lib/spatialNav';
import { useBack } from '../../lib/useBack';
import { catchupUrl, isArchived } from '../../providers/xtream';
import { OnDemandView } from './OnDemandView';
import { credsOf, dayLabel, hm } from './epg';

// C. Catch-up / archive screen (docs/player/PLAYER_SPEC.md §C).

const NEXT_COUNTDOWN = 10;

interface Props {
  ctrl: PlayerController;
  account: Account;
  channel: Channel;
  programmes: EpgEntry[];
  index: number;
  onIndex: (i: number) => void;
  onLive: () => void;
  onClose: () => void;
  onFullscreen: () => void;
  onPip: () => void;
}

/** Index of the nearest archived programme before (-1) or after (+1) `from`, or -1. */
export function neighbourArchived(list: EpgEntry[], from: number, dir: 1 | -1, archiveDays: number, now = Date.now()) {
  for (let i = from + dir; i >= 0 && i < list.length; i += dir) if (isArchived(list[i], archiveDays, now)) return i;
  return -1;
}

export function CatchupView(props: Props) {
  const { ctrl, account, channel, programmes, index, onIndex, onLive } = props;
  const p = programmes[index];
  const days = channel.archiveDays || 0;
  const prev = neighbourArchived(programmes, index, -1, days);
  const next = neighbourArchived(programmes, index, 1, days);
  const creds = credsOf(account);

  const source: PlaybackSource | null = useMemo(() => {
    if (!creds || !channel.streamId || !p) return null;
    // The TV plays MPEG-TS natively; iPhone and browsers need HLS first.
    const order: ('ts' | 'm3u8')[] = isWebOS ? ['ts', 'm3u8'] : ['m3u8', 'ts'];
    const urls = order.map((ext) => catchupUrl(creds, channel.streamId!, p, ext)).filter((u): u is string => !!u);
    if (!urls.length) return null;
    return { id: `cu:${channel.id}:${p.start.getTime()}`, kind: 'catchup', url: urls[0], alternates: urls.slice(1), startAt: 0 };
  }, [creds, channel, p]);

  if (!p || !source) return <NoArchive onLive={onLive} onClose={props.onClose} />;

  const startMs = p.start.getTime();
  const at = (t: number) => hm(new Date(startMs + t * 1000));
  const when = `${dayLabel(p.start)} ${hm(p.start)}–${hm(p.end)}`;

  return (
    <OnDemandView
      ctrl={ctrl}
      kind="catchup"
      source={source}
      title={`${channel.name} · Arşiv`}
      subtitle={`${when}  ${p.title}`}
      loadingText={`Arşiv açılıyor: ${dayLabel(p.start)} ${hm(p.start)} ${p.title}`}
      clock={{ label: at, left: (s) => at(s.position), right: () => hm(p.end) }}
      topAction={<button className="pill live-pill" data-nav onClick={onLive}>Canlıya geç</button>}
      extraButtons={
        <>
          {prev >= 0 && <button className="pill" data-nav onClick={() => onIndex(prev)}>Önceki program</button>}
          {next >= 0 && <button className="pill" data-nav onClick={() => onIndex(next)}>Sonraki program</button>}
        </>
      }
      extraKeys={(e) => {
        if (e.keyCode === Keys.RED) {
          onLive();
          return true;
        }
        if (e.keyCode === Keys.CH_UP && prev >= 0) {
          onIndex(prev);
          return true;
        }
        if (e.keyCode === Keys.CH_DOWN && next >= 0) {
          onIndex(next);
          return true;
        }
        return false;
      }}
      errorActions={(snap) =>
        snap.error && (snap.error.kind === 'notfound' || snap.error.kind === 'unsupported')
          ? [{ label: 'Canlıya geç', onClick: onLive }]
          : [
              { label: 'Tekrar dene', onClick: () => ctrl.retry() },
              { label: 'Canlıya geç', onClick: onLive },
            ]
      }
      sleepEnd={{ label: 'Program bitince', at: 'end' }}
      overlay={(snap) =>
        snap.status === 'ended' ? (
          <ProgrammeEnd
            next={next >= 0 ? programmes[next] : null}
            onNext={() => onIndex(next)}
            onLive={onLive}
          />
        ) : null
      }
      onClose={props.onClose}
      onFullscreen={props.onFullscreen}
      onPip={props.onPip}
    />
  );
}

function ProgrammeEnd({ next, onNext, onLive }: { next: EpgEntry | null; onNext: () => void; onLive: () => void }) {
  const [left, setLeft] = useState(NEXT_COUNTDOWN);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.setTimeout(() => focusFirst(ref.current), 0);
    if (!next) return;
    const t = window.setInterval(() => setLeft((s) => s - 1), 1000);
    return () => window.clearInterval(t);
  }, [next]);
  useEffect(() => {
    if (next && left <= 0) onNext();
  }, [left, next, onNext]);
  return (
    <div className="up-next" data-nav-scope ref={ref}>
      {next ? (
        <>
          <p className="muted small">Sonraki program {Math.max(0, left)} sn içinde</p>
          <p className="up-next-title">{hm(next.start)} {next.title}</p>
          <div className="up-next-actions">
            <button className="pill solid" data-nav data-nav-default onClick={onNext}>Şimdi oynat</button>
            <button className="pill" data-nav onClick={onLive}>Canlıya geç</button>
          </div>
        </>
      ) : (
        <>
          <p className="up-next-title">Program bitti</p>
          <p className="muted small">Sonraki programın kaydı yok.</p>
          <div className="up-next-actions">
            <button className="pill solid" data-nav data-nav-default onClick={onLive}>Canlıya geç</button>
          </div>
        </>
      )}
    </div>
  );
}

function NoArchive({ onLive, onClose }: { onLive: () => void; onClose: () => void }) {
  useBack(onClose);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.setTimeout(() => focusFirst(ref.current), 0);
  }, []);
  return (
    <div className="player-ui show-ui">
      <div className="player-error" role="alert" ref={ref}>
        <p>Bu programın kaydı sağlayıcıda bulunamadı.</p>
        <div className="error-actions">
          <button className="pill solid" data-nav data-nav-default onClick={onLive}>Canlıya geç</button>
        </div>
      </div>
    </div>
  );
}
