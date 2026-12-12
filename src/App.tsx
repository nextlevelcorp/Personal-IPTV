import { useCallback, useEffect, useMemo, useState } from 'react';
import { Login } from './screens/Login';
import { Home } from './screens/Home';
import { PlayerHost, type PlayerRequest } from './player/ui/PlayerHost';
import { Settings } from './screens/Settings';
import { CatalogBrowser } from './screens/CatalogBrowser';
import { MovieDetailView, SeriesDetailView } from './screens/Detail';
import type { Section } from './components/SectionTabs';
import { canRememberCredentials, clearAccount, loadAccount, saveAccount, saveLastChannel, type Account } from './lib/storage';
import { DEMO_ONLY } from './lib/build';
import { credsFromM3uUrl, loadLive, loadM3U } from './providers/xtream';
import { vodSourceFor } from './lib/source';
import { focusFirst } from './lib/spatialNav';
import { demoLibrary } from './lib/demo';
import type { Channel, LiveLibrary, SeriesItem, VodItem } from './lib/types';

/** A saved account that this build or device may not keep is wiped on start. */
function startupAccount(): Account | null {
  const a = loadAccount();
  if (!a) return null;
  if (a.kind !== 'demo' && (DEMO_ONLY || !canRememberCredentials())) {
    clearAccount();
    return null;
  }
  return a;
}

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

const SECTION_KEY = 'ptv.section.v1';

export function App() {
  const [state, setState] = useState<State>(() => (startupAccount() ? { phase: 'loading' } : { phase: 'login' }));
  const [section, setSectionState] = useState<Section>(() => (localStorage.getItem(SECTION_KEY) as Section) || 'live');
  const [player, setPlayer] = useState<PlayerRequest | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const connect = useCallback(async (account: Account, remember: boolean) => {
    setState({ phase: 'loading' });
    try {
      const library = await loadLibrary(account);
      if (!library.channels.length) throw new Error('Bu hesapta canlı kanal bulunamadı');
      if (remember && (account.kind === 'demo' || canRememberCredentials())) saveAccount(account);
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
    if (player) return;
    const t = window.setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body || a.offsetParent === null) focusFirst();
    }, 50);
    return () => window.clearTimeout(t);
  }, [!!player]); // eslint-disable-line react-hooks/exhaustive-deps

  const account = state.phase === 'ready' ? state.account : null;
  const source = useMemo(() => (account ? vodSourceFor(account) : null), [account]);

  const setSection = useCallback((s: Section) => {
    setSectionState(s);
    try { localStorage.setItem(SECTION_KEY, s); } catch { /* ignore */ }
  }, []);

  const playLive = useCallback((c: Channel) => {
    saveLastChannel(c.id);
    setPlayer({ kind: 'live', channel: c });
  }, []);

  const onPlayerRequest = useCallback((r: PlayerRequest) => {
    if (r.kind === 'live') saveLastChannel(r.channel.id);
    setPlayer(r);
  }, []);

  const logout = useCallback(() => {
    clearAccount();
    setSettingsOpen(false);
    setPlayer(null);
    setDetail(null);
    setState({ phase: 'login' });
  }, []);

  if (state.phase === 'login') return <Login error={state.error} onSubmit={connect} />;
  if (state.phase === 'loading') {
    return (
      <div className="splash" role="status">
        <div className="spinner" aria-hidden />
        <p>Kanallar yükleniyor</p>
      </div>
    );
  }

  const overlay = !!player || !!detail || settingsOpen;
  const covered = !!player;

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
              onPlay={(p, startAt) => setPlayer({ kind: 'vod', queue: [p], index: 0, startAt })}
              onClose={() => setDetail(null)}
            />
          ) : (
            <SeriesDetailView
              source={source}
              item={detail.item}
              onPlay={(queue, index, startAt) => setPlayer({ kind: 'vod', queue, index, startAt })}
              onClose={() => setDetail(null)}
            />
          )}
        </div>
      )}

      {player && (
        <PlayerHost
          request={player}
          account={state.account}
          channels={state.library.channels}
          onRequest={onPlayerRequest}
          onClose={() => setPlayer(null)}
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
