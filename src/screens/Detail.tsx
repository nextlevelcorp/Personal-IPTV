import { useEffect, useMemo, useRef, useState } from 'react';
import type { Episode, MovieDetail, Playable, SeriesDetail, SeriesItem, VodItem } from '../lib/types';
import type { VodSource } from '../lib/source';
import { fmtTime, getProgress, isFinished, lastEpisode, resumeAt } from '../lib/progress';
import { focusFirst } from '../lib/spatialNav';
import { useBack } from '../lib/useBack';
import { Poster } from '../components/Poster';
import { StarIcon } from '../components/Icons';
import { isFavItem, toggleFavItem, useLibrary, type FavKind } from '../lib/library';

function FavButton({ kind, item }: { kind: FavKind; item: VodItem | SeriesItem }) {
  useLibrary();
  const on = isFavItem(kind, item.id);
  return (
    <button className={'pill fav-pill' + (on ? ' on' : '')} data-nav aria-pressed={on} onClick={() => toggleFavItem(kind, item)}>
      <StarIcon on={on} /> {on ? 'Favorilerde' : 'Favorilere ekle'}
    </button>
  );
}

export function moviePlayable(source: VodSource, v: VodItem): Playable {
  return {
    key: 'movie:' + v.streamId, kind: 'movie', title: v.name, subtitle: v.year, url: source.movieUrl(v), poster: v.poster,
    ref: { streamId: v.streamId, ext: v.ext },
  };
}

export function episodePlayable(source: VodSource, s: SeriesItem, e: Episode): Playable {
  return {
    key: 'ep:' + e.episodeId,
    kind: 'episode',
    title: s.name,
    subtitle: `${e.season}. Sezon ${e.num}. Bölüm${e.title && !/^S\d+E\d+/i.test(e.title) ? ' – ' + e.title : ''}`,
    url: source.episodeUrl(e),
    poster: s.poster,
    seriesId: s.seriesId,
    ref: { episodeId: e.episodeId, ext: e.ext },
  };
}

/** Marks the final episode, so that finishing it takes the series off "continue watching". */
export function markLast(queue: Playable[]) {
  if (queue.length) queue[queue.length - 1].last = true;
  return queue;
}

