import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { Login } from './screens/Login';
import { Home } from './screens/Home';
import { PlayerHost, type PlayerRequest } from './player/ui/PlayerHost';
import { Settings } from './screens/Settings';
import { CatalogBrowser } from './screens/CatalogBrowser';
import { MovieDetailView, SeriesDetailView, episodePlayable, markLast } from './screens/Detail';
import { HomeScreen } from './screens/HomeScreen';
import { SearchScreen } from './screens/SearchScreen';
import { NavBar, type Section } from './components/SectionTabs';
import { getPrefs } from './lib/prefs';
import { pushRecentChannel } from './lib/library';
import { useBack } from './lib/useBack';
import { hideFromContinue, isFinished, type Progress } from './lib/progress';
import { canRememberCredentials, clearAccount, loadAccount, saveAccount, saveLastChannel, type Account } from './lib/storage';
import { DEMO_ONLY, GATEWAY } from './lib/build';
import { checkVideo, gatewayLogout, isGatewayAccount, VIDEO_CHECK_TEXT, type VideoCheck } from './lib/gateway';
import { credsFromM3uUrl, isShortLink, loadLive, loadM3U, queryString, resolveServer, serverVariants } from './providers/xtream';
import { resolveRedirects } from './lib/net';
import { playableUrl, vodSourceFor } from './lib/source';
import { focusFirst } from './lib/spatialNav';
import { demoLibrary } from './lib/demo';
import type { Channel, LiveLibrary, SeriesItem, VodItem } from './lib/types';

/** A saved account that this build or device may not keep is wiped on start. */
function startupAccount(): Account | null {
  const a = loadAccount();
  if (!a) return null;
  // The gateway "account" holds only placeholders, so it may stay on the phone.
  if (GATEWAY && isGatewayAccount(a)) return a;
  if (a.kind !== 'demo' && (DEMO_ONLY || !canRememberCredentials())) {
    clearAccount();
    return null;
  }
  return a;
}

export async function loadLibrary(a: Account): Promise<LiveLibrary> {
  if (a.kind === 'demo') return demoLibrary;
  if (a.kind === 'xtream') return loadLive(a);
  const creds = a.plain ? null : credsFromM3uUrl(a.url);
  return creds ? loadLive(creds) : loadM3U(a.url);
}

/** Providers sometimes give a tinyurl/bit.ly link as the address: swap it for where it points. */
function m3uUrlFor(a: { server: string; username: string; password: string }) {
  const q = queryString({ username: a.username, password: a.password, type: 'm3u_plus', output: 'ts' });
  return `${a.server}/get.php?${q}`;
}

async function resolveShortLinks(a: Account): Promise<Account> {
  if (a.kind === 'xtream') return { ...a, server: await resolveServer(a.server) };
  if (a.kind === 'm3u' && isShortLink(a.url)) return { ...a, url: await resolveRedirects(a.url) };
  return a;
}

type State =
  | { phase: 'login'; error?: string }
  | { phase: 'loading' }
  | { phase: 'ready'; account: Account; library: LiveLibrary };

type Detail = { type: 'movie'; item: VodItem } | { type: 'series'; item: SeriesItem } | null;

const SECTION_KEY = 'ptv.section.v1';
const SECTIONS: Section[] = ['home', 'live', 'movies', 'series', 'search', 'settings'];

function startSection(): Section {
  const pref = getPrefs().startScreen;
  if (pref === 'home' || pref === 'live') return pref;
  const saved = localStorage.getItem(SECTION_KEY) as Section | null;
  return saved && SECTIONS.indexOf(saved) >= 0 && saved !== 'settings' ? saved : 'home';
}

