# Security & Privacy Requirements

## Threat model
Varlıklar: IPTV kullanıcı adı/parolası, playlist URL'si, yayın URL'leri, izleme geçmişi, cihaz ve ev ağı bilgileri.
Tehditler: public repo sızıntısı, XSS, zararlı dependency, log/screenshot sızıntısı, cihazın ele geçirilmesi, kötü niyetli playlist metadata'sı, açık proxy veya LAN servisi.

## Zorunlu kontroller
- Public repo yalnızca sahte fixture ve dokümantasyon içerir.
- `.gitignore` gerçek `.env`, playlist, provider export ve credential dosyalarını dışlar.
- Credential, URL ve token loglarda redakte edilir.
- Playlist metadata'sı güvenilmeyen input'tur; HTML olarak render edilmez, React text node olarak gösterilir.
- URL scheme allowlist: yalnızca beklenen `http:`/`https:` (ve gerekiyorsa açıkça onaylanmış protokol); `javascript:`, `data:` vb. reddedilir.
- M3U URL'leri, redirect ve özel IP erişimleri için SSRF riski özellikle backend/proxy eklenirse değerlendirilir.
- CORS bypass için public proxy kullanma.
- CSP ve dependency audit.
- No analytics, ad SDK, telemetry, microphone, camera, geolocation, contacts.
- Hassas veriyi hata mesajı, crash report, browser console veya screenshot'a koyma.
- Credential temizleme/çıkış özelliği ve veri silme yönergesi.

## PWA-specific
- iOS PWA storage, Keychain garantisi vermez.
- localStorage/IndexedDB içinde plaintext credential saklama.
- Client-side encryption, aynı origin'deki çalışan XSS'e karşı tek başına koruma değildir.
- Service worker cache içine API yanıtı, credential veya stream URL koyma.
- Demo build gerçek sağlayıcı fonksiyonlarını kapalı tutmalı.

## TV-specific
- Kamera/mikrofon izni isteme; bu API'leri çağırma.
- webOS app manifest/permissions içinde gereksiz privilege tanımlama.
- Debug logları production build'de kapat.
- TV'de hesap bilgisi gösteren ekranları kısa süreli ve maskeli tasarla.
- TV cihazının webOS sürümüne göre izin/manifest davranışını resmi dokümandan doğrula.

## Release gate
Her release öncesi:
1. Secret scan.
2. Dependency audit.
3. CSP ve URL validation kontrolü.
4. Permission/manifest incelemesi.
5. Credential/log redaction testi.
6. Gerçek cihazda player ve D-pad testi.
7. Public demo'nun yalnızca mock data kullandığını doğrula.

## Uygulama notları (2026-12-12)

- URL allowlist: `src/lib/url.ts` `safeHttpUrl()` yalnızca `http:`/`https:` kabul eder; logo, poster ve
  stream adresleri buradan geçer. `redactUrl()` / `redactText()` kimlik bilgilerini maskeler (birim testli).
- Oynatıcı hata mesajları ve teknik bilgi paneli hiçbir zaman URL, kullanıcı adı veya şifre göstermez.
- Credential saklama: ADR-006. Pages yapısı demo-only.
- Dependency audit: uygulamaya giren bağımlılıklarda (react, react-dom, hls.js) bilinen açık yok.
  `npm audit`'in raporladığı bulgular yalnızca `@webos-tools/cli` paketinin içindeki geliştirme
  araçlarındadır (ipk paketleme sırasında bilgisayarda çalışır, TV'ye veya web'e gönderilmez).

## iPhone aktarıcısı (relay/, ADR-008)

- Kullanıcının kendi Cloudflare Worker'ı; tek sağlayıcıya sabit (Secret `XTREAM_SERVER`), açık proxy değildir.
- `/x/*` yalnızca erişim şifresiyle alınan imzalı, `HttpOnly; Secure; SameSite=Strict` çerezle çalışır;
  şifre karşılaştırması sabit zamanlı, hatalı denemede 1,5 sn gecikme.
- Sağlayıcı kullanıcı adı/şifresi telefona hiç gelmez: uygulama `_` yer tutucularını kullanır, Worker
  gerçeklerini ekler ve yanıtlardan siler. Telefonda yalnızca yer tutuculu hesap kaydı ve HttpOnly çerez durur.
- Video Worker'dan geçmez (Cloudflare ücretsiz plan kuralı); sağlayıcının https adresine yönlendirilir.
  Yönlendirme adresi kimlik bilgisini içerir ve yalnızca Safari'nin ağ katmanında kalır.
- Görsel aktarımı yalnızca oturumlu, yalnızca `image/*`, en çok 3 MB.
- Uçtan uca test: `tests/gateway-smoke.mjs`.
