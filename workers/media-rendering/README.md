# `workers/media-rendering` (Planned: Phase 4)

Dedicated worker for Remotion + FFmpeg video rendering (`1080×1920`, 30–40s Reels + cover) and Carousel/Single-Image slide rendering (`1080×1350`). Uploads final files to private Supabase Storage buckets and updates `media_assets`.
