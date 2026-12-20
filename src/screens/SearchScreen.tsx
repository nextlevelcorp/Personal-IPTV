import { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../components/Card';
import type { Catalog, Channel, LiveLibrary, SeriesItem, VodItem } from '../lib/types';
import type { VodSource } from '../lib/source';
import { lockedIds, useParental } from '../lib/parental';
import { matches, normalize, rank } from '../lib/text';
import { Poster } from '../components/Poster';
import { ChannelLogo } from './Home';

// One search box for channels, films and series. Everything runs on the device:
// the lists are already loaded, nothing is sent anywhere while typing.

interface Props {
  library: LiveLibrary;
  source: VodSource | null;
  onPlayChannel: (c: Channel) => void;
  onOpen: (kind: 'movie' | 'series', item: VodItem | SeriesItem) => void;
}

const MAX = 30;

interface Indexed<T> {
  item: T;
  norm: string;
}

function index<T extends { name: string; categoryId: string }>(items: T[], locked: Set<string>): Indexed<T>[] {
  return items.filter((i) => !locked.has(i.categoryId)).map((item) => ({ item, norm: normalize(item.name) }));
}

function find<T>(list: Indexed<T>[], q: string): T[] {
  if (!q) return [];
  const hits: { item: T; r: number }[] = [];
  for (const x of list) if (matches(x.norm, q)) hits.push({ item: x.item, r: rank(x.norm, q) });
  hits.sort((a, b) => a.r - b.r);
  return hits.slice(0, MAX).map((h) => h.item);
}

export function SearchScreen({ library, source, onPlayChannel, onOpen }: Props) {
  const parental = useParental();
  const [text, setText] = useState(() => sessionStorage.getItem('ptv.search') || '');
  const [query, setQuery] = useState(() => normalize(text));
  const [movies, setMovies] = useState<Catalog<VodItem> | null>(null);
  const [series, setSeries] = useState<Catalog<SeriesItem> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (!source) return;
    let alive = true;
    source.movies().then((c) => alive && setMovies(c)).catch(() => {});
    source.series().then((c) => alive && setSeries(c)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [source]);

  // Debounce: big lists stay smooth while typing on the TV keyboard.
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(normalize(text)), 200);
    try {
      sessionStorage.setItem('ptv.search', text);
    } catch {
      /* ignore */
    }
    return () => window.clearTimeout(t);
  }, [text]);

  const lockKey = parental.hasPin + ':' + parental.unlocked;
  const chIndex = useMemo(() => index(library.channels, lockedIds(library.categories)), [library, lockKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const mvIndex = useMemo(() => (movies ? index(movies.items, lockedIds(movies.categories)) : []), [movies, lockKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const srIndex = useMemo(() => (series ? index(series.items, lockedIds(series.categories)) : []), [series, lockKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const channels = useMemo(() => find(chIndex, query), [chIndex, query]);
  const films = useMemo(() => find(mvIndex, query), [mvIndex, query]);
  const shows = useMemo(() => find(srIndex, query), [srIndex, query]);
  const none = query && !channels.length && !films.length && !shows.length;

  return (
    <div className="search-screen">
      <div className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path fill="currentColor" d="M10.5 3a7.5 7.5 0 0 1 6 12l4.3 4.3a1 1 0 0 1-1.4 1.4L15 16.5A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z" />
        </svg>
        <input
          ref={input}
          data-nav
          type="search"
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={source ? 'Kanal, film veya dizi ara' : 'Kanal ara'}
          aria-label="Ara"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {text && (
          <button className="search-clear" data-nav aria-label="Temizle" onClick={() => { setText(''); input.current?.focus(); }}>×</button>
        )}
      </div>

      {!query && <p className="muted search-hint">Aramak için yazmaya başla. Türkçe karakter gerekmez: "cocuk" yazınca "ÇOCUK" da bulunur.</p>}
      {none && <p className="muted search-hint">"{text}" için sonuç bulunamadı.</p>}

      {channels.length > 0 && (
        <section className="search-group">
          <h2>Kanallar</h2>
          <div className="search-channels">
            {channels.map((c) => (
              <button key={c.id} className="channel" data-nav onClick={() => onPlayChannel(c)}>
                <span className="num">{c.num}</span>
                <ChannelLogo src={c.logo} name={c.name} />
                <span className="name">{c.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {films.length > 0 && (
        <section className="search-group">
          <h2>Filmler</h2>
          <div className="poster-grid static">
            {films.map((i) => (
              <Card key={i.id} className="poster-card" onClick={() => onOpen('movie', i)}>
                <Poster src={i.poster} title={i.name} />
                <span className="poster-title">{i.name}</span>
                <span className="poster-meta">{i.year || ''}</span>
              </Card>
            ))}
          </div>
        </section>
      )}

      {shows.length > 0 && (
        <section className="search-group">
          <h2>Diziler</h2>
          <div className="poster-grid static">
            {shows.map((i) => (
              <Card key={i.id} className="poster-card" onClick={() => onOpen('series', i)}>
                <Poster src={i.poster} title={i.name} />
                <span className="poster-title">{i.name}</span>
                <span className="poster-meta">{i.year || ''}</span>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
