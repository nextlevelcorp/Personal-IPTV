// Player core contracts. Nothing here depends on React or on a specific platform.

export type PlayerStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'seeking'
  | 'recovering'
  | 'ended'
  | 'error';

export type ContentKind = 'live' | 'vod' | 'catchup';

export type ErrorKind = 'network' | 'unsupported' | 'auth' | 'notfound' | 'timeout' | 'decode' | 'offline';

export interface PlayerError {
  kind: ErrorKind;
  /** Final = recovery was attempted (or makes no sense) and failed. */
  final: boolean;
}

export interface PlaybackSource {
  /** Stable identity of what is playing (channel id, movie key ...). */
  id: string;
  kind: ContentKind;
  url: string;
  /** Tried in order when the main URL's format is unsupported (e.g. .ts after .m3u8). */
  alternates?: string[];
  /** Seconds to start from (VOD / catch-up resume). */
  startAt?: number;
}

export type BufferProfile = 'fast' | 'balanced' | 'stable';

/** What the current device + stream can really do. UI shows only `true` features. */
export interface Capabilities {
  seek: boolean;
  liveDvr: boolean;
  playbackRate: boolean;
  subtitleTracks: boolean;
  audioTracks: boolean;
  pictureInPicture: boolean;
  fullscreen: boolean;
  bufferProfiles: boolean;
}

export const NO_CAPABILITIES: Capabilities = {
  seek: false,
  liveDvr: false,
  playbackRate: false,
  subtitleTracks: false,
  audioTracks: false,
  pictureInPicture: false,
  fullscreen: false,
  bufferProfiles: false,
};

export interface TrackOption {
  id: number;
  label: string;
}

/** Technical stream information. Fields the platform cannot read stay undefined and are hidden. */
export interface StreamStats {
  adapter: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  bandwidthKbps?: number;
  videoCodec?: string;
  audioCodec?: string;
  container?: string;
  bufferAheadSec?: number;
  droppedFrames?: number;
  totalFrames?: number;
  connection?: string;
}

export interface PlayerSnapshot {
  status: PlayerStatus;
  source: PlaybackSource | null;
  error: PlayerError | null;
  position: number;
  duration: number;
  bufferedEnd: number;
  seekableStart: number;
  seekableEnd: number;
  /** Seconds behind the live edge (live with DVR only). */
  behindLive: number;
  rate: number;
  textTracks: TrackOption[];
  audioTracks: TrackOption[];
  textSel: number;
  audioSel: number;
  capabilities: Capabilities;
  recoveryAttempt: number;
  /** Epoch ms when the sleep timer fires, or null. */
  sleepAt: number | null;
  /** Sleep "at end of content" mode. */
  sleepAtEnd: boolean;
}

export interface AdapterLoadOptions {
  startAt?: number;
  live: boolean;
  bufferProfile: BufferProfile;
}

/**
 * A playback adapter drives one <video> element for one platform.
 * It reports fatal errors through `onFatal`; everything else is read from the element.
 */
export interface PlaybackAdapter {
  readonly name: string;
  readonly supportsBufferProfiles: boolean;
  load(url: string, opts: AdapterLoadOptions, onFatal: (e: PlayerError) => void): Promise<void>;
  unload(): void;
  textTracks(): TrackOption[];
  currentText(): number;
  setText(id: number): void;
  audioTracks(): TrackOption[];
  currentAudio(): number;
  setAudio(id: number): void;
  /** Adapter-specific stats (codec, bitrate ...). Generic ones come from the element. */
  stats(): Partial<StreamStats>;
  destroy(): void;
}

/** Fired on the <video> by an adapter whose track list changed outside the element's own events. */
export const TRACKS_EVENT = 'ptv-tracks';
