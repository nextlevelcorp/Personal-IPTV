import type { Capabilities, ContentKind } from './types';

// Runtime capability detection (spec 0.2). Pure: everything comes in as input,
// so it is unit-tested without a browser. The UI draws a control only when its
// capability is true.

export interface CapabilityInput {
  video: HTMLVideoElement | null;
  kind: ContentKind;
  duration: number;
  seekableStart: number;
  seekableEnd: number;
  textTracks: number;
  audioTracks: number;
  /** setRate() found the platform ignores playbackRate. */
  rateBroken: boolean;
  bufferProfiles: boolean;
  /** Overrides for tests; default reads the real environment. */
  env?: { tv: boolean; pip: boolean; fullscreen: boolean };
}

/** Live streams with a seekable window longer than this have DVR (pause / rewind). */
export const DVR_MIN_WINDOW = 60;

export function environment(video: HTMLVideoElement | null) {
  const tv = typeof document !== 'undefined' && document.documentElement.classList.contains('is-tv');
  const v = video as (HTMLVideoElement & { webkitSupportsPresentationMode?: (m: string) => boolean; webkitEnterFullscreen?: () => void }) | null;
  const pip =
    !tv &&
    ((typeof document !== 'undefined' && !!(document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled) ||
      !!(v && typeof v.webkitSupportsPresentationMode === 'function' && v.webkitSupportsPresentationMode('picture-in-picture')));
  const fullscreen =
    !tv &&
    !!v &&
    (typeof (v.parentElement || v).requestFullscreen === 'function' || typeof v.webkitEnterFullscreen === 'function');
  return { tv, pip, fullscreen };
}

export function detectCapabilities(i: CapabilityInput): Capabilities {
  const env = i.env || environment(i.video);
  const window = i.seekableEnd - i.seekableStart;
  const liveDvr = i.kind === 'live' && window > DVR_MIN_WINDOW;
  const finite = isFinite(i.duration) && i.duration > 0;
  return {
    seek: i.kind === 'live' ? liveDvr : finite && i.seekableEnd > 0,
    liveDvr,
    playbackRate: i.kind !== 'live' && !i.rateBroken,
    subtitleTracks: i.textTracks > 0,
    audioTracks: i.audioTracks > 1,
    pictureInPicture: env.pip,
    fullscreen: env.fullscreen,
    bufferProfiles: i.bufferProfiles,
  };
}
