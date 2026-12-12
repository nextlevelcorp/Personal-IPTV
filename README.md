# Personel TV

Kişisel, ticari olmayan bir IPTV oynatıcı. Tek kod tabanı:

- **LG webOS televizyon** için paketlenmiş uygulama (`.ipk`)
- **iPhone ve tarayıcı** için web uygulaması (GitHub Pages)

Xtream Codes (sunucu, kullanıcı adı, şifre) ve M3U bağlantısı ile çalışır.

## Kurulum rehberleri

- [LG televizyona kurulum (adım adım)](docs/KURULUM-LG-TV.md)
- iPhone rehberi: 4. adımda eklenecek

## Hızlı deneme

GitHub Pages açıkken: `https://nextlevelcorp.github.io/Personal-IPTV/`
Hesap olmadan **demo yayınlarla dene** seçeneğiyle arayüzü deneyebilirsin.
Adrese `?tv=1` eklersen televizyon görünümü ve kumanda (yön tuşları) davranışı açılır.

## Geliştirme

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # dist/
npm run package:webos  # build/*.ipk (LG TV kurulum dosyası)
npm run test:e2e       # Playwright duman testi (dist/ gerekir)
```

Yapı:

| Klasör | İçerik |
| --- | --- |
| `src/lib` | Xtream / M3U istemcisi, ağ katmanı, kumanda gezinmesi, depolama |
| `src/screens` | Giriş, kanal listesi, oynatıcı, ayarlar |
| `webos/` | LG uygulama bilgisi ve TV içi ağ servisi |
| `tests/` | Sahte Xtream sunucusu ve Playwright testi |
| `.claude/skills` | Geliştirmede kullanılan Claude skill'leri |

## Güvenlik

- Giriş bilgileri yalnızca cihazda (localStorage) tutulur; depoya veya başka bir sunucuya yazılmaz.
- Sıkı Content-Security-Policy: sadece uygulamanın kendi kodu çalışır, üçüncü taraf script yok.
- Mikrofon, kamera veya konum gibi izinler kullanılmaz.
- TV servisi yalnızca 127.0.0.1'de dinler, her açılışta rastgele anahtar ister ve yalnızca
  IPTV API yollarına (`player_api.php`, `get.php`, `xmltv.php`) istek atar.

## Lisanslar

`.claude/skills` altındaki skill'ler kendi lisanslarıyla (Apache-2.0 / MIT) kaynak depolarından kopyalandı.
