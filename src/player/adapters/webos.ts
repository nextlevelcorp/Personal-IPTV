import type { AdapterLoadOptions } from '../core/types';
import { NativeAdapter } from './native';
import { viaKnownIp } from '../../lib/net';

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

  async load(url: string, opts: AdapterLoadOptions, onFatal: Parameters<NativeAdapter['load']>[2]) {
    this.isHls = /\.m3u8(\?|$)/i.test(url);
    return super.load(viaKnownIp(url), opts, onFatal);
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
