import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Account } from '../lib/storage';
import { loadLastChannel } from '../lib/storage';
import type { Category, Channel, LiveLibrary } from '../lib/types';
import { focusFirst } from '../lib/spatialNav';

const ALL = '__all__';
const PAGE = 60;

interface Props {
  library: LiveLibrary;
  account: Account;
  paused: boolean;
  onPlay: (c: Channel) => void;
  onOpenSettings: () => void;
}

export function Home({ library, account, paused, onPlay, onOpenSettings }: Props) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of library.channels) m.set(c.categoryId, (m.get(c.categoryId) || 0) + 1);
    return m;
  }, [library]);

  const categories = useMemo<Category[]>(
    () => [{ id: ALL, name: 'Tüm kanallar' }, ...library.categories.filter((c) => counts.get(c.id))],
    [library, counts],
  );

  const [catId, setCatId] = useState<string>(() => {
    const last = loadLastChannel();
    const ch = last ? library.channels.find((c) => c.id === last) : undefined;
    return ch && counts.get(ch.categoryId) ? ch.categoryId : ALL;
  });
  const [limit, setLimit] = useState(PAGE);

  const channels = useMemo(
    () => (catId === ALL ? library.channels : library.channels.filter((c) => c.categoryId === catId)),
    [library, catId],
  );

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

  const selectCategory = (id: string) => {
    if (id === catId) return;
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
        <div className="rail-head">
          <h1>Canlı TV</h1>
          <button className="icon-btn" data-nav onClick={onOpenSettings} aria-label="Ayarlar">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path fill="currentColor" d="M12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Zm7.43-2.53c.04-.32.07-.64.07-.97s-.03-.66-.07-.98l2.11-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.61-.22l-2.49 1a7.3 7.3 0 0 0-1.69-.98l-.38-2.65A.49.49 0 0 0 14 2h-4a.49.49 0 0 0-.49.42l-.38 2.65c-.61.25-1.17.58-1.69.98l-2.49-1a.5.5 0 0 0-.61.22l-2 3.46a.49.49 0 0 0 .12.64L4.57 11c-.04.32-.07.65-.07.98s.03.65.07.97l-2.11 1.66a.49.49 0 0 0-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.08.73 1.69.98l.38 2.65c.04.24.25.42.49.42h4c.24 0 .45-.18.49-.42l.38-2.65a7.7 7.7 0 0 0 1.69-.98l2.49 1.01c.22.08.49 0 .61-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.66Z" />
            </svg>
          </button>
        </div>
        {account.kind === 'demo' && <p className="badge">Demo modu</p>}
        {expires && <p className="muted small">Abonelik {expires.toLocaleDateString('tr-TR')} tarihinde bitiyor</p>}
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
              <span className="count">{c.id === ALL ? library.channels.length : counts.get(c.id)}</span>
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
            <ChannelRow key={c.id} channel={c} index={i} onPlay={onPlay} onFocusRow={onChannelFocus} />
          ))}
          <div ref={sentinel} aria-hidden style={{ height: 1 }} />
        </div>
      </section>
    </div>
  );
}

const ChannelRow = memo(function ChannelRow({
  channel,
  index,
  onPlay,
  onFocusRow,
}: {
  channel: Channel;
  index: number;
  onPlay: (c: Channel) => void;
  onFocusRow: (i: number) => void;
}) {
  return (
    <button
      className="channel"
      data-nav
      data-channel-id={channel.id}
      onClick={() => onPlay(channel)}
      onFocus={() => onFocusRow(index)}
    >
      <span className="num">{channel.num}</span>
      <Logo src={channel.logo} name={channel.name} />
      <span className="name">{channel.name}</span>
    </button>
  );
});

function Logo({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className="logo logo-fallback" aria-hidden>{name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()}</span>;
  }
  return (
    <span className="logo">
      <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    </span>
  );
}
