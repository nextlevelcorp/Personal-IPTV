---
name: media-player-ux
description: Use when designing or implementing the media player, playback controls, progress, seek, subtitles, audio tracks, resume, buffering, channel switching, or TV remote interaction.
---

# Media Player UX

- Aim for discoverable, calm controls inspired by high-quality streaming products; do not copy proprietary branding/assets.
- Separate live TV, VOD and series playback state machines.
- Show loading, buffering, retryable error, fatal error, offline and unsupported states.
- Provide clear play/pause, seek where supported, volume/mute where platform allows, fullscreen and track selection where available.
- Use capability-driven controls: never show a control that cannot work for the current stream/device.
- Playback speed is generally a VOD capability; do not imply universal live speed control.
- Live pause/rewind requires provider timeshift/catch-up support and compatible stream/player behavior.
- Resume position applies to on-demand content. Ask/define sensible progress thresholds and avoid marking an item complete too early.
- Keep channel zapping responsive; cancel stale requests and prevent old stream events from updating the newly selected channel.
- Buffer tuning must be measured on target hardware and network. Offer conservative defaults and bounded settings, not unbounded memory growth.
- Provide keyboard, touch and D-pad interaction patterns appropriate to each platform.
- Accessibility: focus visibility, readable labels, screen-reader semantics where supported, captions and contrast.
- Test with synthetic streams or authorized test media, not credential-bearing production URLs in CI.
