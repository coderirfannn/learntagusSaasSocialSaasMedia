# `lib/media-renderer` (Planned: Phase 4)

Remotion + FFmpeg rendering library for:
- `1080×1920` Instagram Reels (30–40s, timed subtitles, licensed audio/voice, H.264/AAC MP4 + JPEG cover)
- `1080×1350` Carousel slide images (6–8 slides)
- Single-image posts

Executed strictly inside `workers/media-rendering`, never inside HTTP web request handlers.
