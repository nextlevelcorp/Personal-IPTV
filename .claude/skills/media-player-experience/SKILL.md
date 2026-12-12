---
name: media-player-experience
description: Design and implement a premium, YouTube-like, user-friendly IPTV media player for LG webOS TV and iPhone PWA.
---

# Media Player Experience

## Design Vision
Build a premium streaming player inspired by YouTube, Apple TV and Netflix usability patterns, without copying their branding or proprietary assets.

The experience must be:
- Minimal, professional and intuitive.
- Content-first, with unobtrusive controls.
- Fast and responsive.
- Optimized separately for TV remote and mobile touch interaction.
- Consistent across platforms while respecting platform differences.

## TV Player UX

- Fullscreen video is the default viewing experience.
- Display a compact channel/content identity overlay.
- Show playback controls only when requested.
- Automatically hide controls after inactivity.
- Provide visible focus states for every interactive element.
- Support deterministic D-pad navigation.
- Support channel up/down shortcuts.
- Provide a compact EPG overlay without unnecessarily interrupting playback.
- Separate live TV and VOD control layouts.
- Provide clear buffering, loading and error states.

## iPhone Player UX

- Touch-first controls.
- Responsive safe-area-aware layout.
- Large and accessible interaction targets.
- Progress timeline with elapsed and remaining time.
- Clear playback speed, subtitle and audio menus.
- Double-tap seeking and swipe gestures only where reliable.
- Prevent accidental interactions where possible.
- Never assume iOS PWA behaves exactly like a native iOS application.

## Playback Features

Implement capability-driven controls:
- Play/pause.
- Seek forward/backward.
- Playback speed.
- Resume playback.
- Subtitle selection.
- Audio track selection.
- Fullscreen.
- Volume where supported.
- Live edge indicator.
- Catch-up and timeshift where supported.
- Sleep timer.
- Playback error recovery.

Never display unsupported controls.

## Smart Timeline

- Display elapsed time and duration for VOD.
- Display current program and EPG timeline for live TV.
- Show seek preview thumbnails only when actual thumbnail data is available.
- Use clear visual distinction between live edge and delayed playback.
- Support configurable seek intervals.
- Save VOD progress periodically and when leaving playback.
- Avoid excessive storage writes.

## Player State Machine

Define explicit states:
- idle
- loading
- playing
- paused
- buffering
- seeking
- recovering
- ended
- error

Prevent stale asynchronous events from previous channels or streams from modifying the active player state.

## Performance

- Minimize channel switching delay.
- Avoid unnecessary player recreation.
- Use measured buffer settings.
- Prevent memory leaks during channel changes.
- Release old media resources correctly.
- Test on actual LG hardware and iPhone Safari.

## Quality Assurance

Test:
- Remote navigation.
- Touch controls.
- Long-running playback.
- Repeated channel switching.
- Subtitle/audio switching.
- Network interruption and recovery.
- Resume position accuracy.
- Unsupported codec handling.
- Buffering and timeout behavior.

All features must be tested with synthetic or authorized streams.

Document platform-specific limitations instead of promising unsupported functionality.
