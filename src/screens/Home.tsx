import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNearScreen } from '../lib/lazy';
import type { Account } from '../lib/storage';
import { loadLastChannel } from '../lib/storage';
import type { Category, Channel, LiveLibrary } from '../lib/types';
import { focusFirst } from '../lib/spatialNav';
import { Keys } from '../lib/platform';

// TV layout (webOS or ?tv=1): the remote's red key toggles favourites, no star buttons in the list.
const tvLayout = () => document.documentElement.classList.contains('is-tv');
import { favChannelIds, recentChannelIds, toggleFavChannel, useLibrary } from '../lib/library';
import { lockedIds, useParental } from '../lib/parental';
import { useUnlock } from '../components/PinDialog';
import { LockIcon, StarIcon } from '../components/Icons';

const ALL = '__all__';
const FAV = '__fav__';
const RECENT = '__recent__';
const PAGE = 60;

interface Props {
  library: LiveLibrary;
  account: Account;
  paused: boolean;
  onPlay: (c: Channel) => void;
}

export function Home({ library, account, paused, onPlay }: Props) {
  const lib = useLibrary();
  const parental = useParental();
  const unlockGate = useUnlock();
  const locked = useMemo(() => lockedIds(library.categories), [library, parental.hasPin, parental.unlocked]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(library.channels.map((c) => [c.id, c])), [library]);
  const visible = (c: Channel | undefined): c is Channel => !!c && !locked.has(c.categoryId);
  const favs = useMemo(() => favChannelIds().map((id) => byId.get(id)).filter(visible), [lib.channels, byId, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const recents = useMemo(() => recentChannelIds().map((id) => byId.get(id)).filter(visible), [lib.recent, byId, locked]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of library.channels) m.set(c.categoryId, (m.get(c.categoryId) || 0) + 1);
    return m;
  }, [library]);

  const unlockedChannels = useMemo(
    () => (locked.size ? library.channels.filter((c) => !locked.has(c.categoryId)) : library.channels),
    [library, locked],
  );

  const categories = useMemo<Category[]>(() => {
    const base: Category[] = [];
    if (favs.length) base.push({ id: FAV, name: 'Favoriler' });
    if (recents.length) base.push({ id: RECENT, name: 'Son izlenenler' });
    base.push({ id: ALL, name: 'Tüm kanallar' });
    return base.concat(library.categories.filter((c) => counts.get(c.id)));
  }, [library, counts, favs.length, recents.length]);

  const [catId, setCatId] = useState<string>(() => {
    const last = loadLastChannel();
    const ch = last ? library.channels.find((c) => c.id === last) : undefined;
    return ch && counts.get(ch.categoryId) && !locked.has(ch.categoryId) ? ch.categoryId : ALL;
  });
  const [limit, setLimit] = useState(PAGE);

  // A category that disappeared (favourites emptied, lock turned on) falls back to all channels.
  useEffect(() => {
    if (!categories.some((c) => c.id === catId) || locked.has(catId)) setCatId(ALL);
  }, [categories, catId, locked]);

  const channels = useMemo(() => {
    if (catId === FAV) return favs;
    if (catId === RECENT) return recents;
    if (catId === ALL) return unlockedChannels;
    if (locked.has(catId)) return [];
    return library.channels.filter((c) => c.categoryId === catId);
  }, [library, catId, favs, recents, unlockedChannels, locked]);

  const listRef = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);

  // First paint: land on the last watched channel, or the first category.
  useEffect(() => {
    const last = loadLastChannel();
    const el = last && root.current?.querySelector<HTMLElement>(`[data-channel-id="${last}"]`);
    if (el) el.focus();
    else focusFirst(root.current);
  }, []);

  // Coming back from the player: put focus back on the channel that was playing.
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current && !paused) {
      const last = loadLastChannel();
      const el = last && root.current?.querySelector<HTMLElement>(`[data-channel-id="${last}"]`);
      if (el) el.focus();
      else focusFirst(root.current);
    }
    wasPaused.current = paused;
  }, [paused]);

  const selectCategory = (id: string, ask = false) => {
    if (id === catId) return;
    if (locked.has(id)) {
      if (ask) unlockGate.ask(() => selectCategory(id));
      return;
    }
    setCatId(id);
    setLimit(PAGE);
    listRef.current?.scrollTo(0, 0);
  };

  // On the remote, focusing a category previews it; a short delay keeps fast scrolling smooth.
  const onCategoryFocus = (id: string) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => selectCategory(id), 180);
  };

  // Moving right from a category commits it first, so focus lands in the right list.
  const onCategoryKey = (e: React.KeyboardEvent, id: string) => {
    if (e.key !== 'ArrowRight' && e.key !== 'Enter') return;
    window.clearTimeout(hoverTimer.current);
    if (locked.has(id)) {
      e.preventDefault();
      if (e.key === 'Enter') selectCategory(id, true);
      return;
    }
    flushSync(() => selectCategory(id));
  };

  const onChannelFocus = (index: number) => {
    window.clearTimeout(hoverTimer.current);
    if (index > limit - 15 && limit < channels.length) setLimit((l) => l + PAGE);
  };

  // Load more rows when the end of the list comes into view (touch and mouse scrolling).
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || limit >= channels.length) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE);
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, channels.length]);

  const expires = library.info.expiresAt;
  const catName = categories.find((c) => c.id === catId)?.name || '';

  return (
    <div className="home" ref={root}>
      <aside className="rail">
        <h1 className="rail-title">Canlı TV</h1>
        {account.kind === 'demo' && <p className="badge">Demo modu</p>}
        {expires && <p className="muted small">Abonelik {expires.toLocaleDateString('tr-TR')} tarihinde bitiyor</p>}
        <nav className="categories" aria-label="Kategoriler">
          {categories.map((c) => (
            <button
              key={c.id}
              data-nav
              className={'category' + (c.id === catId ? ' selected' : '')}
              onFocus={() => onCategoryFocus(c.id)}
              onClick={() => selectCategory(c.id, true)}
              onKeyDown={(e) => onCategoryKey(e, c.id)}
            >
              {c.id === FAV && <StarIcon on />}
              <span className="category-name">{c.name}</span>
              {locked.has(c.id) ? <LockIcon /> : (
                <span className="count">
                  {c.id === ALL ? unlockedChannels.length : c.id === FAV ? favs.length : c.id === RECENT ? recents.length : counts.get(c.id)}
                </span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      <section className="channels" aria-label={catName}>
        <header className="channels-head">
          <h2>{catName}</h2>
          <span className="muted">{channels.length} kanal</span>
        </header>
        <div className="channel-list" ref={listRef}>
          {channels.slice(0, limit).map((c, i) => (
            <ChannelRow key={c.id} channel={c} index={i} fav={lib.channels.indexOf(c.id) >= 0} onPlay={onPlay} onFocusRow={onChannelFocus} />
          ))}
          {catId === FAV && !channels.length && <p className="muted list-empty">Favori kanalın yok.</p>}
          <div ref={sentinel} aria-hidden style={{ height: 1 }} />
        </div>
      </section>
      {unlockGate.dialog}
    </div>
  );
}

const ChannelRow = memo(function ChannelRow({
  channel,
  index,
  fav,
  onPlay,
  onFocusRow,
}: {
  channel: Channel;
  index: number;
  fav: boolean;
  onPlay: (c: Channel) => void;
  onFocusRow: (i: number) => void;
}) {
  // Red key on the remote: add / remove the focused channel from favourites.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.keyCode === Keys.RED) {
      e.preventDefault();
      toggleFavChannel(channel.id);
    }
  };
  return (
    <div className="channel-row">
      <button
        className="channel"
        data-nav
        data-channel-id={channel.id}
        onClick={() => onPlay(channel)}
        onFocus={() => onFocusRow(index)}
        onKeyDown={onKeyDown}
      >
        <span className="num">{channel.num}</span>
        <ChannelLogo src={channel.logo} name={channel.name} />
        <span className="name">{channel.name}</span>
        {fav && tvLayout() && <span className="fav-mark" aria-label="Favori"><StarIcon on /></span>}
      </button>
      {!tvLayout() && (
        <button className={'star-btn' + (fav ? ' on' : '')} aria-pressed={fav}
          aria-label={fav ? channel.name + ' favorilerden çıkar' : channel.name + ' favorilere ekle'}
          onClick={() => toggleFavChannel(channel.id)}>
          <StarIcon on={fav} />
        </button>
      )}
    </div>
  );
});

export function ChannelLogo({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const near = useNearScreen(box, !!src && !failed);
  if (!src || failed) {
    return <span className="logo logo-fallback" aria-hidden>{name.replace(/[^0-9A-Za-z\u00c0-\u024f\u0370-\u04ff\u0600-\u06ff]/g, '').slice(0, 2).toUpperCase()}</span>;
  }
  return (
    <span className="logo" ref={box}>
      {near && <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    </span>
  );
}
