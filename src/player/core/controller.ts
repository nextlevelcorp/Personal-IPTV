import type {
  BufferProfile, Capabilities, ErrorKind, PlaybackAdapter, PlaybackSource, PlayerError, PlayerSnapshot, StreamStats,
} from './types';
import { NO_CAPABILITIES, TRACKS_EVENT } from './types';
import { detectCapabilities } from './capabilities';

// The playback engine. It owns one <video> element through a PlaybackAdapter and
// exposes a plain subscribe/getSnapshot store, so any UI (React or not) can drive it.
// It knows nothing about channels, menus or keys.

/** Waits before each recovery attempt (spec 0.3: short, flat). */
export const RECOVERY_DELAYS = [500, 1500, 3000];
/** No progress while buffering for this long → recover. */
export const STALL_MS = 8000;
/** No first frame after load for this long → timeout. */
export const FIRST_FRAME_MS = 15000;

type Listener = () => void;

const INITIAL: PlayerSnapshot = {
  status: 'idle',
  source: null,
  error: null,
  position: 0,
  duration: 0,
  bufferedEnd: 0,
  seekableStart: 0,
  seekableEnd: 0,
  behindLive: 0,
  rate: 1,
  textTracks: [],
  audioTracks: [],
  textSel: -1,
  audioSel: -1,
  capabilities: NO_CAPABILITIES,
  recoveryAttempt: 0,
  sleepAt: null,
  sleepAtEnd: false,
};

export class PlayerController {
  private snap: PlayerSnapshot = INITIAL;
  private listeners = new Set<Listener>();
  private sleepListeners = new Set<Listener>();
  /** Incremented on every load: events from an older load are ignored. */
  private session = 0;
  private urlIndex = 0;
  private stallTimer = 0;
  private retryTimer = 0;
  private firstFrameTimer = 0;
  private sleepTimer = 0;
  /** Live without DVR: "pause" stops the stream; play reloads at the live edge. */
  private liveStopped = false;
  private hasPlayed = false;
  private rateBroken = false;
  private waitingOnline = false;
  private detach: () => void;
  bufferProfile: BufferProfile = 'balanced';

  constructor(readonly video: HTMLVideoElement, readonly adapter: PlaybackAdapter) {
    this.detach = this.attachEvents();
  }

  // ---- store ---------------------------------------------------------------

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = () => this.snap;

  /** Called when the sleep timer fires (UI closes the player). */
  onSleep(fn: Listener) {
    this.sleepListeners.add(fn);
    return () => {
      this.sleepListeners.delete(fn);
    };
  }

