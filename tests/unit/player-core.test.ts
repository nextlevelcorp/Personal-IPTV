// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerController, RECOVERY_DELAYS } from '../../src/player/core/controller';
import { detectCapabilities } from '../../src/player/core/capabilities';
import { fmtDelta, seekStep } from '../../src/player/ui/seek';
import type { AdapterLoadOptions, PlaybackAdapter, PlayerError } from '../../src/player/core/types';

/** A <video> stand-in: only what the controller touches. */
class FakeVideo extends EventTarget {
  currentTime = 0;
  duration = NaN;
  paused = true;
  ended = false;
  readyState = 0;
  playbackRate = 1;
  videoWidth = 0;
  videoHeight = 0;
  ignoreRate = false;
  seekable = { length: 0, start: () => 0, end: () => 0 };
  buffered = { length: 0, start: () => 0, end: () => 0 };
  textTracks = Object.assign(new EventTarget(), { length: 0 });
  play() {
    this.paused = false;
    this.emit('playing');
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.emit('pause');
  }
  emit(type: string) {
    this.dispatchEvent(new Event(type));
  }
  setDuration(d: number) {
    this.duration = d;
    this.seekable = { length: 1, start: () => 0, end: () => d };
    this.emit('loadedmetadata');
  }
}

class FakeAdapter implements PlaybackAdapter {
  name = 'fake';
  supportsBufferProfiles = false;
  loads: { url: string; opts: AdapterLoadOptions }[] = [];
  fatal: ((e: PlayerError) => void) | null = null;
  texts = 0;
  async load(url: string, opts: AdapterLoadOptions, onFatal: (e: PlayerError) => void) {
    this.loads.push({ url, opts });
    this.fatal = onFatal;
  }
  unload() {}
  textTracks() {
    return Array.from({ length: this.texts }, (_, i) => ({ id: i, label: 'T' + i }));
  }
  currentText() { return -1; }
  setText() {}
  audioTracks() { return []; }
  currentAudio() { return -1; }
  setAudio() {}
  stats() { return { container: 'test' }; }
  destroy() {}
}


