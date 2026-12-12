import type { PlaybackAdapter } from '../core/types';
import { isWebOS } from '../../lib/platform';
import { NativeAdapter, SafariAdapter } from './native';
import { WebOSAdapter } from './webos';
import { HlsJsAdapter } from './hlsjs';

/** iPhone, iPad and desktop Safari: Apple's own HLS player is the right choice there. */
export function isApple(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  if (/iP(hone|ad|od)/.test(ua)) return true;
  if (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1) return true; // iPadOS
  return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Android|Edg/.test(ua);
}

/**
 * Picks the adapter for this device at runtime (spec 0.1):
 * LG TV → native webOS pipeline; Apple → native HLS; other browsers with MSE → hls.js
 * (better error details and stats than the native HLS some Chromium builds now have);
 * anything else → plain <video>.
 */
export function selectAdapter(video: HTMLVideoElement): PlaybackAdapter {
  if (isWebOS) return new WebOSAdapter(video);
  const nativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== '';
  if (isApple() && nativeHls) return new SafariAdapter(video);
  // The TV build never ships hls.js (the TV plays HLS natively).
  const mse = import.meta.env.MODE !== 'tv' && typeof window !== 'undefined' && ('MediaSource' in window || 'ManagedMediaSource' in window);
  if (mse) return new HlsJsAdapter(video);
  if (nativeHls) return new SafariAdapter(video);
  return new NativeAdapter(video);
}
