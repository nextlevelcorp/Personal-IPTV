import { useCallback, useEffect, useState } from 'react';
import { Login } from './screens/Login';
import { Home } from './screens/Home';
import { Player } from './screens/Player';
import { Settings } from './screens/Settings';
import { clearAccount, loadAccount, saveAccount, saveLastChannel, type Account } from './lib/storage';
import { credsFromM3uUrl, loadLive, loadM3U } from './lib/xtream';
import { demoLibrary } from './lib/demo';
import type { Channel, LiveLibrary } from './lib/types';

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

export function App() {
  const [state, setState] = useState<State>(() => (loadAccount() ? { phase: 'loading' } : { phase: 'login' }));
  const [playing, setPlaying] = useState<Channel | null>(null);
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

  const play = useCallback((c: Channel) => {
    saveLastChannel(c.id);
    setPlaying(c);
  }, []);

  const logout = useCallback(() => {
    clearAccount();
    setSettingsOpen(false);
    setPlaying(null);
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

  return (
    <>
      <div style={{ display: playing ? 'none' : undefined }}>
        <Home
          library={state.library}
          account={state.account}
          paused={!!playing || settingsOpen}
          onPlay={play}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>
      {playing && (
        <Player
          account={state.account}
          channel={playing}
          channels={state.library.channels}
          onChange={play}
          onClose={() => setPlaying(null)}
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
