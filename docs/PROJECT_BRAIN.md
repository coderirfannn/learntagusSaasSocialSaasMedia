# Project Brain — Learntagus Social Studio

This document is the single source of truth for locked product decisions, domain rules, brand standards, and the phased build roadmap. Do not silently alter any locked decision without explicit owner approval.

---

## 1. Product Identity & Locked Decisions

| Decision | Locked Value |
|---|---|
| **Product Name** | Learntagus Social Studio |
| **Target Domain** | `social.learntagus.com` |
| **Isolation Boundary** | Standalone SaaS — must NOT integrate into or modify the existing Learntagus learning platform |
| **Primary Platform** | Instagram (Official Meta Instagram API only) |
| **Initial Account** | Learntagus Instagram Professional account (Business or Creator linked to a Facebook Page) |
| **Timezone** | `Asia/Kolkata` (IST, UTC+05:30) |
| **Publishing Model** | Human-in-the-loop: `AI generates → Owner reviews → Owner approves → System publishes` |
| **Daily Cadence** | **1 primary content item per day**, intelligently rotating formats (never generating all 3 formats every day) |
| **Content Formats** | Instagram Reels (`1080×1920`, 30–40s, 5–7 scenes), Instagram Carousels (`1080×1350`, 6–8 slides), Single-image posts (`1080×1350` or `1080×1080`) |
| **Content Pillars** | Programming, DSA, Web Development, Placement Preparation, Computer Science Fundamentals, Learntagus Education |

---

## 2. Brand Design System

| Token | Value | Usage |
|---|---|---|
| **Background** | `#FFFFFF` | Primary canvas & surface background (light theme initially) |
| **Primary Text** | `#101828` | Headings, primary copy, high-contrast labels |
| **Red Accent** | `#E5484D` | Brand highlight, destructive actions, alert/error emphasis |
| **Green Accent** | `#16A36A` | Approval states, published badges, positive metric trends |

**UI Principles:**
- Minimal, premium B2B SaaS aesthetic with strong typographic hierarchy and generous spacing.
- Clean dashboards, consistent cards, structured data tables, and clear charts.
- Responsive layouts across desktop and tablet viewports.
- No excessive gradients, gimmicky animations, or generic AI boilerplate visuals.

---

## 3. Core Modules

| # | Module | Primary Responsibility |
|---|---|---|
| A | **Dashboard** | Today's content, pending approvals, upcoming scheduled posts, published posts, recent performance, automation status, errors/warnings |
| B | **Topic Research** | Automated discovery of educational topics, evidence & source storage, multi-factor scoring, deduplication, manual reject/prioritize |
| C | **Content Studio** | AI generation and editing of Reel scripts, Carousel slides, single-image copy, captions, hashtags, titles, and CTAs in Learntagus brand voice |
| D | **Reel Renderer** | Template-based `1080×1920` (30–40s, 5–7 scenes) rendering via Remotion + FFmpeg with timed subtitles, legally usable audio/voice, cover image, and pre-approval preview |
| E | **Carousel Builder** | Template-based `1080×1350` (6–8 slides) rendering: cover, explanation, examples, summary, and CTA with consistent brand identity |
| F | **Approval Center** | Full preview, caption/content editing, approve/reject/regenerate actions, immutable version history, strict exact-version publishing lock |
| G | **Publishing** | Instagram OAuth connection, scheduling (IST), idempotent publishing queue, timeout reconciliation, retry handling, history, and error logs |
| H | **Analytics** | Post- and account-level metrics (reach, impressions where supported, likes, comments, saves, shares, video/watch metrics where available), documented engagement rate, weekly summaries |

---

## 4. Non-Negotiable Engineering Rules

1. **Phased execution:** Complete one phase at a time; never build the whole app in one shot.
2. **No fake integrations:** Never fabricate OAuth tokens, Instagram API responses, analytics numbers, or misleading success states.
3. **Approval immutability:** Every content edit creates a new `content_versions` row and invalidates prior approvals. Publishing verifies the exact approved version ID and checksum.
4. **Idempotent publishing:** Every scheduled post has a unique idempotency key; ambiguous API timeouts are reconciled against Instagram before any retry.
5. **No media on ephemeral disk:** All rendered videos, slides, covers, and audio live in private Supabase Storage buckets accessed via short-lived signed URLs.
6. **No heavy rendering in web requests:** Video and image rendering run in isolated worker processes, never inside HTTP request handlers.
7. **Secrets stay server-side:** API keys, OAuth tokens, encryption keys, and service-role database keys never reach browser bundles.

---

## 5. Phased Development Roadmap

| Phase | Scope | Key Deliverables |
|---|---|---|
| **Phase 0** *(Current)* | Project foundation & architecture | Workspace inspection, repo structure, complete technical & security documentation, DB design, Meta & hosting architecture, Phase 1 checklist |
| **Phase 1** | App foundation, auth, DB & dashboard | Web app artifact (`artifacts/web`), Supabase Auth + RLS + core migrations (`workspaces`, `workspace_members`, `brand_profiles`, `brand_templates`, `automation_runs`), design system tokens, authenticated Dashboard shell with real empty/health states |
| **Phase 2** | Automatic topic research | `lib/ai-engine` research service, `workers/topic-discovery`, `research_runs`/`research_sources`/`content_topics`/`topic_evidence`/`topic_feedback` tables, deduplication & 5-factor scoring, Topic Research UI |
| **Phase 3** | AI content generation & Content Studio | `lib/content-schemas`, AI script/carousel/single-post/caption/QA generators, daily format rotation logic, `content_posts`/`content_versions`/`content_slides`/`content_scenes` tables, Content Studio editor |
| **Phase 4** | Reel rendering & Carousel generation | `lib/media-renderer` (Remotion + FFmpeg), branded templates (`templates/`), `workers/media-rendering`, `media_assets`/`content_asset_links`, Supabase Storage signed URL previews |
| **Phase 5** | Approval workflow & Instagram OAuth | `content_approvals` immutable approval/invalidation flow, Approval Center UI, `lib/instagram-adapter` OAuth 2.0 + encrypted `social_credentials` storage, account connection UI |
| **Phase 6** | Scheduling & Instagram publishing | `publishing_jobs`/`publishing_attempts`/`published_media`, IST scheduler + `workers/publishing`, Meta container creation/status polling/publish, reconciliation on timeout, Publishing Queue UI |
| **Phase 7** | Analytics & reporting | `workers/analytics`, `media_insights`/`account_insights`/`analytics_reports`/`content_performance_scores`, documented engagement-rate calculation, Analytics Dashboard & weekly summaries |
| **Phase 8** | Security audit, QA & production readiness | RLS penetration checks, end-to-end integration tests, load/failure drills, production secrets & custom domain (`social.learntagus.com`) cutover checklist |