function Shell({ children, onClose, backdrop, ready }: { children: React.ReactNode; onClose: () => void; backdrop?: string; ready: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useBack(onClose);
  // Focus the main action once details have loaded (until then, the back button).
  useEffect(() => {
    const t = window.setTimeout(() => focusFirst(root.current), 0);
    return () => window.clearTimeout(t);
  }, [ready]);
  return (
    <div className="detail" ref={root} data-nav-scope role="dialog">
      {backdrop && <div className="detail-backdrop" style={{ backgroundImage: `url("${backdrop.replace(/"/g, '')}")` }} aria-hidden />}
      <button className="icon-btn detail-close" data-nav onClick={onClose} aria-label="Geri dön">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path fill="currentColor" d="M15.4 4.6a1 1 0 0 1 0 1.4L9.4 12l6 6a1 1 0 1 1-1.4 1.4l-6.7-6.7a1 1 0 0 1 0-1.4L14 4.6a1 1 0 0 1 1.4 0Z" />
        </svg>
      </button>
      <div className="detail-inner">{children}</div>
    </div>
  );
}

function Meta({ parts }: { parts: (string | undefined)[] }) {
  const p = parts.filter(Boolean);
  return p.length ? <p className="detail-meta">{p.join('    ')}</p> : null;
}

export function MovieDetailView({
  source, item, onPlay, onClose,
}: { source: VodSource; item: VodItem; onPlay: (p: Playable, startAt?: number) => void; onClose: () => void }) {
  const [d, setD] = useState<MovieDetail | null>(null);
  useEffect(() => {
    let alive = true;
    source.movieDetail(item).then((x) => alive && setD(x)).catch(() => alive && setD({}));
    return () => { alive = false; };
  }, [source, item]);
  const playable = moviePlayable(source, item);
  const resume = resumeAt(playable.key);
  const p = getProgress(playable.key);

  return (
    <Shell onClose={onClose} backdrop={d?.backdrop} ready={!!d}>
      <div className="detail-poster"><Poster src={item.poster} title={item.name} progress={p && p.dur ? p.pos / p.dur : undefined} /></div>
      <div className="detail-body">
        <h1>{item.name}</h1>
        <Meta parts={[d?.year || item.year, d?.durationSec ? fmtTime(d.durationSec).replace(/:\d\d$/, '') + ' sa' : undefined,
          item.rating ? '★ ' + item.rating.toFixed(1) : undefined, d?.genre]} />
        <div className="detail-actions">
          {resume > 0 ? (
            <>
              <button className="primary-pill" data-nav data-nav-default onClick={() => onPlay(playable)}>
                Devam et ({fmtTime(resume)})
              </button>
              <button className="pill" data-nav onClick={() => onPlay(playable, 0)}>Baştan başla</button>
            </>
          ) : (
            <button className="primary-pill" data-nav data-nav-default onClick={() => onPlay(playable, 0)}>Oynat</button>
          )}
          <FavButton kind="movie" item={item} />
        </div>
        {!d ? <div className="spinner small-spinner" aria-label="Yükleniyor" /> : (
          <>
            {d.plot && <p className="detail-plot">{d.plot}</p>}
            {d.director && <p className="detail-credits"><span>Yönetmen</span>{d.director}</p>}
            {d.cast && <p className="detail-credits"><span>Oyuncular</span>{d.cast}</p>}
          </>
        )}
      </div>
    </Shell>
  );
}

export function SeriesDetailView({
  source, item, onPlay, onClose,
}: {
  source: VodSource;
  item: SeriesItem;
  onPlay: (queue: Playable[], index: number, startAt?: number) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState<SeriesDetail | null>(null);
  const [error, setError] = useState('');
  const [season, setSeason] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    source.seriesDetail(item).then((x) => alive && setD(x)).catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, [source, item]);

  const queue = useMemo(() => {
    if (!d) return [] as { ep: Episode; p: Playable }[];
    const list = d.seasons.flatMap((s) => s.episodes.map((ep) => ({ ep, p: episodePlayable(source, item, ep) })));
    markLast(list.map((q) => q.p));
    return list;
  }, [d, source, item]);

  // Where to continue: the last touched episode; if finished, the one after it.
  const resumeIndex = useMemo(() => {
    const last = lastEpisode(item.seriesId);
    const keys = queue.map((q) => q.p.key);
    if (last) {
      const at = keys.indexOf(last.key);
      return at >= 0 && isFinished(last) && at < keys.length - 1 ? at + 1 : at;
    }
    // Fall back to the first unfinished episode after a finished one.
    let lastDone = -1;
    keys.forEach((k, i) => isFinished(getProgress(k)) && (lastDone = i));
    return lastDone >= 0 && lastDone < keys.length - 1 ? lastDone + 1 : -1;
  }, [queue, item.seriesId]);

  useEffect(() => {
    if (d && season == null && d.seasons.length) {
      setSeason(resumeIndex >= 0 ? queue[resumeIndex].ep.season : d.seasons[0].season);
    }
  }, [d, season, resumeIndex, queue]);

  const play = (i: number, startAt?: number) => onPlay(queue.map((q) => q.p), i, startAt);
  const current = d?.seasons.find((s) => s.season === season);
  const resumeEp = resumeIndex >= 0 ? queue[resumeIndex] : null;

  return (
    <Shell onClose={onClose} backdrop={d?.backdrop} ready={!!d && season != null}>
      <div className="detail-poster"><Poster src={item.poster} title={item.name} /></div>
      <div className="detail-body">
        <h1>{item.name}</h1>
        <Meta parts={[item.year, item.rating ? '★ ' + item.rating.toFixed(1) : undefined, d?.genre,
          d ? `${d.seasons.length} sezon` : undefined]} />
        {error && <p className="error">{error}</p>}
        {!d && !error && <div className="spinner small-spinner" aria-label="Yükleniyor" />}
        {d && (
          <>
            <div className="detail-actions">
              {resumeEp ? (
                <button className="primary-pill" data-nav data-nav-default onClick={() => play(resumeIndex)}>
                  {resumeAt(resumeEp.p.key) > 0 ? 'Devam et' : 'Oynat'}: {resumeEp.ep.season}. Sezon {resumeEp.ep.num}. Bölüm
                </button>
              ) : queue.length ? (
                <button className="primary-pill" data-nav data-nav-default onClick={() => play(0, 0)}>İlk bölümü oynat</button>
              ) : null}
              <FavButton kind="series" item={item} />
            </div>
            {(d.plot || item.plot) && <p className="detail-plot">{d.plot || item.plot}</p>}

            {d.seasons.length > 1 && (
              <div className="season-tabs" role="tablist" aria-label="Sezonlar">
                {d.seasons.map((s) => (
                  <button key={s.season} role="tab" data-nav aria-selected={s.season === season}
                    className={s.season === season ? 'selected' : undefined} onClick={() => setSeason(s.season)}
                    onFocus={() => setSeason(s.season)}>
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            <div className="episodes">
              {current?.episodes.map((ep) => {
                const i = queue.findIndex((q) => q.ep.id === ep.id);
                const pr = getProgress(queue[i].p.key);
                const frac = pr && pr.dur ? pr.pos / pr.dur : 0;
                return (
                  <button key={ep.id} className="episode" data-nav onClick={() => play(i)}>
                    <span className="ep-num">{ep.num}</span>
                    <span className="ep-text">
                      <span className="ep-title">{ep.title && !/^S\d+E\d+/i.test(ep.title) ? ep.title : `${ep.num}. Bölüm`}</span>
                      {ep.plot && <span className="ep-plot">{ep.plot}</span>}
                      {frac > 0 && (
                        <span className="ep-progress" aria-hidden><span style={{ transform: `scaleX(${Math.min(1, frac)})` }} /></span>
                      )}
                    </span>
                    <span className="ep-dur">
                      {isFinished(pr) ? 'İzlendi' : ep.durationSec ? Math.round(ep.durationSec / 60) + ' dk' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
