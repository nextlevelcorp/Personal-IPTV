import type { Account } from './storage';
import type { Catalog, Episode, MovieDetail, SeriesDetail, SeriesItem, VodItem } from './types';
import {
  credsFromM3uUrl, episodeUrl, loadMovies, loadSeries, movieDetail, movieUrl, seriesDetail, type XtreamCreds,
} from '../providers/xtream';
import { demoMovies, demoSeries, demoSeriesDetail } from './demo';

// One interface for movies & series, whatever the account type is.
export interface VodSource {
  movies(): Promise<Catalog<VodItem>>;
  series(): Promise<Catalog<SeriesItem>>;
  movieDetail(v: VodItem): Promise<MovieDetail>;
  seriesDetail(s: SeriesItem): Promise<SeriesDetail>;
  movieUrl(v: VodItem): string;
  episodeUrl(e: Episode): string;
}

function cached<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => {
    if (!p) {
      p = fn();
      p.catch(() => (p = null));
    }
    return p;
  };
}

function xtreamSource(c: XtreamCreds): VodSource {
  return {
    movies: cached(() => loadMovies(c)),
    series: cached(() => loadSeries(c)),
    movieDetail: (v) => movieDetail(c, v.streamId),
    seriesDetail: (s) => seriesDetail(c, s.seriesId),
    movieUrl: (v) => movieUrl(c, v),
    episodeUrl: (e) => episodeUrl(c, e),
  };
}

const demoSource: VodSource = {
  movies: () => Promise.resolve(demoMovies),
  series: () => Promise.resolve(demoSeries),
  movieDetail: (v) =>
    Promise.resolve({ plot: v.name + ' — herkese açık bir test videosu. Oynatıcıyı denemek için kullanılır.', year: v.year }),
  seriesDetail: () => Promise.resolve(demoSeriesDetail),
  movieUrl: (v) => (v as VodItem & { url: string }).url,
  episodeUrl: (e) => (e as Episode & { url: string }).url,
};

/** null = this account type has no movies/series (plain M3U lists). */
export function vodSourceFor(a: Account): VodSource | null {
  if (a.kind === 'demo') return demoSource;
  if (a.kind === 'xtream') return xtreamSource(a);
  const creds = credsFromM3uUrl(a.url);
  return creds ? xtreamSource(creds) : null;
}
