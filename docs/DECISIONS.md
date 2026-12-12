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
