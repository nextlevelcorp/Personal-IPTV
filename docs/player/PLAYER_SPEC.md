# Media Player Experience — Tasarım Spesifikasyonu

Hedef: YouTube kadar kolay, Apple TV kadar sade bir oynatıcı. Üç ayrı ekran vardır:
**A. Canlı TV**, **B. VOD (film / dizi)**, **C. Arşiv (catch-up)**. Hepsi aynı oynatma
motorunu kullanır; değişen sadece kontrol düzeni ve davranıştır.

Bağlı belgeler: `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` (ADR-004), `docs/SECURITY.md`,
`.claude/skills/media-player-experience`, `.claude/skills/media-player-ux`.

---

## 0. Ortak kurallar

### 0.1 Mimari

```
UI (React)                      Oynatma motoru (React'ten bağımsız)
────────────────────────        ─────────────────────────────────────────
LivePlayerView                  PlayerController  ← tek durum makinesi
VodPlayerView      ── komut ──▶   │  session token (eski olayları eler)
CatchupPlayerView  ◀─ durum ───   │  hata kurtarma, uyku zamanlayıcısı, istatistik
  + ortak paneller                ▼
                                PlaybackAdapter (arayüz)
                                  ├─ WebOSAdapter   (LG, yerel <video>, mediaOption)
                                  ├─ SafariAdapter  (iPhone, yerel HLS)
                                  └─ HlsJsAdapter   (masaüstü tarayıcı, MSE)
```

