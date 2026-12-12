import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Account } from '../lib/storage';
import { normalizeServer } from '../lib/xtream';
import { focusFirst } from '../lib/spatialNav';
import { isHttpsPage, isWebOS } from '../lib/platform';
import { getSettings } from '../lib/storage';

type Mode = 'xtream' | 'm3u';

export function Login({ error, onSubmit }: { error?: string; onSubmit: (a: Account) => void }) {
  const [mode, setMode] = useState<Mode>('xtream');
  const [server, setServer] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [m3u, setM3u] = useState('');
  const root = useRef<HTMLFormElement>(null);

  useEffect(() => focusFirst(root.current), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'xtream') {
      if (!server.trim() || !username.trim() || !password) return;
      onSubmit({ kind: 'xtream', server: normalizeServer(server), username: username.trim(), password });
    } else {
      if (!m3u.trim()) return;
      onSubmit({ kind: 'm3u', url: m3u.trim() });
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
              <input data-nav type="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} onKeyDown={next} />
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
        {error && <p className="error" role="alert">{error}</p>}

        <button className="primary" type="submit" data-nav>Giriş yap</button>
        <button className="link" type="button" data-nav onClick={() => onSubmit({ kind: 'demo' })}>
          Hesap olmadan demo yayınlarla dene
        </button>
        <p className="fineprint">Bilgilerin yalnızca bu cihazda saklanır.</p>
      </form>
    </main>
  );
}
