import type { Catalog, Episode, LiveLibrary, SeriesDetail, SeriesItem, VodItem } from './types';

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

// ---- Demo movies & series (public test videos) ----

const BBB = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const TOS = 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';
const BIP = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_ts/master.m3u8';

export const demoMovies: Catalog<VodItem> = {
  categories: [{ id: 'dm', name: 'Açık lisanslı filmler' }],
  items: [
    { id: 'dv1', streamId: 1, name: 'Big Buck Bunny', categoryId: 'dm', year: '2008', ext: 'm3u8', url: BBB },
    { id: 'dv2', streamId: 2, name: 'Tears of Steel', categoryId: 'dm', year: '2012', ext: 'm3u8', url: TOS },
    { id: 'dv3', streamId: 3, name: 'Bip Bop (altyazılı test)', categoryId: 'dm', year: '2016', ext: 'm3u8', url: BIP },
  ] as (VodItem & { url: string })[],
};

export const demoSeries: Catalog<SeriesItem> = {
  categories: [{ id: 'ds', name: 'Test dizileri' }],
  items: [{ id: 'ds1', seriesId: 1, name: 'Oynatıcı Testi', categoryId: 'ds', year: '2026', plot: 'Bölüm geçişlerini ve kaldığın yerden devam etmeyi denemek için.' }],
};

export const demoSeriesDetail: SeriesDetail = {
  plot: 'Bölüm geçişlerini ve kaldığın yerden devam etmeyi denemek için üç bölümlük test dizisi.',
  genre: 'Test',
  seasons: [
    {
      season: 1,
      name: '1. Sezon',
      episodes: [
        { id: 'de1', episodeId: '1', season: 1, num: 1, title: 'Tavşan', ext: 'm3u8', url: BBB, plot: 'Big Buck Bunny.' },
        { id: 'de2', episodeId: '2', season: 1, num: 2, title: 'Çelik', ext: 'm3u8', url: TOS, plot: 'Tears of Steel.' },
        { id: 'de3', episodeId: '3', season: 1, num: 3, title: 'Altyazılar', ext: 'm3u8', url: BIP, plot: 'Çoklu altyazı ve ses parçası testi.' },
      ] as (Episode & { url: string })[],
    },
  ],
};
