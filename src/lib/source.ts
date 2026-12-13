import type { Account } from './storage';
import type { Catalog, Episode, MovieDetail, Playable, SeriesDetail, SeriesItem, VodItem } from './types';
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
  // Saved snapshots (favourites, history) carry no URL: look it up again.
  movieUrl: (v) =>
    (v as VodItem & { url?: string }).url ||
    (demoMovies.items as (VodItem & { url: string })[]).find((m) => m.streamId === v.streamId)?.url || '',
  episodeUrl: (e) =>
    (e as Episode & { url?: string }).url ||
    (demoSeriesDetail.seasons.flatMap((s) => s.episodes) as (Episode & { url: string })[]).find((x) => x.episodeId === e.episodeId)?.url || '',
};

/** null = this account type has no movies/series (plain M3U lists). */
export function vodSourceFor(a: Account): VodSource | null {
  if (a.kind === 'demo') return demoSource;
  if (a.kind === 'xtream') return xtreamSource(a);
  const creds = a.plain ? null : credsFromM3uUrl(a.url);
  return creds ? xtreamSource(creds) : null;
}

/** URL for a saved item (history stores no URL when it would contain credentials). */
export function playableUrl(source: VodSource | null, p: Playable): string | null {
  if (p.url) return p.url;
  if (!source || !p.ref) return null;
  if (p.ref.streamId != null) return source.movieUrl({ streamId: p.ref.streamId, ext: p.ref.ext } as VodItem);
  if (p.ref.episodeId) return source.episodeUrl({ episodeId: p.ref.episodeId, ext: p.ref.ext } as Episode);
  return null;
}
