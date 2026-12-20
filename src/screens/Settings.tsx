import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Account } from '../lib/storage';
import { getSettings, loadAccount, saveSettings } from '../lib/storage';
import type { AccountInfo } from '../lib/types';
import { isWebOS } from '../lib/platform';
import { maskHost, maskName } from '../lib/url';
import { setPrefs, usePrefs, type Prefs } from '../lib/prefs';
import { checkPin, lock, pinFailMessage, removePin, setPin, unlock, useParental } from '../lib/parental';
import { clearFavourites, clearRecent, useLibrary } from '../lib/library';
import { clearAllProgress, continueWatching } from '../lib/progress';
import { PinDialog } from '../components/PinDialog';
import { DEMO_ONLY, GATEWAY } from '../lib/build';
import { checkVideo, VIDEO_CHECK_TEXT, type VideoCheck } from '../lib/gateway';

// Full settings page (a section of the main menu). Account details are masked
// and only shown in full for a few seconds on request (docs/SECURITY.md).

interface Props {
  account: Account;
  info: AccountInfo;
  onLogout: () => void;
}

const REVEAL_MS = 10000;

export function Settings({ account, info, onLogout }: Props) {
  const prefs = usePrefs();
  const parental = useParental();
  const lib = useLibrary();
  const [reveal, setReveal] = useState(false);
  const [pinFlow, setPinFlow] = useState<null | 'set' | 'confirm' | 'remove' | 'unlock'>(null);
  const firstPin = useRef('');
  const [historyCount, setHistoryCount] = useState(() => continueWatching(500).length);

  useEffect(() => {
    if (!reveal) return;
    const t = window.setTimeout(() => setReveal(false), REVEAL_MS);
    return () => window.clearTimeout(t);
  }, [reveal]);

  const [video, setVideo] = useState<VideoCheck | null>(null);
  useEffect(() => {
    if (GATEWAY) void checkVideo().then(setVideo);
  }, []);

  const remembered = account.kind !== 'demo' && !!loadAccount();
  const xt = account.kind === 'xtream' && !GATEWAY ? account : null;
  const sourceText = GATEWAY
    ? 'Kendi Cloudflare aktarıcın'
    : account.kind === 'demo' ? 'Demo yayınlar' : xt ? (reveal ? xt.server : maskHost(xt.server)) : 'M3U bağlantısı';
  const user = GATEWAY ? undefined : info.username || xt?.username;

  return (
    <div className="settings-page">
      <div className="settings-inner">
        <h1 className="page-title">Ayarlar</h1>

        <Group title="Hesap">
          <Row label="Kaynak" value={sourceText} />
          {user && <Row label="Kullanıcı" value={reveal ? user : maskName(user)} />}
          {info.status && <Row label="Durum" value={info.status === 'Active' ? 'Aktif' : info.status} />}
          {info.expiresAt && <Row label="Abonelik bitişi" value={info.expiresAt.toLocaleDateString('tr-TR')} />}
          {info.maxConnections != null && (
            <Row label="Bağlantı" value={`${info.activeConnections ?? 0} / ${info.maxConnections} cihaz`} />
          )}
          {GATEWAY && <Row label="Video" wrap value={video ? VIDEO_CHECK_TEXT[video] : 'Kontrol ediliyor'} />}
          {account.kind !== 'demo' && !GATEWAY && (
            <Row label="Bu cihazda kayıtlı" value={remembered ? 'Evet' : 'Hayır, uygulama kapanınca silinir'} />
          )}
          {xt && (
            <ButtonRow onClick={() => setReveal((r) => !r)}>
              {reveal ? 'Bilgileri gizle' : 'Bilgileri 10 saniye göster'}
            </ButtonRow>
          )}
        </Group>

        <Group title="Oynatma">
          <Toggle label="Sonraki bölümü otomatik oynat" on={prefs.autoplayNext} onChange={(v) => setPrefs({ autoplayNext: v })} />
          <Choice<number>
            label="Sarma aralığı"
            value={prefs.seekInterval}
            options={[5, 10, 15, 30].map((n) => ({ value: n, label: n + ' sn' }))}
            onChange={(v) => setPrefs({ seekInterval: v })}
          />
          <Choice<Prefs['startScreen']>
            label="Açılış ekranı"
            value={prefs.startScreen}
            options={[
              { value: 'home', label: 'Ana Sayfa' },
              { value: 'live', label: 'Canlı TV' },
              { value: 'last', label: 'Son kaldığım yer' },
            ]}
            onChange={(v) => setPrefs({ startScreen: v })}
          />
        </Group>

        <Group title="Ebeveyn kilidi" note="Adında +18, XXX, adult gibi ifadeler geçen kategoriler PIN girilmeden açılmaz. Uygulama her açıldığında kilit yeniden devreye girer.">
          {!parental.hasPin ? (
            <ButtonRow onClick={() => setPinFlow('set')}>PIN belirle ve kilidi aç</ButtonRow>
          ) : (
            <>
              <Row label="Durum" value={parental.unlocked ? 'Bu oturumda açık' : 'Kilitli'} />
              {parental.unlocked ? (
                <ButtonRow onClick={() => lock()}>Şimdi kilitle</ButtonRow>
              ) : (
                <ButtonRow onClick={() => setPinFlow('unlock')}>Bu oturum için kilidi aç</ButtonRow>
              )}
              <ButtonRow onClick={() => setPinFlow('set')}>PIN'i değiştir</ButtonRow>
              <ButtonRow danger onClick={() => setPinFlow('remove')}>Ebeveyn kilidini kaldır</ButtonRow>
            </>
          )}
        </Group>

        <Group title="Geçmiş ve favoriler" note="Bunlar yalnızca bu cihazda tutulur.">
          <ConfirmRow
            label={`İzleme geçmişini temizle${historyCount ? ` (${historyCount})` : ''}`}
            disabled={!historyCount}
            onConfirm={() => { clearAllProgress(); setHistoryCount(0); }}
          />
          <ConfirmRow label={`Son izlenen kanalları temizle${lib.recent.length ? ` (${lib.recent.length})` : ''}`}
            disabled={!lib.recent.length} onConfirm={clearRecent} />
          <ConfirmRow label={`Favorileri temizle${lib.channels.length + lib.items.length ? ` (${lib.channels.length + lib.items.length})` : ''}`}
            disabled={!lib.channels.length && !lib.items.length} onConfirm={clearFavourites} />
        </Group>

        {!isWebOS && !DEMO_ONLY && !GATEWAY && <RelayGroup />}

        <Group title="Hakkında">
          <Row label="Sürüm" value={'Personal TV ' + __APP_VERSION__} />
          <Row label="Gizlilik" value="Reklam, izleme ve analiz yok" />
          <Row label="İzinler" value="Mikrofon, kamera ve konum kullanılmaz" />
        </Group>

        <Group>
          <ConfirmRow label={account.kind === 'demo' ? 'Demo modundan çık' : 'Çıkış yap ve giriş bilgilerini sil'} danger onConfirm={onLogout} />
        </Group>
      </div>

      {pinFlow === 'set' && (
        <PinDialog
          title="Yeni PIN"
          hint="4 haneli bir PIN seç."
          onSubmit={(p) => { firstPin.current = p; setPinFlow('confirm'); }}
          onCancel={() => setPinFlow(null)}
        />
      )}
      {pinFlow === 'confirm' && (
        <PinDialog
          title="PIN'i tekrar gir"
          onSubmit={(p) => {
            if (p !== firstPin.current) {
              setPinFlow('set');
              return 'PIN\'ler aynı değil, baştan dene';
            }
            setPin(p);
            setPinFlow(null);
          }}
          onCancel={() => setPinFlow(null)}
        />
      )}
      {(pinFlow === 'remove' || pinFlow === 'unlock') && (
        <PinDialog
          title={pinFlow === 'remove' ? 'Kilidi kaldırmak için PIN' : 'Kilidi açmak için PIN'}
          onSubmit={(p) => {
            if (!checkPin(p)) return pinFailMessage();
            if (pinFlow === 'remove') removePin();
            else unlock(p);
            setPinFlow(null);
          }}
          onCancel={() => setPinFlow(null)}
        />
      )}
    </div>
  );
}

