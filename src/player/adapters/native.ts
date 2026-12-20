import type { AdapterLoadOptions, PlaybackAdapter, PlayerError, StreamStats, TrackOption } from '../core/types';
import { trackLabel } from './labels';

// Plays through the browser's own media pipeline (iPhone Safari, LG webOS, any
// browser for MP4). Subtitles/audio come from the element's track lists.

interface AudioTrackLike { label: string; language: string; enabled: boolean }
type VideoWithAudio = HTMLVideoElement & { audioTracks?: { length: number; [i: number]: AudioTrackLike } };

export function mediaErrorKind(video: HTMLVideoElement): PlayerError['kind'] {
  const code = video.error ? video.error.code : 0;
  if (code === 4) return 'unsupported'; // MEDIA_ERR_SRC_NOT_SUPPORTED
  if (code === 3) return 'decode';
  return 'network';
}

export class NativeAdapter implements PlaybackAdapter {
  readonly name: string = 'Yerel oynatıcı';
  readonly supportsBufferProfiles: boolean = false;
  protected seekHandler: (() => void) | null = null;
  protected errorHandler: (() => void) | null = null;

  constructor(protected video: HTMLVideoElement) {}

  async load(url: string, opts: AdapterLoadOptions, onFatal: (e: PlayerError) => void): Promise<void> {
    this.unload();
    this.errorHandler = () => onFatal({ kind: mediaErrorKind(this.video), final: false });
    this.video.addEventListener('error', this.errorHandler);
    this.applyStart(opts);
    this.setSource(url, opts);
  }

  protected applyStart(opts: AdapterLoadOptions) {
    if (!opts.startAt || opts.startAt <= 0) return;
    const at = opts.startAt;
    this.seekHandler = () => {
      if (isFinite(this.video.duration) && this.video.duration > at) this.video.currentTime = at;
      this.clearSeekHandler();
    };
    this.video.addEventListener('loadedmetadata', this.seekHandler);
  }

  protected setSource(url: string, _opts: AdapterLoadOptions) {
    this.video.src = url;
    this.video.load();
  }

  protected clearSeekHandler() {
    if (this.seekHandler) this.video.removeEventListener('loadedmetadata', this.seekHandler);
    this.seekHandler = null;
  }

  unload() {
    this.clearSeekHandler();
    if (this.errorHandler) this.video.removeEventListener('error', this.errorHandler);
    this.errorHandler = null;
    while (this.video.firstChild) this.video.removeChild(this.video.firstChild);
    if (this.video.hasAttribute('src')) {
      this.video.removeAttribute('src');
      this.video.load();
    }
  }

  private texts() {
    // Some TVs report embedded tracks with an empty kind; only metadata/chapters are not text to show.
    return Array.from(this.video.textTracks || []).filter((t) => t.kind !== 'metadata' && t.kind !== 'chapters' && t.kind !== 'descriptions');
  }
  private audios(): AudioTrackLike[] {
    const a = (this.video as VideoWithAudio).audioTracks;
    const out: AudioTrackLike[] = [];
    if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
    return out;
  }

  textTracks(): TrackOption[] {
    return this.texts().map((t, i) => ({ id: i, label: trackLabel(t.label, t.language, i) }));
  }
  currentText() {
    return this.texts().findIndex((t) => t.mode === 'showing');
  }
  setText(id: number) {
    this.texts().forEach((t, i) => (t.mode = i === id ? 'showing' : 'disabled'));
  }
  audioTracks(): TrackOption[] {
    return this.audios().map((t, i) => ({ id: i, label: trackLabel(t.label, t.language, i) }));
  }
  currentAudio() {
    return this.audios().findIndex((t) => t.enabled);
  }
  setAudio(id: number) {
    this.audios().forEach((t, i) => (t.enabled = i === id));
  }

  stats(): Partial<StreamStats> {
    return {};
  }

  destroy() {
    this.unload();
  }
}

/** iPhone / Safari: native HLS. */
export class SafariAdapter extends NativeAdapter {
  readonly name = 'Yerel HLS (Safari)';
}
