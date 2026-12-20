import type { ReactElement } from 'react';
import { useNow } from '../player/ui/hooks';
// Main navigation. TV / desktop: a top bar. iPhone: an Apple-style tab bar at the bottom.

export type Section = 'home' | 'live' | 'movies' | 'series' | 'search' | 'settings';

const P = (d: string) => <path fill="currentColor" d={d} />;
const ICONS: Record<Section, ReactElement> = {
  home: <svg viewBox="0 0 24 24" aria-hidden>{P('M12 3.2 2.8 11a1 1 0 0 0 1.3 1.5L5 11.8V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1v-8.2l.9.7A1 1 0 0 0 21.2 11Z')}</svg>,
  live: <svg viewBox="0 0 24 24" aria-hidden>{P('M8.3 2.3a1 1 0 0 1 1.4 0L12 4.6l2.3-2.3a1 1 0 1 1 1.4 1.4L14.4 5H20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5.6L8.3 3.7a1 1 0 0 1 0-1.4ZM4 7v11h16V7Z')}</svg>,
  movies: <svg viewBox="0 0 24 24" aria-hidden>{P('M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v2h2V6Zm14 0v2h2V6ZM4 10v4h2v-4Zm14 0v4h2v-4ZM4 16v2h2v-2Zm14 0v2h2v-2ZM8 6v12h8V6Z')}</svg>,
  series: <svg viewBox="0 0 24 24" aria-hidden>{P('M3 6h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm4 3.5v7l5.5-3.5ZM6 2h14a3 3 0 0 1 3 3v10h-2V5a1 1 0 0 0-1-1H6Z')}</svg>,
  search: <svg viewBox="0 0 24 24" aria-hidden>{P('M10.5 3a7.5 7.5 0 0 1 6 12l4.3 4.3a1 1 0 0 1-1.4 1.4L15 16.5A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z')}</svg>,
  settings: <svg viewBox="0 0 24 24" aria-hidden>{P('M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1l-.4-2.6h-3.9l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L4.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h3.9l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z')}</svg>,
};

export const SECTION_LABELS: Record<Section, string> = {
  home: 'Ana Sayfa',
  live: 'Canlı TV',
  movies: 'Filmler',
  series: 'Diziler',
  search: 'Ara',
  settings: 'Ayarlar',
};

const ORDER: Section[] = ['home', 'live', 'movies', 'series', 'search', 'settings'];

// The clock ticks here only: a tick in the app root would redraw every screen.
function Clock({ running }: { running: boolean }) {
  const now = useNow(15000, running);
  return <span className="navbar-clock">{new Date(now).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>;
}

export function NavBar({ value, onChange, clock }: { value: Section; onChange: (s: Section) => void; clock?: boolean }) {
  return (
    <nav className="navbar" aria-label="Ana menü">
      <span className="navbar-brand"><img src="./largeIcon.png" alt="" width={26} height={26} />Personal TV</span>
      <div className="navbar-tabs" role="tablist">
        {ORDER.map((s) => (
          <button
            key={s}
            role="tab"
            data-nav
            data-section={s}
            data-nav-default={s === value || undefined}
            aria-selected={s === value}
            className={'nav-tab' + (s === value ? ' selected' : '') + (s === 'settings' ? ' nav-settings' : '')}
            onClick={() => onChange(s)}
          >
            {ICONS[s]}
            <span>{s === 'live' ? <><span className="long">Canlı TV</span><span className="short">Canlı</span></> : SECTION_LABELS[s]}</span>
          </button>
        ))}
      </div>
      <Clock running={!!clock} />
    </nav>
  );
}
