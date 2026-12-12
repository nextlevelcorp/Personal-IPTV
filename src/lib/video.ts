import type Hls from 'hls.js';
import { mediaUrl } from './net';

// Attaches a stream to the single <video> element and exposes subtitle and
// audio tracks in one shape. webOS and iOS Safari play HLS natively; desktop
// browsers use hls.js (loaded only when needed). Movies (mp4/mkv) play natively.

export interface TrackOption {
  id: number;
  label: string;
}

export interface Attached {
  destroy: () => void;
  textTracks: () => TrackOption[];
  currentText: () => number; // -1 = off
  setText: (id: number) => void;
  audioTracks: () => TrackOption[];
  currentAudio: () => number;
  setAudio: (id: number) => void;
}

const LANGS: Record<string, string> = {
  tr: 'Türkçe', tur: 'Türkçe', en: 'İngilizce', eng: 'İngilizce', de: 'Almanca', ger: 'Almanca', deu: 'Almanca',
  fr: 'Fransızca', fre: 'Fransızca', fra: 'Fransızca', es: 'İspanyolca', spa: 'İspanyolca', ar: 'Arapça', ara: 'Arapça',
  ru: 'Rusça', rus: 'Rusça', it: 'İtalyanca', ita: 'İtalyanca', nl: 'Felemenkçe', dut: 'Felemenkçe', nld: 'Felemenkçe',
};
function label(name: string | undefined, lang: string | undefined, i: number) {
  const l = lang ? LANGS[lang.toLowerCase()] : undefined;
  if (name && l && !name.toLowerCase().includes(l.toLowerCase())) return `${name} (${l})`;
  return name || l || (lang ? lang.toUpperCase() : `Parça ${i + 1}`);
}

// Chromium only exposes `audioTracks` behind a flag; webOS and Safari have it.
interface AudioTrackLike { label: string; language: string; enabled: boolean }
type VideoWithAudio = HTMLVideoElement & { audioTracks?: { length: number; [i: number]: AudioTrackLike } };

function nativeControls(video: HTMLVideoElement): Omit<Attached, 'destroy'> {
  const texts = () =>
    Array.from(video.textTracks).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
  const audios = () => {
    const a = (video as VideoWithAudio).audioTracks;
    const out: AudioTrackLike[] = [];
    if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
    return out;
  };
  return {
    textTracks: () => texts().map((t, i) => ({ id: i, label: label(t.label, t.language, i) })),
    currentText: () => texts().findIndex((t) => t.mode === 'showing'),
    setText: (id) => texts().forEach((t, i) => (t.mode = i === id ? 'showing' : 'disabled')),
    audioTracks: () => audios().map((t, i) => ({ id: i, label: label(t.label, t.language, i) })),
    currentAudio: () => audios().findIndex((t) => t.enabled),
    setAudio: (id) => audios().forEach((t, i) => (t.enabled = i === id)),
  };
}

export async function attachStream(
  video: HTMLVideoElement,
  rawUrl: string,
  onFatal: (msg: string) => void,
  startAt = 0,
): Promise<Attached> {
  const url = mediaUrl(rawUrl);
  const isHls = /\.m3u8(\?|$)/i.test(rawUrl) || /\/live\//.test(rawUrl);
  const native = video.canPlayType('application/vnd.apple.mpegurl') !== '';

  const useNative = async (): Promise<Attached> => {
    if (startAt > 0) {
      const seek = () => {
        video.currentTime = startAt;
        video.removeEventListener('loadedmetadata', seek);
      };
      video.addEventListener('loadedmetadata', seek);
    }
    video.src = url;
    video.load();
    return {
      ...nativeControls(video),
      destroy: () => {
        video.removeAttribute('src');
        video.load();
      },
    };
  };

  if (!isHls || native) return useNative();

  const { default: HlsCtor } = await import('hls.js');
  if (!HlsCtor.isSupported()) return useNative();

  const hls: Hls = new HlsCtor({
    enableWorker: true,
    lowLatencyMode: false,
    backBufferLength: 30,
    startPosition: startAt > 0 ? startAt : -1,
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
  hls.subtitleDisplay = false;
  hls.loadSource(url);
  hls.attachMedia(video);
  return {
    destroy: () => hls.destroy(),
    textTracks: () => hls.subtitleTracks.map((t, i) => ({ id: i, label: label(t.name, t.lang, i) })),
    currentText: () => (hls.subtitleDisplay ? hls.subtitleTrack : -1),
    setText: (id) => {
      hls.subtitleTrack = id;
      hls.subtitleDisplay = id >= 0;
    },
    audioTracks: () => hls.audioTracks.map((t, i) => ({ id: i, label: label(t.name, t.lang, i) })),
    currentAudio: () => hls.audioTrack,
    setAudio: (id) => {
      hls.audioTrack = id;
    },
  };
}
