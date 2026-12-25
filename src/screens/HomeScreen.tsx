import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Card } from '../components/Card';
import type { Account } from '../lib/storage';
import type { Channel, LiveLibrary, SeriesItem, VodItem } from '../lib/types';
import type { VodSource } from '../lib/source';
import { continueWatching, hideAllFromContinue, hideFromContinue, isFinished, type Progress } from '../lib/progress';
import { Keys } from '../lib/platform';
import { useBack } from '../lib/useBack';
import { favChannelIds, favItems, recentChannelIds, useLibrary } from '../lib/library';
import { lockedIds, useParental } from '../lib/parental';
import { focusFirst } from '../lib/spatialNav';
import { Poster } from '../components/Poster';
import type { Section } from '../components/SectionTabs';
import { ChannelLogo } from './Home';

// "Ana Sayfa": everything personal on one screen, in shelves that scroll sideways.

interface Props {
  library: LiveLibrary;
  source: VodSource | null;
  account: Account;
  paused: boolean;
  onPlayChannel: (c: Channel) => void;
  onResume: (p: Progress) => void;
  onOpen: (kind: 'movie' | 'series', item: VodItem | SeriesItem) => void;
  onSection: (s: Section) => void;
}

function greeting(d: Date) {
  const h = d.getHours();
  if (h < 5) return 'İyi geceler';
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

export function HomeScreen({ library, source, account, paused, onPlayChannel, onResume, onOpen, onSection }: Props) {
  const lib = useLibrary();
  const parental = useParental();
  const root = useRef<HTMLDivElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [tick, setTick] = useState(0);
  const [newest, setNewest] = useState<VodItem[]>([]);
  const [vodLocked, setVodLocked] = useState<Set<string>>(new Set());

  // Coming back from the player / a detail page: history may have changed.
  useEffect(() => {
    if (!paused) setTick((t) => t + 1);
  }, [paused]);

  useEffect(() => {
    if (!source) return;
    let alive = true;
    source
      .movies()
      .then((c) => {
        if (!alive) return;
        const locked = lockedIds(c.categories);
        setVodLocked(locked);
        setNewest(
          c.items
            .filter((i) => !locked.has(i.categoryId))
            .slice()
            .sort((a, b) => (b.added || 0) - (a.added || 0))
            .slice(0, 20),
        );
      })
      .catch(() => alive && setNewest([]));
    return () => {
      alive = false;
    };
  }, [source, parental.hasPin, parental.unlocked]);

  const locked = useMemo(() => lockedIds(library.categories), [library, parental.hasPin, parental.unlocked]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(library.channels.map((c) => [c.id, c])), [library]);
  const pick = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((c): c is Channel => !!c && !locked.has(c.categoryId));
  const favChannels = useMemo(() => pick(favChannelIds()), [lib.channels, byId, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const recent = useMemo(() => pick(recentChannelIds()).slice(0, 12), [lib.recent, byId, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const resume = useMemo(() => (source ? continueWatching(20) : []), [source, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const favMovies = useMemo(() => favItems('movie').map((f) => f.item).filter((i) => !vodLocked.has(i.categoryId)), [lib.items, vodLocked]);
  const favSeries = useMemo(() => favItems('series').map((f) => f.item), [lib.items]);

  useEffect(() => {
    const t = window.setTimeout(() => focusFirst(root.current), 0);
    return () => window.clearTimeout(t);
  }, []);

  const stopEditing = () => {
    setEditing(false);
    setConfirmAll(false);
  };
  useBack(stopEditing, editing && !paused);

  // The focused card disappears with the removal: move to its neighbour.
  const remove = (p: Progress, index: number) => {
    hideFromContinue(p.key);
    setTick((t) => t + 1);
    if (resume.length <= 1) stopEditing();
    window.setTimeout(() => {
      const cards = root.current?.querySelectorAll<HTMLElement>('.resume-card');
      if (cards && cards.length) cards[Math.min(index, cards.length - 1)].focus();
      else focusFirst(root.current);
    }, 0);
  };

  const removeAll = () => {
    if (!confirmAll) {
      setConfirmAll(true);
      return;
    }
    hideAllFromContinue();
    setTick((t) => t + 1);
    stopEditing();
    window.setTimeout(() => focusFirst(root.current), 0);
  };

  const nothingPersonal = !resume.length && !favChannels.length && !recent.length && !favMovies.length && !favSeries.length;
  const now = new Date();

  return (
    <div className="home-screen" ref={root}>
      <header className="home-hero">
        <div>
          <p className="muted">{now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{greeting(now)}</h1>
        </div>
        {account.kind === 'demo' && <span className="badge">Demo modu</span>}
      </header>

      {nothingPersonal && (
        <section className="welcome">
          <h2>Başlayalım</h2>
          <p className="muted">
            İzlediğin kanallar, yarım kalan filmler ve favorilerin burada görünür.
            {document.documentElement.classList.contains('is-tv')
              ? ' Kanal listesinde kumandanın kırmızı tuşuyla favori ekleyebilirsin.'
              : ' Kanal listesinde ☆ yıldıza dokunarak favori ekleyebilirsin.'}
          </p>
          <div className="welcome-actions">
            <button className="primary-pill" data-nav data-nav-default onClick={() => onSection('live')}>Canlı TV'yi aç</button>
            {source && <button className="pill" data-nav onClick={() => onSection('movies')}>Filmlere göz at</button>}
            {source && <button className="pill" data-nav onClick={() => onSection('series')}>Dizilere göz at</button>}
          </div>
        </section>
      )}

      {resume.length > 0 && (
        <Shelf
          title="İzlemeye devam et"
          tools={
            <>
              <button ref={editButton} className="shelf-tool" data-nav onClick={() => (editing ? stopEditing() : setEditing(true))}>
                {editing ? 'Bitti' : 'Düzenle'}
              </button>
              {editing && (
                <button className="shelf-tool danger-text" data-nav onClick={removeAll}>
                  {confirmAll ? 'Emin misin? Hepsini sil' : 'Tümünü sil'}
                </button>
              )}
            </>
          }
        >
          {resume.map((p, index) => (
            <Card
              key={p.key}
              className="shelf-card resume-card"
              data-nav-default={index === 0 || undefined}
              aria-label={editing ? `${p.item.title}: listeden sil` : undefined}
              onClick={() => (editing ? remove(p, index) : onResume(p))}
              onKeyDown={(e) => {
                // The buttons sit above the row, too far to the side for the arrow keys to find.
                if (e.keyCode === Keys.UP && editButton.current) {
                  e.preventDefault();
                  editButton.current.focus();
                }
              }}
            >
              <Poster src={p.item.poster} title={p.item.title} progress={p.dur ? p.pos / p.dur : undefined} />
              <span className="poster-title">{p.item.title}</span>
              <span className={'poster-meta' + (editing ? ' danger-text' : '')}>
                {editing ? '✕ Listeden sil' : isFinished(p) ? 'Sıradaki bölüm ▶' : p.item.subtitle || remaining(p)}
              </span>
            </Card>
          ))}
        </Shelf>
      )}

      {favChannels.length > 0 && (
        <Shelf title="Favori kanallar" more={() => onSection('live')}>
          {favChannels.map((c) => <ChannelTile key={c.id} channel={c} onPlay={onPlayChannel} />)}
        </Shelf>
      )}

      {recent.length > 0 && (
        <Shelf title="Son izlenen kanallar">
          {recent.map((c) => <ChannelTile key={c.id} channel={c} onPlay={onPlayChannel} />)}
        </Shelf>
      )}

      {source && favMovies.length > 0 && (
        <Shelf title="Favori filmler">
          {favMovies.map((i) => <PosterTile key={i.id} item={i} onOpen={() => onOpen('movie', i)} />)}
        </Shelf>
      )}

      {source && favSeries.length > 0 && (
        <Shelf title="Favori diziler">
          {favSeries.map((i) => <PosterTile key={i.id} item={i} onOpen={() => onOpen('series', i)} />)}
        </Shelf>
      )}

      {newest.length > 0 && (
        <Shelf title="Yeni eklenen filmler" more={() => onSection('movies')}>
          {newest.map((i) => <PosterTile key={i.id} item={i} onOpen={() => onOpen('movie', i)} />)}
        </Shelf>
      )}
    </div>
  );
}

function remaining(p: Progress) {
  const min = Math.max(1, Math.round((p.dur - p.pos) / 60));
  return `${min} dk kaldı`;
}

function Shelf({ title, more, tools, children }: { title: string; more?: () => void; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className="shelf" aria-label={title}>
      <header className="shelf-head">
        <h2>{title}</h2>
        {tools}
        {more && <button className="link-btn" onClick={more}>Tümü</button>}
      </header>
      <div className="shelf-row">{children}</div>
    </section>
  );
}

function ChannelTile({ channel, onPlay }: { channel: Channel; onPlay: (c: Channel) => void }) {
  return (
    <Card className="shelf-card channel-tile" onClick={() => onPlay(channel)}>
      <ChannelLogo src={channel.logo} name={channel.name} />
      <span className="tile-name">{channel.name}</span>
    </Card>
  );
}

function PosterTile({ item, onOpen }: { item: VodItem | SeriesItem; onOpen: () => void }) {
  return (
    <Card className="shelf-card" onClick={onOpen}>
      <Poster src={item.poster} title={item.name} />
      <span className="poster-title">{item.name}</span>
      <span className="poster-meta">{[item.year, item.rating ? '★ ' + item.rating.toFixed(1) : ''].filter(Boolean).join('   ')}</span>
    </Card>
  );
}