function RelayGroup() {
  const [relay, setRelay] = useState(getSettings().relayUrl);
  const [saved, setSaved] = useState(false);
  return (
    <Group title="Aktarıcı adresi" note="Sağlayıcın http:// kullanıyorsa iPhone bağlantıyı engeller. Kendine ait bir https aktarıcı adresi girersen istekler onun üzerinden gider. TV uygulamasında buna gerek yoktur.">
      <label className="field settings-field">
        <span>Adres</span>
        <input data-nav type="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          placeholder="https://aktarici.ornek.workers.dev" value={relay}
          onChange={(e) => { setRelay(e.target.value); setSaved(false); }} />
      </label>
      <ButtonRow onClick={() => { saveSettings({ relayUrl: relay.trim() }); setSaved(true); }}>
        {saved ? 'Kaydedildi' : 'Kaydet'}
      </ButtonRow>
    </Group>
  );
}

function Group({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      {title && <h3>{title}</h3>}
      <div className="settings-card">{children}</div>
      {note && <p className="settings-note">{note}</p>}
    </section>
  );
}

function Row({ label, value, wrap }: { label: string; value: string; wrap?: boolean }) {
  return (
    <div className="settings-row">
      <span className="settings-label">{label}</span>
      <span className={'settings-value' + (wrap ? ' wrap' : '')}>{value}</span>
    </div>
  );
}

function ButtonRow({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button className={'settings-row settings-button' + (danger ? ' danger-text' : '')} data-nav onClick={onClick}>
      {children}
    </button>
  );
}

/** Destructive actions ask once more on the same button. */
function ConfirmRow({ label, onConfirm, danger, disabled }: { label: string; onConfirm: () => void; danger?: boolean; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={'settings-row settings-button' + (danger || armed ? ' danger-text' : '')}
      data-nav
      disabled={disabled}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? 'Emin misin? Onaylamak için tekrar bas' : label}
    </button>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="settings-row settings-button" data-nav role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span className="settings-label">{label}</span>
      <span className={'switch' + (on ? ' on' : '')} aria-hidden><span /></span>
    </button>
  );
}

function Choice<T extends string | number>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="settings-row settings-choice">
      <span className="settings-label">{label}</span>
      <div className="choice" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.value)} data-nav role="radio" aria-checked={o.value === value}
            className={o.value === value ? 'selected' : undefined} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