export function App() {
  const [state, setState] = useState<State>(() => (startupAccount() ? { phase: 'loading' } : { phase: 'login' }));
  const [section, setSectionState] = useState<Section>(startSection);
  const [player, setPlayer] = useState<PlayerRequest | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [notice, setNotice] = useState('');
  const [video, setVideo] = useState<VideoCheck | null>(null);

  const connect = useCallback(async (given: Account, remember: boolean) => {
    setState({ phase: 'loading' });
    try {
      let account = await resolveShortLinks(given);
      let library: LiveLibrary;
      try {
        library = await loadLibrary(account);
      } catch (e) {
        // Some panels answer the M3U list but not the Xtream API (other players then use
        // the list). Try that once before giving up.
        const apiFailed = /\[kod: (JSON|EMPTY)\]|\(404\)/.test((e as Error).message);
        const viaApi = account.kind === 'xtream' || (account.kind === 'm3u' && !account.plain && !!credsFromM3uUrl(account.url));
        if (!apiFailed || !viaApi) throw e;
        // The address may be right but on the other scheme or the usual panel port (8080).
        let found: { account: Account; library: LiveLibrary } | null = null;
        const tried: string[] = [];
        if (account.kind === 'xtream') {
          for (const server of serverVariants(account.server)) {
            const alt: Account = { ...account, server };
            try {
              found = { account: alt, library: await loadLibrary(alt) };
              break;
            } catch (err) {
              // Keep a short trace (status or code) of what the other addresses answered.
              const c = /\[kod: [^\]]+\]|\(\d{3}\)/.exec((err as Error).message);
              if (c) tried.push(server.replace(/^(https?):\/\/[^:/]+/, '$1') + ' ' + c[0]);
            }
          }
        }
        if (found) {
          if (!found.library.channels.length) throw new Error('Bu hesapta canlı kanal bulunamadı');
          if (remember && canRememberCredentials()) saveAccount(found.account);
          setState({ phase: 'ready', account: found.account, library: found.library });
          return;
        }
        const list: Account = { kind: 'm3u', plain: true, url: account.kind === 'xtream' ? m3uUrlFor(account) : (account as { url: string }).url };
        try {
          library = await loadLibrary(list);
        } catch {
          if (tried.length) (e as Error).message += ' · ' + tried.join(' · ');
          throw e;
        }
        account = list;
      }
      if (!library.channels.length) throw new Error('Bu hesapta canlı kanal bulunamadı');
      if (remember && (account.kind === 'demo' || canRememberCredentials() || (GATEWAY && isGatewayAccount(account)))) saveAccount(account);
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
    pushRecentChannel(c.id);
    setPlayer({ kind: 'live', channel: c });
  }, []);

  const onPlayerRequest = useCallback((r: PlayerRequest) => {
    if (r.kind === 'live') {
      saveLastChannel(r.channel.id);
      pushRecentChannel(r.channel.id);
    }
    setPlayer(r);
  }, []);

  // "Continue watching" on the home screen. Episodes reopen with their whole
  // series as the queue, so "next episode" keeps working.
  const resume = useCallback(
    async (p: Progress) => {
      const url = playableUrl(source, p.item);
      if (!url) {
        setNotice('Bu içerik bu hesapta açılamıyor.');
        return;
      }
      const item = { ...p.item, url };
      if (item.kind === 'episode' && item.seriesId != null && source) {
        try {
          const s = { id: 'series:' + item.seriesId, seriesId: item.seriesId, name: item.title, poster: item.poster, categoryId: '' };
          const d = await source.seriesDetail(s);
          const queue = markLast(d.seasons.flatMap((x) => x.episodes.map((e) => episodePlayable(source, s, e))));
          const index = queue.findIndex((q) => q.key === item.key);
          if (index >= 0) {
            const next = isFinished(p) ? index + 1 : index;
            if (next < queue.length) setPlayer({ kind: 'vod', queue, index: next });
            else {
              hideFromContinue(p.key);
              setNotice('Bu dizinin yeni bölümü yok.');
            }
            return;
          }
        } catch {
          /* fall back to the single episode */
        }
      }
      setPlayer({ kind: 'vod', queue: [item], index: 0 });
    },
    [source],
  );

  // Gateway build: tell the user once if the provider cannot serve video over https.
  const readyNow = state.phase === 'ready';
  useEffect(() => {
    if (GATEWAY && readyNow) void checkVideo().then(setVideo);
  }, [readyNow]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(''), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const openItem = useCallback((kind: 'movie' | 'series', item: VodItem | SeriesItem) => {
    setDetail(kind === 'movie' ? { type: 'movie', item: item as VodItem } : { type: 'series', item: item as SeriesItem });
  }, []);

  // Back on the remote from any section goes to the home screen first.
  useBack(() => setSection('home'), state.phase === 'ready' && section !== 'home' && !player && !detail);

  const logout = useCallback(() => {
    if (GATEWAY) void gatewayLogout();
    clearAccount();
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

  const overlay = !!player || !!detail;
  const covered = !!player;
  const ready = state;

  let screen: ReactElement;
  switch (section) {
    case 'home':
      screen = (
        <HomeScreen library={ready.library} source={source} account={ready.account} paused={overlay}
          onPlayChannel={playLive} onResume={resume} onOpen={openItem} onSection={setSection} />
      );
      break;
    case 'live':
      screen = <Home library={ready.library} account={ready.account} paused={overlay} onPlay={playLive} />;
      break;
    case 'movies':
    case 'series':
      screen = (
        <CatalogBrowser key={section} kind={section} source={source} account={ready.account} paused={overlay}
          onOpen={(item) => openItem(section === 'movies' ? 'movie' : 'series', item)} />
      );
      break;
    case 'search':
      screen = <SearchScreen library={ready.library} source={source} onPlayChannel={playLive} onOpen={openItem} />;
      break;
    default:
      screen = <Settings account={ready.account} info={ready.library.info} onLogout={logout} />;
  }

  return (
    <>
      <div className="app-shell" style={{ display: covered || detail ? 'none' : undefined }}>
        <NavBar value={section} onChange={setSection} clock={!player} />
        <main className={'app-main section-' + section}>
          {video && video !== 'ok' && video !== 'unknown' && section === 'home' && (
            <p className="note gateway-note" role="status">{VIDEO_CHECK_TEXT[video]}. Kanal ve film listeleri çalışır; çözüm için rehberdeki "Video açılmıyorsa" bölümüne bak.</p>
          )}
          {screen}
        </main>
        {notice && <div className="toast" role="status">{notice}</div>}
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
    </>
  );
}
