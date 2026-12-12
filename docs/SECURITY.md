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
