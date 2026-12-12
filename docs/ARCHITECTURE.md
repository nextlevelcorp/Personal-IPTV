# Architecture Proposal

## Önerilen başlangıç
- TypeScript + React + Vite.
- Monorepo: ortak domain ve UI primitives, ayrı PWA ve webOS uygulama hedefleri.
- Vitest ile unit tests; Playwright ile browser E2E.
- Gerçek TV testinden önce webOS emulator/simulator yalnızca ilk doğrulama aracı olarak kullanılabilir; gerçek cihazın yerini tutmaz.

## Önerilen yapı
- `packages/domain`: provider interfaces, channel/EPG/VOD models, capability model.
- `packages/iptv-xtream`: Xtream API adapter ve response normalization.
- `packages/iptv-m3u`: M3U parser; güvenli URL validation ve metadata extraction.
- `packages/player-core`: playback state, controls contract, capability interface.
- `packages/player-web`: HTMLMediaElement/HLS adapter; platform feature detection.
- `packages/ui`: shared visual components; platform-specific layouts ayrı.
- `apps/pwa`: iPhone Safari PWA.
- `apps/webos`: LG webOS packaged web app; TV-specific input and lifecycle adapter.

## Provider abstraction
Provider adapter şu yetenekleri açıkça bildirmeli:
- liveChannels
- vod
- series
- epg
- catchup
- timeshift
- accountInfo
Bir yetenek endpoint'in varlığından değil, gerçek yanıt/sağlayıcı davranışından doğrulanmalıdır.

## Playback abstraction
Player adapter şu kabiliyetleri raporlamalı:
- hlsNative
- hlsMse
- dash
- subtitleTracks
- audioTracks
- playbackRate
- seek
- liveEdge
- pictureInPicture
UI yalnızca cihaz ve stream için doğrulanmış kontrolleri göstermeli.

## PWA ve webOS ayrımı
PWA:
- iOS Safari WebKit medya davranışlarına göre test edilir.
- PWA installability ve offline shell özellikleri iOS sürümüne göre değişebilir.
- iOS PWA içinde arka planda oynatma, autoplay, PiP ve storage davranışı garanti edilmez.

webOS:
- webOS TV web runtime ve SDK sürümü cihaz modeline bağlıdır.
- TV paketi webOS CLI/SDK ile hazırlanır.
- PWA service worker varsayımı TV hedefinde kullanılmaz.
- D-pad ve remote key handling TV adapter içinde tutulur.
- Codec/container/HLS uyumluluğu gerçek modelde doğrulanır.

## Kimlik bilgileri ve senkronizasyon
İlk sürümde ortak bulut backend yok. PWA ve TV birbirinden bağımsız yerel kurulumlardır; otomatik cihazlar arası senkronizasyon beklenmemelidir.
- iOS PWA browser storage güvenli kasa gibi kabul edilmez.
- TV storage da güvenli donanım kasası varsayılmaz.
- Kalıcı credential storage eklenmeden önce tehdit modeli, platform saklama imkânları ve kullanıcının kabul ettiği riskler belgelenmeli.
- Kullanıcı her oturumda giriş yapabilir veya ileride native wrapper/yerel güvenli servis seçeneği değerlendirilebilir.

## GitHub Pages
Sadece demo mode ve mock data. Gerçek sağlayıcı bağlantısı, credential girişi veya canlı yayın URL'si Pages üzerinde çalıştırılmaz. Pages public statik hosting'dir; sır saklama yeri değildir.
