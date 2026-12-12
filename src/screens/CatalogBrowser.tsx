import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Account } from '../lib/storage';
import type { Catalog, Category, SeriesItem, VodItem } from '../lib/types';
import type { VodSource } from '../lib/source';
import { continueWatching, getProgress } from '../lib/progress';
import { focusFirst } from '../lib/spatialNav';
import { SectionTabs, type Section } from '../components/SectionTabs';
import { SettingsButton } from '../components/SettingsButton';
import { Poster } from '../components/Poster';

type Item = VodItem | SeriesItem;
const ALL = '__all__';
const RESUME = '__resume__';
const PAGE = 48;

interface Props {
  kind: 'movies' | 'series';
  source: VodSource | null;
  account: Account;
  paused: boolean;
  onOpen: (item: Item) => void;
  onSection: (s: Section) => void;
  onOpenSettings: () => void;
}

export function CatalogBrowser({ kind, source, account, paused, onOpen, onSection, onOpenSettings }: Props) {
  const [catalog, setCatalog] = useState<Catalog<Item> | null>(null);
  const [error, setError] = useState('');
  const [catId, setCatId] = useState<string>(ALL);
  const [limit, setLimit] = useState(PAGE);
  const [resumeTick, setResumeTick] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const sentinel = useRef<HTMLDivElement>(null);
  const lastOpened = useRef<string | null>(null);

  useEffect(() => {
    setCatalog(null);
    setError('');
    if (!source) return;
    let alive = true;
    (kind === 'movies' ? source.movies() : source.series())
      .then((c) => alive && setCatalog(c as Catalog<Item>))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [kind, source]);

  // Recompute "continue watching" whenever we come back from the player/detail.
  useEffect(() => {
    if (!paused) setResumeTick((t) => t + 1);
  }, [paused]);

  const resumeItems = useMemo<Item[]>(() => {
    if (!catalog) return [];
    const list = continueWatching(40);
    if (kind === 'movies') {
      const byKey = new Map(catalog.items.map((i) => ['movie:' + (i as VodItem).streamId, i]));
      return list.map((p) => byKey.get(p.key)).filter(Boolean) as Item[];
    }
    const bySeries = new Map(catalog.items.map((i) => [(i as SeriesItem).seriesId, i]));
    const seen = new Set<number>();
    const out: Item[] = [];
    for (const p of list) {
      const sid = p.item.seriesId;
      if (p.item.kind === 'episode' && sid != null && !seen.has(sid) && bySeries.has(sid)) {
        seen.add(sid);
        out.push(bySeries.get(sid)!);
      }
    }
    return out;
  }, [catalog, kind, resumeTick]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of catalog?.items || []) m.set(i.categoryId, (m.get(i.categoryId) || 0) + 1);
    return m;
  }, [catalog]);

  const categories = useMemo<Category[]>(() => {
    if (!catalog) return [];
    const base: Category[] = [];
    if (resumeItems.length) base.push({ id: RESUME, name: 'İzlemeye devam et' });
    base.push({ id: ALL, name: kind === 'movies' ? 'Tüm filmler' : 'Tüm diziler' });
    return base.concat(catalog.categories.filter((c) => counts.get(c.id)));
  }, [catalog, counts, resumeItems.length, kind]);

  const items = useMemo<Item[]>(() => {
    if (!catalog) return [];
    if (catId === RESUME) return resumeItems;
    if (catId === ALL) {
      // Newest first when the panel tells us when items were added.
      const list = catalog.items.slice();
      if (kind === 'movies') list.sort((a, b) => ((b as VodItem).added || 0) - ((a as VodItem).added || 0));
      return list;
    }
    return catalog.items.filter((i) => i.categoryId === catId);
  }, [catalog, catId, resumeItems, kind]);

  useEffect(() => {
    if (catalog) focusFirst(root.current);
  }, [!!catalog]);

  // Back from a detail screen: refocus the poster that was opened.
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current && !paused && lastOpened.current) {
      const el = root.current?.querySelector<HTMLElement>(`[data-item-id="${lastOpened.current}"]`);
      if (el) el.focus();
      else focusFirst(root.current);
    }
    wasPaused.current = paused;
  }, [paused]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || limit >= items.length) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setLimit((l) => l + PAGE), {
      rootMargin: '800px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, items.length]);

  const selectCategory = (id: string) => {
    if (id === catId) return;
    setCatId(id);
    setLimit(PAGE);
    grid.current?.scrollTo(0, 0);
  };
  const onCategoryFocus = (id: string) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => selectCategory(id), 180);
  };
  const onCategoryKey = (e: React.KeyboardEvent, id: string) => {
    if (e.key !== 'ArrowRight' && e.key !== 'Enter') return;
    window.clearTimeout(hoverTimer.current);
    flushSync(() => selectCategory(id));
  };

  const open = (i: Item) => {
    lastOpened.current = i.id;
    onOpen(i);
  };

  const progressOf = (i: Item) => {
    if (kind !== 'movies') return undefined;
    const p = getProgress('movie:' + (i as VodItem).streamId);
    return p && p.dur ? p.pos / p.dur : undefined;
  };

  const catName = categories.find((c) => c.id === catId)?.name || '';

  return (
    <div className="home" ref={root}>
      <aside className="rail">
        <div className="rail-head">
          <SectionTabs value={kind} onChange={onSection} />
          <SettingsButton onClick={onOpenSettings} />
        </div>
        {account.kind === 'demo' && <p className="badge">Demo modu</p>}
        <nav className="categories" aria-label="Kategoriler">
          {categories.map((c) => (
            <button
              key={c.id}
              data-nav
              className={'category' + (c.id === catId ? ' selected' : '')}
              onFocus={() => onCategoryFocus(c.id)}
              onClick={() => selectCategory(c.id)}
              onKeyDown={(e) => onCategoryKey(e, c.id)}
            >
              <span className="category-name">{c.name}</span>
              <span className="count">
                {c.id === ALL ? catalog?.items.length : c.id === RESUME ? resumeItems.length : counts.get(c.id)}
              </span>
            </button>
          ))}
        </nav>
      </aside>

      <section className="channels" aria-label={catName}>
        {!source ? (
          <div className="empty">
            <h2>{kind === 'movies' ? 'Filmler' : 'Diziler'} bu hesapta yok</h2>
            <p className="muted">Film ve diziler Xtream Codes girişiyle (sunucu, kullanıcı adı, şifre) kullanılabilir.</p>
          </div>
        ) : error ? (
          <div className="empty">
            <h2>Liste yüklenemedi</h2>
            <p className="muted">{error}</p>
          </div>
        ) : !catalog ? (
          <div className="empty"><div className="spinner" aria-label="Yükleniyor" /></div>
        ) : (
          <>
            <header className="channels-head">
              <h2>{catName}</h2>
              <span className="muted">{items.length} {kind === 'movies' ? 'film' : 'dizi'}</span>
            </header>
            <div className="poster-grid" ref={grid}>
              {items.slice(0, limit).map((i, idx) => (
                <button
                  key={i.id}
                  className="poster-card"
                  data-nav
                  data-item-id={i.id}
                  onClick={() => open(i)}
                  onFocus={() => idx > limit - 12 && limit < items.length && setLimit((l) => l + PAGE)}
                >
                  <Poster src={i.poster} title={i.name} progress={progressOf(i)} />
                  <span className="poster-title">{i.name}</span>
                  <span className="poster-meta">
                    {[i.year, i.rating ? '★ ' + i.rating.toFixed(1) : ''].filter(Boolean).join('   ')}
                  </span>
                </button>
              ))}
              <div ref={sentinel} aria-hidden style={{ height: 1 }} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
