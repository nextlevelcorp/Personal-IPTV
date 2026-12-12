// Detects where the app runs. The TV build is a packaged webOS app; the same
// bundle also runs in Safari (iPhone) and desktop browsers via GitHub Pages.

declare global {
  interface Window {
    PalmServiceBridge?: new () => {
      onservicecallback: (msg: string) => void;
      call: (uri: string, params: string) => void;
      cancel?: () => void;
    };
    webOSSystem?: unknown;
    PalmSystem?: unknown;
  }
}

export const isWebOS =
  typeof window !== 'undefined' &&
  (typeof window.PalmServiceBridge !== 'undefined' ||
    typeof window.webOSSystem !== 'undefined' ||
    typeof window.PalmSystem !== 'undefined' ||
    /Web0S|webOS/i.test(navigator.userAgent));

export const isTouch =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0);

export const isHttpsPage = typeof location !== 'undefined' && location.protocol === 'https:';

/** webOS remote key codes, plus keyboard equivalents for desktop testing. */
export const Keys = {
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
  ENTER: 13,
  BACK: 461,
  ESC: 27,
  BACKSPACE: 8,
  PLAY: 415,
  PAUSE: 19,
  PLAY_PAUSE: 10252,
  STOP: 413,
  FF: 417,
  RW: 412,
  CH_UP: 33,
  CH_DOWN: 34,
  RED: 403,
  GREEN: 404,
  YELLOW: 405,
  BLUE: 406,
} as const;
