import { useCallback, useEffect, useMemo, useState } from 'react';
import { Login } from './screens/Login';
import { Home } from './screens/Home';
import { Player } from './screens/Player';
import { VodPlayer } from './screens/VodPlayer';
import { Settings } from './screens/Settings';
import { CatalogBrowser } from './screens/CatalogBrowser';
import { MovieDetailView, SeriesDetailView } from './screens/Detail';
import type { Section } from './components/SectionTabs';
import { clearAccount, loadAccount, saveAccount, saveLastChannel, type Account } from './lib/storage';
import { credsFromM3uUrl, loadLive, loadM3U } from './lib/xtream';
import { vodSourceFor } from './lib/source';
import { focusFirst } from './lib/spatialNav';
import { demoLibrary } from './lib/demo';
import type { Channel, LiveLibrary, Playable, SeriesItem, VodItem } from './lib/types';

export async function loadLibrary(a: Account): Promise<LiveLibrary> {
  if (a.kind === 'demo') return demoLibrary;
  if (a.kind === 'xtream') return loadLive(a);
  const creds = credsFromM3uUrl(a.url);
  return creds ? loadLive(creds) : loadM3U(a.url);
}

type State =
  | { phase: 'login'; error?: string }
  | { phase: 'loading' }
  | { phase: 'ready'; account: Account; library: LiveLibrary };

type Detail = { type: 'movie'; item: VodItem } | { type: 'series'; item: SeriesItem } | null;
type Vod = { queue: Playable[]; index: number; startAt?: number } | null;

const SECTION_KEY = 'ptv.section.v1';

export function App() {
  const [state, setState] = useState<State>(() => (loadAccount() ? { phase: 'loading' } : { phase: 'login' }));
  const [section, setSectionState] = useState<Section>(() => (localStorage.getItem(SECTION_KEY) as Section) || 'live');
  const [live, setLive] = useState<Channel | null>(null);
  const [vod, setVod] = useState<Vod>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const connect = useCallback(async (account: Account, remember: boolean) => {
    setState({ phase: 'loading' });
    try {
      const library = await loadLibrary(account);
      if (!library.channels.length) throw new Error('Bu hesapta canlı kanal bulunamadı');
      if (remember) saveAccount(account);
      setState({ phase: 'ready', account, library });
    } catch (e) {
      setState({ phase: 'login', error: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    const saved = loadAccount();
    if (saved) void connect(saved, false);
  }, [connect]);

  // After a player closes, put remote focus back on whatever screen is now visible.
  useEffect(() => {
    if (live || vod) return;
    const t = window.setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body || a.offsetParent === null) focusFirst();
    }, 50);
    return () => window.clearTimeout(t);
  }, [live, vod]);

  const account = state.phase === 'ready' ? state.account : null;
  const source = useMemo(() => (account ? vodSourceFor(account) : null), [account]);

  const setSection = useCallback((s: Section) => {
    setSectionState(s);
    try { localStorage.setItem(SECTION_KEY, s); } catch { /* ignore */ }
  }, []);

  const playLive = useCallback((c: Channel) => {
    saveLastChannel(c.id);
    setLive(c);
  }, []);

  const logout = useCallback(() => {
    clearAccount();
    setSettingsOpen(false);
    setLive(null);
    setVod(null);
    setDetail(null);
    setState({ phase: 'login' });
  }, []);

  if (state.phase === 'login') return <Login error={state.error} onSubmit={(a) => connect(a, true)} />;
  if (state.phase === 'loading') {
    return (
      <div className="splash" role="status">
        <div className="spinner" aria-hidden />
        <p>Kanallar yükleniyor</p>
      </div>
    );
  }

  const overlay = !!live || !!vod || !!detail || settingsOpen;
  const covered = !!live || !!vod;
  const current = vod ? vod.queue[vod.index] : null;
  const next = vod && vod.index + 1 < vod.queue.length ? vod.queue[vod.index + 1] : null;

  return (
    <>
      <div style={{ display: covered || detail ? 'none' : undefined }}>
        {section === 'live' ? (
          <Home
            library={state.library}
            account={state.account}
            paused={overlay}
            onPlay={playLive}
            onOpenSettings={() => setSettingsOpen(true)}
            onSection={setSection}
          />
        ) : (
          <CatalogBrowser
            key={section}
            kind={section}
            source={source}
            account={state.account}
            paused={overlay}
            onOpen={(item) =>
              setDetail(section === 'movies' ? { type: 'movie', item: item as VodItem } : { type: 'series', item: item as SeriesItem })
            }
            onSection={setSection}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </div>

      {detail && source && (
        <div style={{ display: covered ? 'none' : undefined }}>
          {detail.type === 'movie' ? (
            <MovieDetailView
              source={source}
              item={detail.item}
              onPlay={(p, startAt) => setVod({ queue: [p], index: 0, startAt })}
              onClose={() => setDetail(null)}
            />
          ) : (
            <SeriesDetailView
              source={source}
              item={detail.item}
              onPlay={(queue, index, startAt) => setVod({ queue, index, startAt })}
              onClose={() => setDetail(null)}
            />
          )}
        </div>
      )}

      {live && (
        <Player
          account={state.account}
          channel={live}
          channels={state.library.channels}
          onChange={playLive}
          onClose={() => setLive(null)}
        />
      )}
      {vod && current && (
        <VodPlayer
          key={current.key}
          item={current}
          startAt={vod.startAt}
          next={next}
          onPlayNext={() => setVod((v) => (v ? { ...v, index: v.index + 1, startAt: undefined } : v))}
          onClose={() => setVod(null)}
        />
      )}
      {settingsOpen && (
        <Settings
          account={state.account}
          info={state.library.info}
          onClose={() => setSettingsOpen(false)}
          onLogout={logout}
        />
      )}
    </>
  );
}
