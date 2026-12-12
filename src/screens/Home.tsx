import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Account } from '../lib/storage';
import { loadLastChannel } from '../lib/storage';
import type { Category, Channel, LiveLibrary } from '../lib/types';
import { focusFirst } from '../lib/spatialNav';
import { SectionTabs, type Section } from '../components/SectionTabs';
import { SettingsButton } from '../components/SettingsButton';

const ALL = '__all__';
const PAGE = 60;

interface Props {
  library: LiveLibrary;
  account: Account;
  paused: boolean;
  onPlay: (c: Channel) => void;
  onOpenSettings: () => void;
  onSection: (s: Section) => void;
}

export function Home({ library, account, paused, onPlay, onOpenSettings, onSection }: Props) {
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
          <SectionTabs value="live" onChange={onSection} />
          <SettingsButton onClick={onOpenSettings} />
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
