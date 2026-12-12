import type Hls from 'hls.js';
import { mediaUrl } from './net';

// Attaches a stream to the single <video> element. webOS and iOS Safari play
// HLS natively; desktop Chrome/Firefox use hls.js (loaded only when needed).

export interface Attached {
  destroy: () => void;
}

export async function attachStream(
  video: HTMLVideoElement,
  rawUrl: string,
  onFatal: (msg: string) => void,
): Promise<Attached> {
  const url = mediaUrl(rawUrl);
  const isHls = /\.m3u8(\?|$)/i.test(rawUrl) || /\/live\//.test(rawUrl);
  const native = video.canPlayType('application/vnd.apple.mpegurl') !== '';

  if (!isHls || native) {
    video.src = url;
    video.load();
    return {
      destroy: () => {
        video.removeAttribute('src');
        video.load();
      },
    };
  }

  const { default: HlsCtor } = await import('hls.js');
  if (!HlsCtor.isSupported()) {
    video.src = url;
    video.load();
    return { destroy: () => { video.removeAttribute('src'); video.load(); } };
  }
  const hls: Hls = new HlsCtor({
    enableWorker: true,
    lowLatencyMode: false,
    backBufferLength: 30,
    // Flat, short retries: a single hiccup should not stall the start for seconds.
    manifestLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 10000,
        maxLoadTimeMs: 20000,
        timeoutRetry: { maxNumRetry: 2, retryDelayMs: 300, maxRetryDelayMs: 300 },
        errorRetry: { maxNumRetry: 2, retryDelayMs: 300, maxRetryDelayMs: 300 },
      },
    },
  });
  let recovered = false;
  hls.on(HlsCtor.Events.ERROR, (_e, data) => {
    if (!data.fatal) return;
    if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !recovered) {
      recovered = true;
      hls.recoverMediaError();
      return;
    }
    onFatal(data.type === HlsCtor.ErrorTypes.NETWORK_ERROR ? 'Yayına bağlanılamadı' : 'Yayın oynatılamadı');
  });
  hls.loadSource(url);
  hls.attachMedia(video);
  return { destroy: () => hls.destroy() };
}
