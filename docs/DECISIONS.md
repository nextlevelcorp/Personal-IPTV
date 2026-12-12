# Architecture Decision Records

## ADR-001: PWA first, webOS packaged app separately
Status: Proposed
Decision: iPhone için PWA ile başlanır. LG webOS için aynı domain logic paylaşılır ancak ayrı TV build/package ve input/player adapter kullanılır.
Reason: Platform runtime, remote navigation, media capabilities ve deployment yöntemleri farklıdır.
Revisit when: TV model/webOS version confirmed.

## ADR-002: No cloud backend in MVP
Status: Proposed
Decision: İlk sürümde backend ve cross-device sync yok.
Reason: Tek kullanıcı ve güvenlik önceliği; public hosting credential saklama için uygun değil.
Trade-off: TV ve iPhone verileri otomatik senkronize olmaz.

## ADR-003: Provider adapters
Status: Proposed
Decision: Xtream API ve M3U parser ayrı adapter'lardır.
Reason: M3U playlist, Xtream API'nin sunduğu tüm metadata ve catch-up özelliklerini garanti etmez.

## ADR-004: Capability-driven player UI
Status: Proposed
Decision: Player kontrolleri cihaz + stream capability'lerine göre gösterilir.
Reason: Seek, subtitles, audio tracks, playback speed ve timeshift her akışta desteklenmez.

## ADR-005: Single package, layered folders
Status: Accepted (2026-12-12)
Decision: ARCHITECTURE.md'deki paket sınırları şimdilik tek npm paketi içinde klasörlerle uygulanır:
`src/providers` (iptv-xtream / iptv-m3u), `src/player/core` (player-core, React'siz), `src/player/adapters`
(player-web + webOS), `src/player/ui` ve `src/screens` (ui/apps).
Reason: Tek geliştirici ve tek kullanıcı; workspace kurulumu build ve webOS paketlemeyi karmaşıklaştırır.
Revisit when: iPhone PWA ve webOS build'leri farklı bağımlılıklar gerektirirse.

## ADR-006: Credential storage
Status: Accepted (2026-12-12, Utku onayladı)
Decision: Giriş bilgileri yalnızca LG TV'de ve kullanıcı "Bu cihazda hatırla" kutusunu işaretlerse
(varsayılan kapalı) cihazda saklanır. iPhone/tarayıcıda hiç saklanmaz; daha önce saklanmış olanlar
açılışta silinir. GitHub Pages yapısı (`VITE_DEMO_ONLY=1`) giriş formunu hiç içermez.
Reason: TV evde duran ve kumandayla yazmanın zor olduğu bir cihaz; telefon kaybolabilir ve tarayıcı
depolaması güvenli kasa değildir (SECURITY.md).
Trade-off: iPhone'da her açılışta giriş gerekir; iPhone için kalıcı çözüm 4. adımda ayrı ADR ile ele alınacak.

## ADR-007: Player engine and platform adapters
Status: Accepted (2026-12-12)
Decision: `PlayerController` tek durum makinesidir ve UI'dan bağımsızdır. Platform `selectAdapter()` ile
çalışma anında seçilir: webOS → WebOSAdapter, Apple → SafariAdapter (yerel HLS), MSE olan diğer
tarayıcılar → HlsJsAdapter, diğerleri → NativeAdapter. Kontroller yalnızca çalışma anında tespit edilen
kabiliyetler için çizilir (ADR-004). Ayrıntılar: `docs/player/PLAYER_SPEC.md`.
Reason: Media kabiliyetleri cihaza ve yayına göre değişir; UI ile motorun ayrılması test edilebilirlik sağlar.

## ADR-008: iPhone gerçek kullanım için kullanıcının kendi Cloudflare aktarıcısı

Status: Accepted (2026-12-12, Utku seçti)

Context: Sağlayıcı yalnızca `http://`. iOS 18 Safari https sayfada http videoyu https'e yükseltir, olmazsa engeller.
Pages demo-only; public proxy yasak. Cloudflare ücretsiz planı video taşımaya izin vermez.

Decision: `relay/` altında kullanıcının kendi hesabında çalışan Worker. Uygulamanın `--mode gateway` yapısını https ile
sunar, API ve görselleri erişim şifresiyle aktarır, sağlayıcı hesabını Secret olarak tutar. Video sağlayıcının https
adresine yönlendirilir. ADR-006'daki "iPhone'da hiç saklanmaz" kuralı korunur: telefonda sağlayıcı bilgisi yoktur.

Trade-off: Sağlayıcı video için https sunmuyorsa iPhone'da video açılmaz; o zaman kullanıcıya ait küçük bir sunucu gerekir.
Cloudflare Worker'ların standart dışı portlara bağlanması güvenilir değildir; sağlayıcı 80/443 dışında ise ayrıca değerlendirilir.
