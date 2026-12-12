import { useCallback, useEffect, useRef, useState } from 'react';
import { PlayerController } from '../core/controller';
import { selectAdapter } from '../adapters/select';
import type { Account } from '../../lib/storage';
import type { Channel, EpgEntry, Playable } from '../../lib/types';
import { LiveView } from './LiveView';
import { VodView } from './VodView';
import { CatchupView } from './CatchupView';

// Owns the one <video> element and the PlayerController for as long as any
// player screen is open, so switching live → archive → live reuses the same
// hardware pipeline (webOS has only one). Screens are pure UI on top.

export type PlayerRequest =
  | { kind: 'live'; channel: Channel }
  | { kind: 'vod'; queue: Playable[]; index: number; startAt?: number }
  | { kind: 'catchup'; channel: Channel; programmes: EpgEntry[]; index: number };

interface Props {
  request: PlayerRequest;
  account: Account;
  channels: Channel[];
  onRequest: (r: PlayerRequest) => void;
  onClose: () => void;
}

type FsVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void; webkitSetPresentationMode?: (m: string) => void };

export function PlayerHost({ request, account, channels, onRequest, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [ctrl, setCtrl] = useState<PlayerController | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const c = new PlayerController(v, selectAdapter(v));
    setCtrl(c);
    // Sleep timer fired: stop and go back to the home screen (spec 0.5).
    const off = c.onSleep(() => closeRef.current());
    return () => {
      off();
      c.destroy();
    };
  }, []);

  const fullscreen = useCallback(() => {
    const v = video.current as FsVideo | null;
    const f = frame.current;
    if (!v || !f) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (typeof f.requestFullscreen === 'function') void f.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
    else v.webkitEnterFullscreen?.();
  }, []);

  const pip = useCallback(() => {
    const v = video.current as FsVideo | null;
    if (!v) return;
    const d = document as Document & { pictureInPictureElement?: Element; exitPictureInPicture?: () => Promise<void> };
    if (d.pictureInPictureElement && d.exitPictureInPicture) void d.exitPictureInPicture().catch(() => {});
    else if (typeof (v as HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }).requestPictureInPicture === 'function') {
      void (v as HTMLVideoElement & { requestPictureInPicture: () => Promise<unknown> }).requestPictureInPicture().catch(() => {});
    } else v.webkitSetPresentationMode?.('picture-in-picture');
  }, []);

  let view = null;
  if (ctrl) {
    if (request.kind === 'live') {
      view = (
        <LiveView
          ctrl={ctrl}
          account={account}
          channel={request.channel}
          channels={channels}
          onChannel={(channel) => onRequest({ kind: 'live', channel })}
          onCatchup={(channel, programmes, index) => onRequest({ kind: 'catchup', channel, programmes, index })}
          onClose={onClose}
          onFullscreen={fullscreen}
        />
      );
    } else if (request.kind === 'vod') {
      const item = request.queue[request.index];
      const next = request.index + 1 < request.queue.length ? request.queue[request.index + 1] : null;
      view = (
        <VodView
          key={item.key}
          ctrl={ctrl}
          item={item}
          startAt={request.startAt}
          next={next}
          onNext={() => onRequest({ ...request, index: request.index + 1, startAt: undefined })}
          onClose={onClose}
          onFullscreen={fullscreen}
          onPip={pip}
        />
      );
    } else {
      view = (
        <CatchupView
          ctrl={ctrl}
          account={account}
          channel={request.channel}
          programmes={request.programmes}
          index={request.index}
          onIndex={(index) => onRequest({ ...request, index })}
          onLive={() => onRequest({ kind: 'live', channel: request.channel })}
          onClose={onClose}
          onFullscreen={fullscreen}
          onPip={pip}
        />
      );
    }
  }

  return (
    <div ref={frame} className={'player ' + request.kind} data-nav-scope>
      <video ref={video} className="player-video" playsInline autoPlay />
      {view}
    </div>
  );
}
