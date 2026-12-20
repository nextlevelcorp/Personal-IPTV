import type { AdapterLoadOptions, TrackOption } from '../core/types';
import { TRACKS_EVENT } from '../core/types';
import { NativeAdapter } from './native';
import { trackLabel } from './labels';
import { fileHead, viaKnownIp } from '../../lib/net';
import { mkvTracks, type MkvTrack } from '../../lib/mkv';


interface LunaSubtitle { language?: string; title?: string; name?: string }
type Bridge = InstanceType<NonNullable<Window['PalmServiceBridge']>>;

// Subtitles inside MKV/MP4 files are not exposed in video.textTracks on webOS. The TV's
// media server (luna://com.webos.media) knows them: read the list from its "subscribe"
// sourceInfo, show one with setSubtitleEnable + selectTrack (the TV draws it itself).
function media(method: string, params: Record<string, unknown>, onReply?: (r: Record<string, unknown>) => void): Bridge | null {
  const B = window.PalmServiceBridge;
  if (!B) return null;
  const b = new B();
  b.onservicecallback = (msg: string) => {
    if (!onReply) return;
    try {
      onReply(JSON.parse(msg) as Record<string, unknown>);
    } catch {
      /* ignore */
    }
  };
  b.call('luna://com.webos.media/' + method, JSON.stringify(params));
  return b;
}

// LG webOS: the TV's native pipeline plays HLS and most containers (TS, MKV, MP4).
// For HLS we pass `mediaOption` so the TV starts at the resume point itself and
// does not cap adaptive streaming at 1080p (see webos-tv-app skill, platform.md).

export class WebOSAdapter extends NativeAdapter {
  readonly name = 'LG webOS (yerel)';

  protected applyStart(opts: AdapterLoadOptions) {
    // HLS start is handled by mediaOption; other containers seek after metadata.
    if (this.isHls) return;
    super.applyStart(opts);
  }

  private isHls = false;
  private mediaId = '';
  private subs: LunaSubtitle[] = [];
  private subSel = -1;
  private poll = 0;
  private sub: Bridge | null = null;
  private url = '';
  /** Subtitle tracks as the file header names them (MKV), in the same order as the TV's list. */
  private named: MkvTrack[] = [];

  async load(url: string, opts: AdapterLoadOptions, onFatal: Parameters<NativeAdapter['load']>[2]) {
    this.isHls = /\.m3u8(\?|$)/i.test(url);
    this.url = url;
    await super.load(viaKnownIp(url), opts, onFatal);
    this.video.addEventListener('seeked', this.onSeeked);
    this.watchMedia();
  }

  /** Wait for the pipeline's media id, then ask the media server once for the track list. */
  private lastMediaId = '';
  private watchMedia() {
    let tries = 0;
    // The same <video> plays the next film: wait for the new id, not the previous film's.
    const prev = this.lastMediaId;
    this.poll = window.setInterval(() => {
      const id = (this.video as HTMLVideoElement & { mediaId?: string }).mediaId;
      ++tries;
      if ((!id || (id === prev && tries < 15)) && tries < 60) return;
      window.clearInterval(this.poll);
      this.poll = 0;
      if (!id) return;
      this.mediaId = id;
      this.lastMediaId = id;
      // Subtitles start off, as everywhere else in the app.
      media('setSubtitleEnable', { mediaId: id, enable: false });
      this.sub = media('subscribe', { mediaId: id, subscribe: true }, (r) => {
        const info = r.sourceInfo as { programInfo?: Array<{ numSubtitleTracks?: number; subtitleTrackInfo?: LunaSubtitle[] }> } | undefined;
        const prog = info && info.programInfo && info.programInfo[0];
        if (!prog) return;
        this.subs = prog.numSubtitleTracks && prog.subtitleTrackInfo ? prog.subtitleTrackInfo.slice(0, prog.numSubtitleTracks) : [];
        this.stopSubscription();
        this.video.dispatchEvent(new Event(TRACKS_EVENT));
        // The TV gives no languages: read them from the file's header (one small request).
        if (this.subs.length && !this.isHls) {
          const url = this.url;
          void fileHead(url).then((b) => {
            if (!b || url !== this.url) return;
            const named = mkvTracks(b).filter((t) => t.type === 'subtitle');
            if (!named.length) return;
            this.named = named;
            this.video.dispatchEvent(new Event(TRACKS_EVENT));
          });
        }
      });
    }, 300);
  }

  // The TV turns embedded subtitles off again after a seek: switch the chosen one back on.
  private onSeeked = () => {
    if (this.subSel >= 0 && this.mediaId && !super.textTracks().length) this.applySubtitle(this.subSel);
  };

  private applySubtitle(id: number) {
    const mediaId = this.mediaId;
    media('setSubtitleEnable', { mediaId, enable: id >= 0 });
    if (id >= 0) window.setTimeout(() => media('selectTrack', { mediaId, type: 'text', index: id }), 300);
  }

  private stopSubscription() {
    if (this.sub && this.sub.cancel) this.sub.cancel();
    this.sub = null;
  }

  unload() {
    this.video.removeEventListener('seeked', this.onSeeked);
    if (this.poll) window.clearInterval(this.poll);
    this.poll = 0;
    this.stopSubscription();
    this.mediaId = '';
    this.subs = [];
    this.named = [];
    this.subSel = -1;
    super.unload();
  }

  textTracks(): TrackOption[] {
    const own = super.textTracks();
    if (own.length || !this.subs.length) return own;
    return this.subs.map((t, i) => {
      const n = this.named.length === this.subs.length ? this.named[i] : undefined;
      const lang = n && n.language ? n.language : t.language && t.language !== '(null)' ? t.language : '';
      const label = trackLabel(n && n.name ? n.name : t.title || t.name, lang, i);
      return { id: i, label: n && n.forced ? label + ' (zorunlu)' : label };
    });
  }
  currentText() {
    return super.textTracks().length ? super.currentText() : this.subSel;
  }
  setText(id: number) {
    if (super.textTracks().length || !this.mediaId) {
      super.setText(id);
      return;
    }
    this.subSel = id;
    this.applySubtitle(id);
  }

  protected setSource(url: string, opts: AdapterLoadOptions) {
    if (!this.isHls) {
      super.setSource(url, opts);
      return;
    }
    const option: Record<string, unknown> = {
      mediaTransportType: 'HLS',
      adaptiveStreaming: { maxWidth: 3840, maxHeight: 2160 },
    };
    if (opts.startAt && opts.startAt > 0) option.transmission = { playTime: { start: Math.round(opts.startAt * 1000) } };
    const source = document.createElement('source');
    source.src = url;
    source.type = 'application/vnd.apple.mpegurl;mediaOption=' + encodeURI(JSON.stringify({ option }));
    this.video.appendChild(source);
    this.video.load();
  }
}
