import { useEffect, useRef, useState } from 'react';
import type { Account } from '../lib/storage';
import { getSettings, saveSettings } from '../lib/storage';
import type { AccountInfo } from '../lib/types';
import { focusFirst } from '../lib/spatialNav';
import { useBack } from '../lib/useBack';
import { isWebOS } from '../lib/platform';

interface Props {
  account: Account;
  info: AccountInfo;
  onClose: () => void;
  onLogout: () => void;
}

export function Settings({ account, info, onClose, onLogout }: Props) {
  const [relay, setRelay] = useState(getSettings().relayUrl);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => focusFirst(root.current), []);
  useBack(onClose);

  const source =
    account.kind === 'demo' ? 'Demo yayınlar' : account.kind === 'xtream' ? account.server : 'M3U bağlantısı';

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" ref={root} data-nav-scope role="dialog" aria-label="Ayarlar" onClick={(e) => e.stopPropagation()}>
        <h2>Ayarlar</h2>

        <section className="group">
          <h3>Hesap</h3>
          <dl className="facts">
            <dt>Kaynak</dt>
            <dd>{source}</dd>
            {info.username && (<><dt>Kullanıcı</dt><dd>{info.username}</dd></>)}
            {info.status && (<><dt>Durum</dt><dd>{info.status === 'Active' ? 'Aktif' : info.status}</dd></>)}
            {info.expiresAt && (<><dt>Bitiş tarihi</dt><dd>{info.expiresAt.toLocaleDateString('tr-TR')}</dd></>)}
            {info.maxConnections != null && (
              <><dt>Bağlantı</dt><dd>{info.activeConnections ?? 0} / {info.maxConnections} cihaz</dd></>
            )}
          </dl>
        </section>

        {!isWebOS && (
          <section className="group">
            <h3>Aktarıcı adresi</h3>
            <p className="muted small">
              Sağlayıcın http:// kullanıyorsa iPhone ve GitHub Pages bağlantıyı engeller. Kendine ait bir https
              aktarıcı adresi girersen istekler onun üzerinden gider. TV uygulamasında buna gerek yoktur.
            </p>
            <label className="field">
              <span>Adres</span>
              <input data-nav type="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                placeholder="https://aktarici.ornek.workers.dev" value={relay}
                onChange={(e) => { setRelay(e.target.value); setSaved(false); }} />
            </label>
            <button className="secondary" data-nav onClick={() => { saveSettings({ relayUrl: relay.trim() }); setSaved(true); }}>
              {saved ? 'Kaydedildi' : 'Kaydet'}
            </button>
          </section>
        )}

        <section className="group">
          <button className="danger" data-nav onClick={onLogout}>Çıkış yap ve bilgileri sil</button>
          <button className="secondary" data-nav data-nav-default onClick={onClose}>Kapat</button>
        </section>
        <p className="fineprint">Personel TV {__APP_VERSION__} – Bilgiler yalnızca bu cihazda saklanır.</p>
      </div>
    </div>
  );
}
