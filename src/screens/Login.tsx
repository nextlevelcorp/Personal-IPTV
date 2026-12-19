import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Account } from '../lib/storage';
import { normalizeServer } from '../providers/xtream';
import { focusFirst } from '../lib/spatialNav';
import { diagnose } from '../lib/net';
import { isHttpsPage, isWebOS } from '../lib/platform';
import { canRememberCredentials, clearLoginDraft, getSettings, loadLoginDraft, saveLoginDraft } from '../lib/storage';
import { DEMO_ONLY, GATEWAY } from '../lib/build';
import { gatewayAccount, gatewayLogin } from '../lib/gateway';

type Mode = 'xtream' | 'm3u';

// What was typed last time, kept in memory only (never stored), so a failed
// login does not make the user type everything again with the TV remote.
let draft = { mode: 'xtream' as Mode, server: '', username: '', password: '', m3u: '', remember: false };

export function Login({ error, onSubmit }: { error?: string; onSubmit: (a: Account, remember: boolean) => void }) {
  const saved = loadLoginDraft();
  const start = error ? draft : saved ? { ...saved, remember: true } : { ...draft, password: '', m3u: '', server: '', username: '' };
  const [mode, setMode] = useState<Mode>(start.mode);
  const [server, setServer] = useState(start.server);
  const [username, setUsername] = useState(start.username);
  const [password, setPassword] = useState(start.password);
  const [m3u, setM3u] = useState(start.m3u);
  const [remember, setRemember] = useState(start.remember);
  const [showPass, setShowPass] = useState(false);
  const [diag, setDiag] = useState('');
  const [diagBusy, setDiagBusy] = useState(false);
  const runDiag = async () => {
    if (diagBusy || !server.trim() || !username.trim() || !password.trim()) return;
    setDiagBusy(true);
    setDiag('Tanılama yapılıyor…');
    const base = normalizeServer(server);
    const q = 'username=' + encodeURIComponent(username.trim()) + '&password=' + encodeURIComponent(password.trim());
    try {
      setDiag(await diagnose(base + '/player_api.php?' + q, [username.trim(), password.trim()]));
    } catch (e) {
      setDiag('Tanılama yapılamadı: ' + (e as Error).message);
    } finally {
      setDiagBusy(false);
    }
  };
  const rememberable = canRememberCredentials();
  const root = useRef<HTMLFormElement>(null);

  useEffect(() => focusFirst(root.current), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    draft = { mode, server, username, password, m3u, remember };
    if (remember) saveLoginDraft({ mode, server, username, password, m3u });
    else clearLoginDraft();
    if (mode === 'xtream') {
      // The TV keyboard can leave a space at either end; provider passwords never have one there.
      if (!server.trim() || !username.trim() || !password.trim()) return;
      onSubmit({ kind: 'xtream', server: normalizeServer(server), username: username.trim(), password: password.trim() }, remember);
    } else {
      if (!m3u.trim()) return;
      onSubmit({ kind: 'm3u', url: m3u.trim() }, remember);
    }
  };

  const target = mode === 'xtream' ? server : m3u;
  const mixed = !isWebOS && isHttpsPage && /^\s*(http:\/\/|[^:]+:\d+)/i.test(target) && !getSettings().relayUrl;

  // Enter on a text field jumps to the next field, like the TV keyboard's "Next".
  const next = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const fields = Array.from(root.current?.querySelectorAll<HTMLInputElement>('input') || []);
    const i = fields.indexOf(e.currentTarget);
    if (i >= 0 && i < fields.length - 1) {
      e.preventDefault();
      fields[i + 1].focus();
    }
  };

  if (GATEWAY) return <GatewayLogin error={error} onSubmit={onSubmit} />;

  if (DEMO_ONLY) {
    return (
      <main className="login">
        <div className="login-card" ref={root as unknown as React.RefObject<HTMLDivElement>} data-nav-scope>
          <img className="login-icon" src="./largeIcon.png" alt="" width={72} height={72} />
          <h1>Personal TV</h1>
          <p className="muted">Bu sayfa yalnızca deneme içindir ve açık lisanslı test yayınlarını oynatır.</p>
          <button className="primary" type="button" data-nav data-nav-default onClick={() => onSubmit({ kind: 'demo' }, true)}>
            Demo yayınlarla dene
          </button>
          <p className="fineprint">
            Güvenlik için IPTV hesabıyla giriş bu sayfada kapalıdır. Kendi hesabınla TV uygulamasında giriş yap.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="login">
      <form className="login-card" ref={root} onSubmit={submit} data-nav-scope noValidate>
        <img className="login-icon" src="./largeIcon.png" alt="" width={72} height={72} />
        <h1>Personal TV</h1>
        <p className="muted">IPTV sağlayıcının verdiği bilgilerle giriş yap.</p>

        <div className="segmented" role="tablist">
          <button type="button" data-nav role="tab" aria-selected={mode === 'xtream'} onClick={() => setMode('xtream')}>
            Xtream Codes
          </button>
          <button type="button" data-nav role="tab" aria-selected={mode === 'm3u'} onClick={() => setMode('m3u')}>
            M3U bağlantısı
          </button>
        </div>

        {mode === 'xtream' ? (
          <>
            <label className="field">
              <span>Sunucu adresi</span>
              <input data-nav data-nav-default type="url" inputMode="url" autoCapitalize="off" autoCorrect="off"
                spellCheck={false} placeholder="http://sunucu.ornek.com:8080" value={server}
                onChange={(e) => setServer(e.target.value)} onKeyDown={next} />
            </label>
            <label className="field">
              <span>Kullanıcı adı</span>
              <input data-nav type="text" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} onKeyDown={next} />
            </label>
            <label className="field">
              <span>Şifre</span>
              <input data-nav type={showPass ? 'text' : 'password'} autoComplete="current-password" value={password}
                autoCapitalize="off" autoCorrect="off" spellCheck={false}
                onChange={(e) => setPassword(e.target.value)} onKeyDown={next} />
            </label>
            <label className="check-row">
              <input data-nav type="checkbox" name="show-password" checked={showPass} onChange={(e) => setShowPass(e.target.checked)} />
              <span>Şifreyi göster</span>
            </label>
          </>
        ) : (
          <label className="field">
            <span>M3U liste bağlantısı</span>
            <input data-nav data-nav-default type="url" inputMode="url" autoCapitalize="off" autoCorrect="off"
              spellCheck={false} placeholder="http://sunucu.ornek.com/get.php?username=…" value={m3u}
              onChange={(e) => setM3u(e.target.value)} />
          </label>
        )}

        {mixed && (
          <p className="note">
            Bu adres http:// ile başlıyor. TV uygulamasında sorunsuz çalışır, ama bu sayfa https:// olduğu için
            tarayıcı bağlantıyı engelleyebilir. Telefonda kullanmak için Ayarlar'daki aktarıcı adresi gerekir.
          </p>
        )}
        {rememberable && (
          <label className="check-row">
            <input data-nav type="checkbox" name="remember" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Bu cihazda hatırla</span>
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {error && isWebOS && mode === 'xtream' && (
          <button className="link" type="button" data-nav onClick={runDiag} disabled={diagBusy}>
            Tanılama (sunucuya 2 istek gönderir)
          </button>
        )}
        {diag && <pre className="diag">{diag}</pre>}

        <button className="primary" type="submit" data-nav>Giriş yap</button>
        <button className="link" type="button" data-nav onClick={() => onSubmit({ kind: 'demo' }, true)}>
          Hesap olmadan demo yayınlarla dene
        </button>
        <p className="fineprint">
          {rememberable
            ? 'Bilgilerin sadece kutuyu işaretlersen ve sadece bu TV\'de saklanır. Ayarlar\'dan "Çıkış yap" hepsini siler.'
            : 'Bilgilerin bu cihaza kaydedilmez; uygulamayı kapatınca silinir.'}
        </p>
        <p className="fineprint">Sürüm {__APP_VERSION__}</p>
      </form>
    </main>
  );
}

/** Gateway build: one access password; the provider account stays in the Worker. */
function GatewayLogin({ error, onSubmit }: { error?: string; onSubmit: (a: Account, remember: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const root = useRef<HTMLFormElement>(null);
  useEffect(() => focusFirst(root.current), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setFailure('');
    try {
      await gatewayLogin(password);
      setPassword('');
      onSubmit(gatewayAccount(), true);
    } catch (err) {
      setFailure((err as Error).message);
      setBusy(false);
    }
  };

  const shown = failure || error;
  return (
    <main className="login">
      <form className="login-card" ref={root} onSubmit={submit} data-nav-scope noValidate>
        <img className="login-icon" src="./largeIcon.png" alt="" width={72} height={72} />
        <h1>Personal TV</h1>
        <p className="muted">Aktarıcın için belirlediğin erişim şifresini gir.</p>
        <label className="field">
          <span>Erişim şifresi</span>
          <input data-nav data-nav-default type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
        {shown && <p className="error" role="alert">{shown}</p>}
        <button className="primary" type="submit" data-nav disabled={busy}>{busy ? 'Giriş yapılıyor' : 'Giriş yap'}</button>
        <p className="fineprint">
          IPTV hesap bilgilerin bu telefonda değil, yalnızca senin Cloudflare aktarıcında şifreli olarak durur.
          Bu cihaz 30 gün açık kalır; Ayarlar'dan "Çıkış yap" ile hemen kapanır.
        </p>
      </form>
    </main>
  );
}
