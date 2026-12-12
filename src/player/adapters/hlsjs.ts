import type Hls from 'hls.js';
import type { AdapterLoadOptions, BufferProfile, PlaybackAdapter, PlayerError, StreamStats, TrackOption } from '../core/types';
import { trackLabel } from './labels';

// Desktop browsers without native HLS (Chrome, Firefox, Edge): hls.js over MSE.
// hls.js is loaded on demand so the TV and iPhone never download it.

const BUFFER: Record<BufferProfile, { maxBufferLength: number; maxMaxBufferLength: number; backBufferLength: number }> = {
  fast: { maxBufferLength: 10, maxMaxBufferLength: 20, backBufferLength: 10 },
  balanced: { maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 30 },
  stable: { maxBufferLength: 60, maxMaxBufferLength: 120, backBufferLength: 30 },
};

export class HlsJsAdapter implements PlaybackAdapter {
  readonly name = 'hls.js (MSE)';
  readonly supportsBufferProfiles = true;
  private hls: Hls | null = null;

  constructor(private video: HTMLVideoElement) {}

  async load(url: string, opts: AdapterLoadOptions, onFatal: (e: PlayerError) => void): Promise<void> {
    this.unload();
    if (!/\.m3u8(\?|$)/i.test(url)) {
      // Progressive files (MP4/WebM) need no MSE.
      this.video.src = url;
      if (opts.startAt) {
        const at = opts.startAt;
        const seek = () => {
          this.video.currentTime = at;
          this.video.removeEventListener('loadedmetadata', seek);
        };
        this.video.addEventListener('loadedmetadata', seek);
      }
      this.video.load();
      this.nativeError = () => {
        const code = this.video.error ? this.video.error.code : 0;
        onFatal({ kind: code === 4 ? 'unsupported' : code === 3 ? 'decode' : 'network', final: false });
      };
      this.video.addEventListener('error', this.nativeError);
      return;
    }
    const { default: HlsCtor } = await import('hls.js');
    const b = BUFFER[opts.bufferProfile];
    const hls: Hls = new HlsCtor({
      enableWorker: true,
      lowLatencyMode: false,
      startPosition: opts.startAt && opts.startAt > 0 ? opts.startAt : -1,
      ...b,
      // Flat, short retries (skill: exponential backoff makes every hiccup cost seconds).
      manifestLoadPolicy: {
        default: {
          maxTimeToFirstByteMs: 10000,
          maxLoadTimeMs: 20000,
          timeoutRetry: { maxNumRetry: 2, retryDelayMs: 300, maxRetryDelayMs: 300 },
          errorRetry: { maxNumRetry: 2, retryDelayMs: 300, maxRetryDelayMs: 300 },
        },
      },
    });
    hls.subtitleDisplay = false;
    let mediaRecovered = false;
    hls.on(HlsCtor.Events.ERROR, (_e, data) => {
      if (!data.fatal) return;
      if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
        mediaRecovered = true;
        hls.recoverMediaError();
        return;
      }
      const code = data.response ? data.response.code : 0;
      const kind: PlayerError['kind'] =
        code === 401 || code === 403 ? 'auth'
        : code === 404 ? 'notfound'
        : data.type === HlsCtor.ErrorTypes.NETWORK_ERROR ? 'network'
        : data.details === 'manifestIncompatibleCodecsError' ? 'unsupported'
        : 'decode';
      onFatal({ kind, final: false });
    });
    this.hls = hls;
    hls.loadSource(url);
    hls.attachMedia(this.video);
  }

  private nativeError: (() => void) | null = null;

  unload() {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    if (this.nativeError) this.video.removeEventListener('error', this.nativeError);
    this.nativeError = null;
    if (this.video.hasAttribute('src')) {
      this.video.removeAttribute('src');
      this.video.load();
    }
  }

  textTracks(): TrackOption[] {
    return this.hls ? this.hls.subtitleTracks.map((t, i) => ({ id: i, label: trackLabel(t.name, t.lang, i) })) : [];
  }
  currentText() {
    return this.hls && this.hls.subtitleDisplay ? this.hls.subtitleTrack : -1;
  }
  setText(id: number) {
    if (!this.hls) return;
    this.hls.subtitleTrack = id;
    this.hls.subtitleDisplay = id >= 0;
  }
  audioTracks(): TrackOption[] {
    return this.hls ? this.hls.audioTracks.map((t, i) => ({ id: i, label: trackLabel(t.name, t.lang, i) })) : [];
  }
  currentAudio() {
    return this.hls ? this.hls.audioTrack : -1;
  }
  setAudio(id: number) {
    if (this.hls) this.hls.audioTrack = id;
  }

  stats(): Partial<StreamStats> {
    const hls = this.hls;
    if (!hls) return { container: 'progressive' };
    const level = hls.levels[hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel];
    return {
      container: 'HLS',
      bitrateKbps: level && level.bitrate ? Math.round(level.bitrate / 1000) : undefined,
      bandwidthKbps: hls.bandwidthEstimate ? Math.round(hls.bandwidthEstimate / 1000) : undefined,
      videoCodec: level ? level.videoCodec : undefined,
      audioCodec: level ? level.audioCodec : undefined,
      fps: level && level.frameRate ? Math.round(level.frameRate) : undefined,
    };
  }

  destroy() {
    this.unload();
  }
}