  private set(patch: Partial<PlayerSnapshot>) {
    let changed = false;
    for (const k in patch) {
      const key = k as keyof PlayerSnapshot;
      if (this.snap[key] !== patch[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---- commands ------------------------------------------------------------

  load(source: PlaybackSource) {
    this.urlIndex = 0;
    this.hasPlayed = false;
    this.liveStopped = false;
    this.set({
      ...INITIAL,
      status: 'loading',
      source,
      rate: source.kind === 'live' ? 1 : this.snap.rate,
      sleepAt: this.snap.sleepAt,
      sleepAtEnd: this.snap.sleepAtEnd,
    });
    void this.start(source.startAt, 0);
  }

  private currentUrl(): string | null {
    const s = this.snap.source;
    if (!s) return null;
    const all = [s.url, ...(s.alternates || [])];
    return all[this.urlIndex] || null;
  }

  private async start(startAt: number | undefined, attempt: number) {
    const s = this.snap.source;
    const url = this.currentUrl();
    if (!s || !url) return;
    const session = ++this.session;
    this.clearTimers();
    this.set({ status: attempt ? 'recovering' : 'loading', error: null, recoveryAttempt: attempt });
    this.firstFrameTimer = window.setTimeout(() => {
      if (session === this.session && !this.hasPlayed) this.fail(session, { kind: 'timeout', final: false });
    }, FIRST_FRAME_MS);
    try {
      await this.adapter.load(url, { startAt, live: s.kind === 'live', bufferProfile: this.bufferProfile }, (e) =>
        this.fail(session, e),
      );
    } catch {
      this.fail(session, { kind: 'unsupported', final: false });
      return;
    }
    if (session !== this.session) return;
    if (s.kind !== 'live' && this.snap.rate !== 1) this.video.playbackRate = this.snap.rate;
    this.video.play().catch(() => {
      // Autoplay blocked (iPhone without a tap): show as paused, the play button starts it.
      if (session === this.session && this.snap.status === 'loading') this.set({ status: 'paused' });
    });
  }

  play() {
    if (this.liveStopped) {
      this.liveStopped = false;
      void this.start(undefined, 0);
      return;
    }
    if (this.snap.status === 'ended' && this.snap.source && this.snap.source.kind !== 'live') {
      this.video.currentTime = 0;
    }
    this.video.play().catch(() => {});
  }

  pause() {
    const s = this.snap.source;
    if (s && s.kind === 'live' && !this.snap.capabilities.liveDvr) {
      // Without DVR there is nothing to pause into: stop the stream instead.
      this.liveStopped = true;
      this.session++;
      this.clearTimers();
      this.adapter.unload();
      this.set({ status: 'paused' });
      return;
    }
    this.video.pause();
  }

  toggle() {
    const st = this.snap.status;
    if (st === 'paused' || st === 'ended' || st === 'idle') this.play();
    else if (st === 'error') this.retry();
    else this.pause();
  }

  seekTo(sec: number) {
    if (!this.snap.capabilities.seek) return;
    const lo = this.snap.seekableStart;
    const hi = this.snap.source && this.snap.source.kind === 'live' ? this.snap.seekableEnd - 1 : this.snap.duration - 0.5;
    const t = Math.max(lo, Math.min(hi, sec));
    if (!isFinite(t)) return;
    this.video.currentTime = t;
    this.set({ position: t });
  }

  seekBy(delta: number) {
    this.seekTo(this.video.currentTime + delta);
  }

  goLive() {
    if (this.snap.capabilities.liveDvr) {
      this.seekTo(this.snap.seekableEnd);
      this.video.play().catch(() => {});
    } else this.play();
  }

  setRate(rate: number) {
    if (!this.snap.capabilities.playbackRate) return;
    this.video.playbackRate = rate;
    // Some TVs accept the value but ignore it: read it back (spec 0.2).
    if (Math.abs(this.video.playbackRate - rate) > 0.01) {
      this.rateBroken = true;
      this.video.playbackRate = 1;
      this.refreshCapabilities();
      return;
    }
    this.set({ rate });
  }

  setText(id: number) {
    this.adapter.setText(id);
    this.set({ textSel: this.adapter.currentText() === id ? id : this.adapter.currentText() });
    // Some platforms apply the change a tick later.
    window.setTimeout(() => this.refreshTracks(), 300);
  }

  setAudio(id: number) {
    this.adapter.setAudio(id);
    this.set({ audioSel: id });
    window.setTimeout(() => this.refreshTracks(), 300);
  }

  setBufferProfile(p: BufferProfile) {
    if (this.bufferProfile === p) return;
    this.bufferProfile = p;
    const s = this.snap.source;
    if (s && this.adapter.supportsBufferProfiles) {
      void this.start(s.kind === 'live' ? undefined : this.video.currentTime, 0);
    }
  }

  /** Retry after an error: same source, from the last position (VOD) or live edge. */
  retry() {
    const s = this.snap.source;
    if (!s) return;
    this.urlIndex = 0;
    void this.start(s.kind === 'live' ? undefined : this.snap.position || s.startAt, 0);
  }

  stop() {
    this.session++;
    this.clearTimers();
    this.adapter.unload();
    this.set({ ...INITIAL, sleepAt: this.snap.sleepAt, sleepAtEnd: this.snap.sleepAtEnd });
  }

  // ---- sleep timer -----------------------------------------------------------

  /** Fire at an absolute time (ms since epoch), or null to cancel. */
  setSleepAt(at: number | null) {
    window.clearTimeout(this.sleepTimer);
    this.set({ sleepAt: at, sleepAtEnd: false });
    if (at == null) return;
    const wait = Math.max(0, at - Date.now());
    // Long timeouts drift on TVs in standby: re-arm in steps of at most a minute.
    this.sleepTimer = window.setTimeout(() => {
      if (this.snap.sleepAt == null) return;
      if (Date.now() + 250 >= this.snap.sleepAt) this.fireSleep();
      else this.setSleepAt(this.snap.sleepAt);
    }, Math.min(wait, 60000));
  }

  setSleepMinutes(min: number | null) {
    this.setSleepAt(min ? Date.now() + min * 60000 : null);
  }

  /** Stop when the current movie / episode ends. */
  setSleepAtEnd(on: boolean) {
    window.clearTimeout(this.sleepTimer);
    this.set({ sleepAt: null, sleepAtEnd: on });
  }

  private fireSleep() {
    this.set({ sleepAt: null, sleepAtEnd: false });
    this.pause();
    if (this.snap.status !== 'paused') this.set({ status: 'paused' });
    this.sleepListeners.forEach((l) => l());
  }

  // ---- information -----------------------------------------------------------

  stats(): StreamStats {
    const v = this.video;
    const out: StreamStats = { adapter: this.adapter.name, ...this.adapter.stats() };
    if (v.videoWidth) {
      out.width = v.videoWidth;
      out.height = v.videoHeight;
    }
    const q = typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null;
    if (q) {
      out.droppedFrames = q.droppedVideoFrames;
      out.totalFrames = q.totalVideoFrames;
    }
    const ahead = this.snap.bufferedEnd - v.currentTime;
    if (this.snap.bufferedEnd > 0 && ahead >= 0) out.bufferAheadSec = Math.round(ahead * 10) / 10;
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string; type?: string } }).connection;
    if (conn && (conn.type || conn.effectiveType)) out.connection = conn.type || conn.effectiveType;
    return out;
  }

  destroy() {
    this.session++;
    this.clearTimers();
    window.clearTimeout(this.sleepTimer);
    this.detach();
    this.adapter.destroy();
    this.listeners.clear();
    this.sleepListeners.clear();
  }

  // ---- internals -------------------------------------------------------------

  private clearTimers() {
    window.clearTimeout(this.stallTimer);
    window.clearTimeout(this.retryTimer);
    window.clearTimeout(this.firstFrameTimer);
  }

  private fail(session: number, e: PlayerError) {
    if (session !== this.session) return; // late event from a previous channel
    this.clearTimers();
    const s = this.snap.source;
    if (!s) return;
    const alternates = 1 + (s.alternates ? s.alternates.length : 0);
    if ((e.kind === 'unsupported' || e.kind === 'notfound') && this.urlIndex + 1 < alternates && !this.hasPlayed) {
      this.urlIndex++;
      void this.start(s.kind === 'live' ? undefined : s.startAt, 0);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.waitingOnline = true;
      this.set({ status: 'error', error: { kind: 'offline', final: false } });
      return;
    }
    const kind: ErrorKind = e.kind;
    const retriable = kind === 'network' || kind === 'timeout' || kind === 'decode';
    const attempt = this.snap.recoveryAttempt;
    if (retriable && attempt < RECOVERY_DELAYS.length) {
      const next = attempt + 1;
      this.set({ status: 'recovering', recoveryAttempt: next, error: null });
      const resumeFrom = s.kind === 'live' ? undefined : this.video.currentTime || this.snap.position || s.startAt;
      this.retryTimer = window.setTimeout(() => {
        if (session === this.session) void this.start(resumeFrom, next);
      }, RECOVERY_DELAYS[attempt]);
      return;
    }
    this.set({ status: 'error', error: { kind, final: true } });
  }

  private refreshTracks() {
    this.set({
      textTracks: this.adapter.textTracks(),
      audioTracks: this.adapter.audioTracks(),
      textSel: this.adapter.currentText(),
      audioSel: this.adapter.currentAudio(),
    });
    this.refreshCapabilities();
  }

  private refreshCapabilities() {
    const s = this.snap.source;
    if (!s) return;
    const caps: Capabilities = detectCapabilities({
      video: this.video,
      kind: s.kind,
      duration: this.snap.duration,
      seekableStart: this.snap.seekableStart,
      seekableEnd: this.snap.seekableEnd,
      textTracks: this.snap.textTracks.length,
      audioTracks: this.snap.audioTracks.length,
      rateBroken: this.rateBroken,
      bufferProfiles: this.adapter.supportsBufferProfiles,
    });
    const prev = this.snap.capabilities;
    let same = true;
    for (const k in caps) if (caps[k as keyof Capabilities] !== prev[k as keyof Capabilities]) same = false;
    if (!same) this.set({ capabilities: caps });
  }

  private readTimes() {
    const v = this.video;
    let seekableStart = 0;
    let seekableEnd = 0;
    if (v.seekable && v.seekable.length) {
      seekableStart = v.seekable.start(0);
      seekableEnd = v.seekable.end(v.seekable.length - 1);
    }
    let bufferedEnd = 0;
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) bufferedEnd = v.buffered.end(i);
    }
    const duration = isFinite(v.duration) ? v.duration : 0;
    const live = this.snap.source && this.snap.source.kind === 'live';
    this.set({
      position: v.currentTime,
      duration,
      bufferedEnd,
      seekableStart,
      seekableEnd,
      behindLive: live && seekableEnd > 0 ? Math.max(0, seekableEnd - v.currentTime) : 0,
    });
  }

  private armStall() {
    window.clearTimeout(this.stallTimer);
    const session = this.session;
    const at = this.video.currentTime;
    this.stallTimer = window.setTimeout(() => {
      if (session !== this.session) return;
      if (this.video.currentTime === at && (this.snap.status === 'buffering' || this.snap.status === 'seeking')) {
        this.fail(session, { kind: 'network', final: false });
      }
    }, STALL_MS);
  }

  private attachEvents() {
    const v = this.video;
    const active = () => !!this.snap.source && !this.liveStopped && this.snap.status !== 'error';
    const on: Record<string, () => void> = {
      loadedmetadata: () => {
        if (!active()) return;
        this.readTimes();
        this.refreshTracks();
      },
      durationchange: () => active() && (this.readTimes(), this.refreshCapabilities()),
      playing: () => {
        if (!active()) return;
        this.hasPlayed = true;
        window.clearTimeout(this.firstFrameTimer);
        window.clearTimeout(this.stallTimer);
        this.set({ status: 'playing', recoveryAttempt: 0, error: null });
        this.refreshTracks();
      },
      pause: () => {
        if (!active() || v.ended) return;
        if (this.snap.status !== 'loading' && this.snap.status !== 'recovering') this.set({ status: 'paused' });
      },
      waiting: () => {
        if (!active() || !this.hasPlayed) return;
        this.set({ status: 'buffering' });
        this.armStall();
      },
      seeking: () => {
        if (!active() || !this.hasPlayed) return;
        this.set({ status: 'seeking' });
        this.armStall();
      },
      seeked: () => {
        if (!active()) return;
        window.clearTimeout(this.stallTimer);
        this.readTimes();
        this.set({ status: v.paused ? 'paused' : 'playing' });
      },
      timeupdate: () => {
        if (!active()) return;
        this.readTimes();
        const st = this.snap.status;
        if ((st === 'buffering' || st === 'seeking') && !v.paused && v.readyState >= 3) this.set({ status: 'playing' });
      },
      progress: () => active() && this.readTimes(),
      ended: () => {
        if (!active()) return;
        const s = this.snap.source;
        if (s && s.kind === 'live') {
          // A live stream never "ends": the provider dropped it.
          this.fail(this.session, { kind: 'network', final: false });
          return;
        }
        if (this.snap.sleepAtEnd) {
          // "Sleep at end" wins over autoplay of the next episode.
          this.fireSleep();
          return;
        }
        this.set({ status: 'ended' });
      },
      ratechange: () => active() && this.set({ rate: v.playbackRate }),
    };
    const onTracks = () => active() && this.refreshTracks();
    const onOnline = () => {
      if (!this.waitingOnline) return;
      this.waitingOnline = false;
      this.retry();
    };
    for (const k in on) v.addEventListener(k, on[k]);
    v.addEventListener(TRACKS_EVENT, onTracks);
    const tt = v.textTracks;
    if (tt && tt.addEventListener) tt.addEventListener('addtrack', onTracks);
    window.addEventListener('online', onOnline);
    return () => {
      for (const k in on) v.removeEventListener(k, on[k]);
      v.removeEventListener(TRACKS_EVENT, onTracks);
      if (tt && tt.removeEventListener) tt.removeEventListener('addtrack', onTracks);
      window.removeEventListener('online', onOnline);
    };
  }
}