describe('PlayerController', () => {
  let video: FakeVideo;
  let adapter: FakeAdapter;
  let ctrl: PlayerController;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    video = new FakeVideo();
    adapter = new FakeAdapter();
    ctrl = new PlayerController(video as unknown as HTMLVideoElement, adapter);
  });
  afterEach(() => {
    ctrl.destroy();
    vi.useRealTimers();
  });

  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0);
  };

  it('loads, plays and reports VOD capabilities only after metadata', async () => {
    ctrl.load({ id: 'm1', kind: 'vod', url: 'http://x/m.mp4', startAt: 42 });
    expect(ctrl.getSnapshot().status).toBe('loading');
    await settle();
    expect(adapter.loads[0].opts.startAt).toBe(42);
    expect(ctrl.getSnapshot().status).toBe('playing');
    expect(ctrl.getSnapshot().capabilities.seek).toBe(false);
    video.setDuration(600);
    const caps = ctrl.getSnapshot().capabilities;
    expect(caps.seek).toBe(true);
    expect(caps.playbackRate).toBe(true);
    expect(caps.subtitleTracks).toBe(false);
  });

  it('ignores late errors from a previous channel (session token)', async () => {
    ctrl.load({ id: 'a', kind: 'live', url: 'http://x/a.m3u8' });
    await settle();
    const oldFatal = adapter.fatal!;
    ctrl.load({ id: 'b', kind: 'live', url: 'http://x/b.m3u8' });
    await settle();
    oldFatal({ kind: 'network', final: false });
    expect(ctrl.getSnapshot().status).toBe('playing');
    expect(ctrl.getSnapshot().source?.id).toBe('b');
  });

  it('recovers up to 3 times with short waits, then shows a final error', async () => {
    video.play = () => Promise.resolve(); // the stream never comes back
    ctrl.load({ id: 'a', kind: 'live', url: 'http://x/a.m3u8' });
    await settle();
    for (let i = 0; i < RECOVERY_DELAYS.length; i++) {
      adapter.fatal!({ kind: 'network', final: false });
      expect(ctrl.getSnapshot().status).toBe('recovering');
      expect(ctrl.getSnapshot().recoveryAttempt).toBe(i + 1);
      await vi.advanceTimersByTimeAsync(RECOVERY_DELAYS[i]);
      expect(adapter.loads.length).toBe(i + 2);
    }
    adapter.fatal!({ kind: 'network', final: false });
    const s = ctrl.getSnapshot();
    expect(s.status).toBe('error');
    expect(s.error).toEqual({ kind: 'network', final: true });
  });

  it('falls back to the alternate URL when the format is not found or unsupported', async () => {
    video.play = () => Promise.resolve(); // the HLS form never starts
    ctrl.load({ id: 'c', kind: 'catchup', url: 'http://x/t.m3u8', alternates: ['http://x/t.ts'] });
    await settle();
    adapter.fatal!({ kind: 'notfound', final: false });
    await settle();
    expect(adapter.loads.map((l) => l.url)).toEqual(['http://x/t.m3u8', 'http://x/t.ts']);
  });

  it('does not retry auth errors', async () => {
    ctrl.load({ id: 'a', kind: 'live', url: 'http://x/a.m3u8' });
    await settle();
    adapter.fatal!({ kind: 'auth', final: false });
    expect(ctrl.getSnapshot().status).toBe('error');
    expect(adapter.loads.length).toBe(1);
  });

  it('live without DVR: pause stops the stream, play reloads at the live edge', async () => {
    ctrl.load({ id: 'a', kind: 'live', url: 'http://x/a.m3u8' });
    await settle();
    ctrl.pause();
    expect(ctrl.getSnapshot().status).toBe('paused');
    ctrl.play();
    await settle();
    expect(adapter.loads.length).toBe(2);
    expect(adapter.loads[1].opts.startAt).toBeUndefined();
  });

  it('hides playback speed when the platform ignores it', async () => {
    ctrl.load({ id: 'm', kind: 'vod', url: 'http://x/m.mp4' });
    await settle();
    video.setDuration(100);
    Object.defineProperty(video, 'playbackRate', { get: () => 1, set: () => {}, configurable: true });
    ctrl.setRate(1.5);
    expect(ctrl.getSnapshot().capabilities.playbackRate).toBe(false);
  });

  it('sleep timer pauses and notifies', async () => {
    const slept = vi.fn();
    ctrl.onSleep(slept);
    ctrl.load({ id: 'm', kind: 'vod', url: 'http://x/m.mp4' });
    await settle();
    ctrl.setSleepMinutes(15);
    expect(ctrl.getSnapshot().sleepAt).not.toBeNull();
    await vi.advanceTimersByTimeAsync(15 * 60000 + 1000);
    expect(slept).toHaveBeenCalledOnce();
    expect(ctrl.getSnapshot().status).toBe('paused');
    expect(ctrl.getSnapshot().sleepAt).toBeNull();
  });

  it('sleep at end of video wins over "ended"', async () => {
    const slept = vi.fn();
    ctrl.onSleep(slept);
    ctrl.load({ id: 'e', kind: 'vod', url: 'http://x/e.mp4' });
    await settle();
    ctrl.setSleepAtEnd(true);
    video.ended = true;
    video.emit('ended');
    expect(slept).toHaveBeenCalledOnce();
    expect(ctrl.getSnapshot().status).not.toBe('ended');
  });

  it('times out when no first frame arrives', async () => {
    video.play = () => Promise.resolve(); // never fires "playing"
    ctrl.load({ id: 'a', kind: 'vod', url: 'http://x/a.mp4' });
    await settle();
    await vi.advanceTimersByTimeAsync(15000);
    expect(ctrl.getSnapshot().status).toBe('recovering');
  });
});

describe('capabilities', () => {
  const env = { tv: true, pip: false, fullscreen: false };
  const base = { video: null, duration: 0, seekableStart: 0, seekableEnd: 0, textTracks: 0, audioTracks: 0, rateBroken: false, bufferProfiles: false, env };
  it('live: no speed, no seek unless the window is a real DVR', () => {
    const c = detectCapabilities({ ...base, kind: 'live', seekableEnd: 30 });
    expect(c.playbackRate).toBe(false);
    expect(c.seek).toBe(false);
    const dvr = detectCapabilities({ ...base, kind: 'live', seekableStart: 0, seekableEnd: 1800 });
    expect(dvr.liveDvr).toBe(true);
    expect(dvr.seek).toBe(true);
  });
  it('audio menu needs at least two tracks, subtitles one', () => {
    const c = detectCapabilities({ ...base, kind: 'vod', duration: 100, seekableEnd: 100, textTracks: 1, audioTracks: 1 });
    expect(c.subtitleTracks).toBe(true);
    expect(c.audioTracks).toBe(false);
  });
  it('TV never shows PiP or fullscreen', () => {
    const c = detectCapabilities({ ...base, kind: 'vod', duration: 100, seekableEnd: 100 });
    expect(c.pictureInPicture).toBe(false);
    expect(c.fullscreen).toBe(false);
  });
});

describe('smart seek', () => {
  it('accelerates 10 → 30 → 60 s', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 9].map((n) => seekStep(n, 10))).toEqual([10, 10, 10, 30, 30, 30, 60, 60]);
    expect(seekStep(1, 30)).toBe(30);
  });
  it('formats the jump', () => {
    expect(fmtDelta(30)).toBe('+30 sn');
    expect(fmtDelta(-90)).toBe('−1:30');
  });
});

