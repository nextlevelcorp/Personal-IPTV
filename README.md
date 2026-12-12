# Personal TV

Kişisel, ticari olmayan bir IPTV oynatıcı. Tek kod tabanı:

- **LG webOS televizyon** için paketlenmiş uygulama (`.ipk`)
- **iPhone ve tarayıcı** için web uygulaması (GitHub Pages)

Xtream Codes (sunucu, kullanıcı adı, şifre) ve M3U bağlantısı ile çalışır.

Ana menü: **Ana Sayfa** (izlemeye devam et, favoriler, son izlenen kanallar, yeni filmler),
**Canlı TV**, **Filmler**, **Diziler**, **Ara** (Türkçe karakterden bağımsız) ve **Ayarlar**
(oynatma tercihleri, PIN'li ebeveyn kilidi, geçmiş/favori temizleme, maskeli hesap bilgisi).
TV'de üstte menü çubuğu, iPhone'da altta sekme çubuğu vardır. Favoriler, geçmiş ve tercihler
yalnızca cihazda tutulur; bunlarda akış adresi veya şifre saklanmaz.

## Kurulum rehberleri

- [LG televizyona kurulum (adım adım)](docs/KURULUM-LG-TV.md)
- [iPhone'da gerçek hesapla kullanım: kendi Cloudflare aktarıcın (adım adım)](docs/KURULUM-IPHONE.md)

## Hızlı deneme

GitHub Pages açıkken: `https://nextlevelcorp.github.io/Personal-IPTV/`
Bu sayfa **yalnızca demo** içindir (açık lisanslı test yayınları). Güvenlik için IPTV hesabıyla
giriş Pages yapısında kapalıdır (`VITE_DEMO_ONLY=1`, bkz. `docs/ARCHITECTURE.md`).
Adrese `?tv=1` eklersen televizyon görünümü ve kumanda (yön tuşları) davranışı açılır.

## Geliştirme

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # dist/
npm run build:tv       # dist-tv/ (webOS 4.x+ / Chromium 53 için klasik script)
npm run package:webos  # build/*.ipk (LG TV kurulum dosyası)
npm test               # Vitest birim testleri
npm run test:e2e       # Playwright duman testi (dist/ gerekir)
SMOKE_DIST=dist-tv SMOKE_LEGACY=1 npm run test:e2e  # TV yapısı, Chromium 53 API'leriyle
```

Yapı:

| Klasör | İçerik |
| --- | --- |
| `src/providers` | Xtream ve M3U sağlayıcı adaptörleri (canlı, VOD, dizi, EPG, arşiv) |
| `src/player/core` | Oynatma motoru: durum makinesi, kabiliyet tespiti, hata kurtarma (React'siz) |
| `src/player/adapters` | Platforma özel oynatma: LG webOS, iPhone/Safari, hls.js, yerel |
| `src/player/ui` | Üç oynatıcı ekranı: Canlı TV, Film/Dizi, Arşiv + ortak paneller |
| `src/lib` | Ağ katmanı, URL güvenliği, kumanda gezinmesi, depolama |
| `src/screens` | Giriş, kanal listesi, katalog, detay, ayarlar |
| `webos/` | LG uygulama bilgisi ve TV içi ağ servisi |
| `tests/` | Sahte Xtream sunucusu ve Playwright testi |
| `.claude/skills` | Geliştirmede kullanılan Claude skill'leri |

## Güvenlik

- Giriş bilgileri depoya veya başka bir sunucuya hiç yazılmaz. Yalnızca TV'de ve sadece
  "Bu cihazda hatırla" işaretlenirse cihazda saklanır; iPhone/tarayıcıda hiç saklanmaz.
- Oynatıcı spesifikasyonu: [docs/player/PLAYER_SPEC.md](docs/player/PLAYER_SPEC.md).
- Sıkı Content-Security-Policy: sadece uygulamanın kendi kodu çalışır, üçüncü taraf script yok.
- Mikrofon, kamera veya konum gibi izinler kullanılmaz.
- TV servisi yalnızca 127.0.0.1'de dinler, her açılışta rastgele anahtar ister ve yalnızca
  IPTV API yollarına (`player_api.php`, `get.php`, `xmltv.php`) istek atar.

## Lisanslar

`.claude/skills` altındaki skill'ler kendi lisanslarıyla (Apache-2.0 / MIT) kaynak depolarından kopyalandı.
