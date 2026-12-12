import type { LiveLibrary } from './types';

// Public test streams published for player testing (Apple, Mux, Akamai).
// They let the app be tried on GitHub Pages without any IPTV account.
export const demoLibrary: LiveLibrary = {
  info: { username: 'demo', status: 'Active', expiresAt: null },
  categories: [
    { id: 'd1', name: 'Test yayınları' },
    { id: 'd2', name: 'Canlı test' },
  ],
  channels: [
    {
      id: 'd-1', num: 1, name: 'Apple Bip Bop', categoryId: 'd1',
      url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_ts/master.m3u8',
    },
    {
      id: 'd-2', num: 2, name: 'Big Buck Bunny', categoryId: 'd1',
      url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    },
    {
      id: 'd-3', num: 3, name: 'Tears of Steel', categoryId: 'd1',
      url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    },
    {
      id: 'd-4', num: 4, name: 'Akamai canlı test', categoryId: 'd2',
      url: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    },
  ],
};