- UI motoru sadece `PlayerController` üzerinden kullanır; `<video>` öğesine dokunmaz.
- Adapter platforma göre **çalışma anında** seçilir (`selectAdapter()`), derleme anında değil.
- Tek `<video>` öğesi tüm oturum boyunca yeniden kullanılır (webOS'ta tek donanım hattı var).

### 0.2 Kabiliyet (capability) modeli

Kontroller yalnızca `capabilities` içinde `true` olan özellikler için çizilir.

| Kabiliyet | Nasıl tespit edilir |
| --- | --- |
| `seek` | `duration` sonlu **ve** `seekable` aralığı var |
| `liveDvr` | Canlıda `seekable` aralığı 60 sn'den uzun |
| `playbackRate` | VOD/arşivde `playbackRate` ayarlanıp geri okunabiliyor (canlıda hiç gösterilmez) |
| `subtitleTracks` | Yükleme sonrası en az 1 altyazı izi bulundu |
| `audioTracks` | Yükleme sonrası en az 2 ses izi bulundu (`audioTracks` API'si veya hls.js) |
| `pictureInPicture` | `document.pictureInPictureEnabled` veya `webkitSupportsPresentationMode` (TV'de yok) |
| `fullscreen` | Dokunmatik cihazda `requestFullscreen` / `webkitEnterFullscreen` (TV zaten tam ekran) |
| `bufferProfiles` | Yalnızca hls.js (masaüstü); yerel oynatıcılarda tampon ayarlanamaz |
| `stats.*` | Her alan ayrı: çözünürlük, fps, bit hızı, codec, düşen kare, tampon. Okunamayan alan panelde gösterilmez |
| `catchup` | Sağlayıcı kanalı arşivli bildiriyor (`tv_archive=1`) **ve** EPG kaydında `has_archive=1` |

### 0.3 Durum makinesi

```
idle → loading → playing ⇄ paused
          │         │  ▲
          │         ▼  │
          │      buffering ──(8 sn ilerleme yok)──▶ recovering ──▶ playing
          │         │                                   │
          ▼         ▼                                   ▼ (3 deneme başarısız)
        error ◀── seeking                              error
                    playing ──(son)──▶ ended
```

- Her `load()` yeni bir **session token** üretir. Eski kanala ait gecikmiş olaylar
  (error, playing, timeupdate) token uyuşmazsa yok sayılır.
- `recovering`: en fazla 3 deneme, sabit kısa beklemeler (0,5 sn / 1,5 sn / 3 sn).
  Canlıda kaynak canlı uca yeniden yüklenir; VOD/arşivde son konumdan devam edilir.
- `offline`: `navigator.onLine=false` olunca kurtarma bekler, bağlantı gelince devam eder.

### 0.4 Görsel dil

- Video her zaman tam ekran ve siyah zemin üzerinde. Kontroller alttan yarı saydam
  gradyan üstünde, beyaz metin. Uygulamanın geri kalanı açık temadadır.
- Animasyon yalnızca `opacity` ve `transform`, en fazla 200 ms. Bulanıklık (blur) TV'de kullanılmaz.
- Kontroller 4 sn hareketsizlikte gizlenir; duraklatılmışken, menü açıkken veya hata varken gizlenmez.
- TV güvenli alanı: yanlarda 90 px, üst/alt 60 px (1920×1080). TV'de hiçbir metin 20 px'ten küçük değil.
- iPhone: tüm dokunma hedefleri en az 44×44 pt, `safe-area-inset` kullanılır.

### 0.5 Ortak paneller

| Panel | İçerik | Açılış |
| --- | --- | --- |
| **Ayarlar menüsü** | Hız (VOD/arşiv), Altyazı, Ses, Uyku zamanlayıcısı, Tampon profili (destekliyse), Teknik bilgi | TV: kontrol çubuğundaki ⚙ / Mavi tuş. iPhone: ⚙ |
| **Teknik bilgi** | Çözünürlük, fps, bit hızı, codec, kapsayıcı, tampon (sn), düşen kare, adapter adı, bağlantı türü. URL ve kimlik bilgisi **asla** gösterilmez | TV: Sarı tuş. iPhone: ayarlar menüsünden |
| **Uyku zamanlayıcısı** | Kapalı / 15 / 30 / 60 / 90 dk / Program bitince (canlı) / Bölüm bitince (VOD) | Ayarlar menüsü. Bitimine 60 sn kala "Uyumaya devam?" kartı; işlem yapılmazsa oynatma durur ve uygulama ana ekrana döner |

---

## A. Canlı TV

### A.1 Görsel yerleşim (TV, 1920×1080)

```
┌──────────────────────────────────────────────────────────────────────┐
│ [CANLI]                                         ⏾ 23 dk   21:42       │  ← üst şerit (rozetler)
│                                                                      │
│                          (video)                                     │
│                                                                      │
│ ─────────────────────────────────────────────────────────────────── │
│  12   TRT 1   HD                                                     │
│       20:00–21:30  Akşam Haberleri                   ━━━━━━━━━━░░░░  │  ← EPG ilerlemesi
│       Sonra 21:30  Dizi Adı                                          │
│  [⏮ Önceki] [ ⏯ ] [Sonraki ⏭]  [Yayın akışı] [⚙]                     │  ← kontrol çubuğu
└──────────────────────────────────────────────────────────────────────┘
```

- **Kanal kimliği** (numara, ad, logo) kanal değişiminde 3 sn kendiliğinden görünür.
- `liveDvr` varsa timeline görünür: canlı uç sağda, geride kalınca "CANLI" rozeti gri olur
  ve "Canlıya dön" düğmesi çıkar. Yoksa timeline yerine EPG ilerleme çubuğu durur.
- **Mini EPG** (sağ panel, video küçülmez, panel videonun üstünde): seçili kanalın bugünkü
  programları; arşivi olan geçmiş programlarda ↺ işareti. Alt satırda komşu kanallar
  (önceki/sonraki 2 kanal) ve şu an oynayan program.

### A.2 Kontrol paneli

| Kontrol | Gösterilme koşulu |
| --- | --- |
| Önceki / sonraki kanal | Her zaman |
| Oynat/duraklat | `liveDvr` varsa duraklatma; yoksa "durdur/başlat" (kaynağı keser, devamında canlıya döner) |
| Canlıya dön | `liveDvr` ve canlı uçtan > 10 sn geride |
| Yayın akışı (mini EPG) | Kanalın EPG verisi varsa |
| Arşivden izle | Seçili geçmiş programda `catchup` varsa (C ekranını açar) |
| Altyazı / Ses | İlgili kabiliyet varsa |
| Hız | **Gösterilmez** (canlıda hız yok) |

### A.3 Kumanda tuş haritası

| Tuş | Kontroller gizliyken | Kontroller açıkken |
| --- | --- | --- |
| ▲ / ▼ veya CH+ / CH− | Önceki / sonraki kanal (anında) | Odak gezinmesi (CH+/− yine kanal değiştirir) |
| ◀ / ▶ | Mini EPG'yi açar | Odak gezinmesi |
| OK | Kontrolleri ve kanal bilgisini açar | Odaktaki düğme |
| 0–9 | Kanal numarası girişi (1,5 sn bekler, sonra geçer); ekranda büyük numara gösterilir | Aynı |
| ⏯ / ⏸ / ▶ | Oynat/duraklat (kabiliyete göre) | Aynı |
| Geri | Kanal listesine döner | Kontrolleri / paneli kapatır |
| 0 (tek başına, 1,5 sn içinde başka rakam yoksa) | Bir önceki izlenen kanala döner | Aynı |
| Kırmızı | Favori ekle/çıkar (3. adımda) | Aynı |
| Yeşil | Mini EPG | Aynı |
| Sarı | Teknik bilgi | Aynı |
| Mavi | Ayarlar menüsü | Aynı |

### A.4 iPhone dokunmatik etkileşimleri

- Tek dokunuş: kontrolleri aç/kapat.
- Dikey kaydırma (videonun üzerinde, ≥ 60 pt): önceki/sonraki kanal. Yanlışlıkla tetiklenmemesi
  için yatay sapma 30 pt'den fazlaysa yok sayılır.
- Yatay kaydırma: **yok** (canlıda sarma beklentisi yaratmamak için). `liveDvr` varsa timeline sürüklenir.
- Alt panelde "Yayın akışı" düğmesi mini EPG'yi alt sayfa (bottom sheet) olarak açar.
- Çift dokunma: tam ekran (`fullscreen` kabiliyeti varsa).

### A.5 Durum davranışları

| Durum | Ekranda |
| --- | --- |
| loading | Kanal kimliği + ince ilerleme göstergesi; önceki kanalın son karesi gösterilmez (siyah) |
| buffering | 600 ms'den uzun sürerse ortada küçük gösterge |
| recovering | "Bağlantı yeniden kuruluyor (2/3)" — kanal değiştirme hâlâ çalışır |
| paused | Kontroller açık kalır; `liveDvr` yoksa "Canlı yayın durduruldu" |
| offline | "İnternet bağlantısı yok. Bağlantı gelince yayın sürecek." |
| error | Bkz. A.6 |

### A.6 Hata ve yükleme durumları

| Hata | Mesaj | Aksiyon |
| --- | --- | --- |
| Yayına bağlanılamadı (ağ) | "Bu kanala şu an bağlanılamıyor." | [Tekrar dene] [Sonraki kanal] |
| Desteklenmeyen biçim | "Bu yayın biçimi bu cihazda oynatılamıyor." | [Sonraki kanal] |
| Yetki (401/403) | "Sağlayıcı bu yayına izin vermedi. Abonelik veya bağlantı sınırını kontrol et." | [Hesap bilgisi] |
| Zaman aşımı (15 sn ilk kare yok) | "Yayın yanıt vermiyor." | [Tekrar dene] [Sonraki kanal] |

Kanal değiştirilince hata kartı hemen kaybolur; ▲/▼ hata ekranında da çalışır.

### A.7 Hızlı kanal geçişi

- Aynı `<video>` öğesine yeni kaynak atanır; eski kaynak `removeAttribute('src') + load()` ile bırakılır.
- Kanal tuşuna art arda basılırsa yükleme 250 ms ertelenir (debounce); ekranda kanal kimliği hemen değişir.
- Yeni kanalın EPG'si önbellekten gelir; yoksa arka planda istenir, oynatmayı bekletmez.
- Tampon profilleri (yalnızca hls.js): **Hızlı geçiş** (maxBuffer 10 sn), **Dengeli** (30 sn, varsayılan),
  **Kararlı** (60 sn). Yerel oynatıcılarda bu ayar gösterilmez.

---

## B. VOD (film / dizi)

### B.1 Görsel yerleşim

```
┌──────────────────────────────────────────────────────────────────────┐
│ ‹  Film Adı                                              ⏾ 23 dk     │
│    1. Sezon 3. Bölüm – Bölüm adı                                     │
│                                                                      │
│                    (video)          [ +10 sn ]                       │
│                                                                      │
│  0:42:10  ━━━━━━━━━━━━━━━●░░░░░░░░░░░░░░░░░░░░░░░░░░░░  -1:12:44    │
│  [⟲10] [ ⏯ ] [10⟳]                    [Hız 1x] [Altyazı] [Ses] [⏭] [⚙] │
└──────────────────────────────────────────────────────────────────────┘
```

### B.2 Kontrol paneli

| Kontrol | Gösterilme koşulu |
| --- | --- |
| ⟲10 / 10⟳, timeline | `seek` |
| Hız (0.5–2x) | `playbackRate` |
| Altyazı | `subtitleTracks` |
| Ses | `audioTracks` (≥ 2 iz) |
| Sonraki bölüm | Dizi ve sonraki bölüm varsa |
| Resim içinde resim | `pictureInPicture` (yalnızca iPhone/masaüstü) |

### B.3 Akıllı timeline ve sarma

- Geçen süre solda, kalan süre sağda (`-1:12:44`). Tamponlanmış kısım açık gri.
- Kumandada ◀/▶ ardışık basışlarda **hızlanan** sarma: ilk 3 basış 10 sn, sonra 30 sn, sonra 60 sn.
  Basışlar 600 ms içinde birikir ve tek seferde uygulanır (her basışta ağ isteği yapılmaz);
  ekranda hedef zaman ve fark gösterilir ("+1:30").
- Sarma aralığı ayarlardan değişebilir: 5 / 10 / 15 / 30 sn.
- Önizleme küçük resmi yalnızca sağlayıcı küçük resim verisi sunarsa (şu an hiçbiri sunmuyor, gösterilmez).

### B.4 Kaldığın yerden devam

- İlerleme 10 sn'de bir, duraklatınca, çıkınca ve uygulama arka plana geçince
  (`visibilitychange`) kaydedilir. Aynı konum için tekrar yazma yapılmaz.
- 15 sn'den az izlenen kaydedilmez; %94'ün üstü veya son 2 dk "izlendi" sayılır.
- Açılışta kayıtlı konum varsa doğrudan oradan başlar (−3 sn); detay ekranında "Baştan başla" seçeneği.

### B.5 Kumanda tuş haritası

| Tuş | Kontroller gizliyken | Kontroller açıkken |
| --- | --- | --- |
| ◀ / ▶ | Sarma (hızlanan) | Timeline odaktaysa sarma, değilse odak gezinmesi |
| ⏪ / ⏩ | 30 sn sarma | Aynı |
| OK, ⏯ | Oynat/duraklat (+ kontrolleri göster) | Odaktaki düğme |
| ▲ / ▼ | Kontrolleri açar, odak oynat düğmesinde | Odak gezinmesi |
| Geri | Oynatıyorsa kontrolleri gizler; duraklatılmışsa çıkar | Menü açıksa kapatır, değilse kontrolleri gizler |
| Yeşil | Altyazı menüsü | Aynı |
| Sarı | Teknik bilgi | Aynı |
| Mavi | Ayarlar | Aynı |

### B.6 iPhone dokunmatik etkileşimleri

- Tek dokunuş: kontrolleri aç/kapat. Kontroller açıkken videoya dokunmak oynat/duraklat **yapmaz**
  (yanlışlıkla duraklatmayı önlemek için yalnızca ortadaki büyük düğme yapar).
- Çift dokunuş sol/sağ üçte bir: −10 / +10 sn; art arda dokunuşlar birikir ("+30 sn").
- Timeline sürükleme: parmak kalkınca sarar; sürüklerken hedef zaman balonu gösterilir.
- Menüler alt sayfa (bottom sheet) olarak açılır; dışına dokunmak kapatır.

### B.7 Durum davranışları ve hatalar

| Durum | Ekranda |
| --- | --- |
| loading | Başlık + ortada gösterge; kayıtlı konum varsa "0:42:10'dan devam ediliyor" |
| seeking | Timeline hedefte; gösterge yalnızca 400 ms'den uzun sürerse |
| ended | Dizi: "Sonraki bölüm" kartı (bitişe 25 sn kala görünür, 10 sn sayaç). Film: "Tekrar izle" / "Kapat" |
| recovering | "Bağlantı yeniden kuruluyor", son konumdan devam |
| error: biçim | "Bu dosya biçimi (MKV) bu cihazda oynatılamıyor." — iPhone'da MKV/AVI için önceden uyarı |
| error: ağ | "Video yüklenemedi." [Tekrar dene] (son konumdan) |

---

## C. Arşiv (catch-up)

Canlı kanalın geçmiş programlarını izleme. Xtream'de kanal `tv_archive=1` ve
`tv_archive_duration` (gün) bildirir; program listesi `get_simple_data_table` ile alınır
ve arşivli kayıtlar `has_archive=1` taşır. Oynatma adresi
`/timeshift/{kullanıcı}/{şifre}/{süre dk}/{YYYY-AA-GG:SS-DD}/{yayın id}.{ts|m3u8}` biçimindedir
(saat sunucu saat dilimindedir). M3U hesaplarında arşiv yoktur ve ilgili düğmeler gösterilmez.

### C.1 Görsel yerleşim

```
┌──────────────────────────────────────────────────────────────────────┐
│ ‹  TRT 1 · Arşiv                                          [CANLIYA GEÇ] │
│    Dün 20:00–21:30  Akşam Haberleri                                   │
│                          (video)                                     │
│  20:00 ━━━━━━━━━━━━●░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ 21:30           │  ← saat ekseni
│  [⏮ Önceki program] [⟲10] [ ⏯ ] [10⟳] [Sonraki program ⏭]  [Hız] [⚙]   │
└──────────────────────────────────────────────────────────────────────┘
```

- Timeline süre yerine **gerçek saatleri** gösterir (programın başlangıç ve bitiş saati).
- "Canlıya geç" her zaman görünür: aynı kanalın canlı yayınına (A ekranı) döner.

### C.2 Kontrol paneli

| Kontrol | Gösterilme koşulu |
| --- | --- |
| Sarma, timeline | `seek` (bazı sağlayıcılar arşivde sarmaya izin vermez → gizlenir) |
| Önceki / sonraki program | Komşu program da arşivliyse |
| Hız | `playbackRate` |
| Altyazı / Ses | Kabiliyete göre |
| Canlıya geç | Her zaman |

### C.3 Kumanda tuş haritası

VOD ile aynıdır, ek olarak:

| Tuş | İşlev |
| --- | --- |
| CH+ / CH− | Önceki / sonraki **program** (arşivliyse) |
| Kırmızı | Canlıya geç |

### C.4 iPhone dokunmatik etkileşimleri

VOD ile aynı (çift dokunuş sarma, timeline sürükleme). Ek: başlığın altındaki program
satırına dokunmak o günün arşiv listesini açar.

### C.5 Durum davranışları ve hatalar

| Durum | Ekranda |
| --- | --- |
| loading | "Arşiv açılıyor: Dün 20:00 Akşam Haberleri" |
| program bitti | Sonraki program arşivliyse 10 sn sayaçla geçer; değilse "Canlıya geç" önerilir |
| error: arşiv yok | "Bu programın kaydı sağlayıcıda bulunamadı." [Canlıya geç] |
| error: biçim | iPhone'da `.ts` arşiv oynatılamazsa: "Bu arşiv bu cihazda açılamıyor, TV uygulamasında dene." |
| error: süre doldu | Program `tv_archive_duration` dışındaysa listede hiç gösterilmez |

---

## D. Platform notları ve doğrulanacaklar

- **Hedef TV (Utku, 2026-12-12): LG SM8000PLA, yazılım 05.40.97** → 2019 modeli, webOS 4.x,
  web motoru **Chromium 53**. Bu yüzden TV yapısı (`npm run build:tv`) ES modülü olmayan tek bir
  klasik script üretir (hedef `chrome53`), eksik API'ler `src/polyfills.ts` ile tamamlanır, CSS grid ve
  `env()` için yedek kurallar vardır, Magic Remote fare olayları (pointer events yok) desteklenir.
  `SMOKE_DIST=dist-tv SMOKE_LEGACY=1 npm run test:e2e` bu kısıtlarla uçtan uca test eder.
- **LG webOS:** HLS yerel oynatılır (`mediaOption` ile başlangıç konumu ve 4K sınırı). Altyazı
  yalnızca WebVTT. Çoklu ses izi `audioTracks` ile; modele göre değişir → gerçek TV'de doğrulanacak.
  TV modeli öğrenilince bu bölüm güncellenecek.
- **iPhone PWA:** Yalnızca HLS (`.m3u8`) ve MP4 güvenilir; MKV/AVI/raw TS oynatılamaz. Arka planda
  oynatma ve otomatik oynatma garanti değil: ilk oynatma kullanıcı dokunuşuyla başlar.
  `http://` sağlayıcı adresleri HTTPS sayfada engellenir (ADR-005 bekliyor).
- **GitHub Pages:** Yalnızca demo verisi (ARCHITECTURE.md). Gerçek sağlayıcı girişi bu yapıda kapalıdır.
