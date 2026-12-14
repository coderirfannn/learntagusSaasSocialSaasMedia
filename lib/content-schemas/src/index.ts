import crypto from "node:crypto";
import { z } from "zod";

export const ContentFormatSchema = z.enum(["reel", "carousel", "single_image"]);
export type ContentFormat = z.infer<typeof ContentFormatSchema>;

export const SlideRoleSchema = z.enum([
  "cover",
  "explanation",
  "example",
  "summary",
  "cta",
  "single",
]);
export type SlideRole = z.infer<typeof SlideRoleSchema>;

export const ContentSlideInputSchema = z.object({
  slideIndex: z.number().int().min(1),
  slideRole: SlideRoleSchema,
  headline: z.string().trim().min(1).max(160),
  bodyText: z.string().trim().max(900).nullable().optional(),
  codeSnippet: z.string().max(1200).nullable().optional(),
  visualNotes: z.string().trim().max(400).nullable().optional(),
});
export type ContentSlideInput = z.infer<typeof ContentSlideInputSchema>;

export const ContentSceneInputSchema = z.object({
  sceneIndex: z.number().int().min(1),
  startMs: z.number().int().min(0),
  durationMs: z.number().int().min(1000).max(20000),
  narrationText: z.string().trim().min(1).max(500),
  subtitleText: z.string().trim().min(1).max(240),
  onScreenText: z.string().trim().max(180).nullable().optional(),
  visualCue: z.string().trim().max(350).nullable().optional(),
});
export type ContentSceneInput = z.infer<typeof ContentSceneInputSchema>;

export const StructuredContentPayloadSchema = z.object({
  format: ContentFormatSchema,
  coverHeadline: z.string().trim().min(1).max(160),
  learningObjective: z.string().trim().min(1).max(300),
  targetTakeaway: z.string().trim().min(1).max(300),
  scenes: z.array(ContentSceneInputSchema).default([]),
  slides: z.array(ContentSlideInputSchema).default([]),
});
export type StructuredContentPayload = z.infer<
  typeof StructuredContentPayloadSchema
>;

export const ContentVersionContentSchema = z.object({
  format: ContentFormatSchema,
  title: z.string().trim().min(3).max(180),
  hook: z.string().trim().min(3).max(280).nullable().optional(),
  caption: z.string().trim().min(20).max(2200),
  hashtags: z.array(z.string().trim().min(2).max(50)).max(20).default([]),
  cta: z.string().trim().max(240).nullable().optional(),
  structuredPayload: StructuredContentPayloadSchema,
});
export type ContentVersionContent = z.infer<typeof ContentVersionContentSchema>;

export interface QaCheckItem {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail";
  message: string;
}

export interface QaReport {
  overallScore: number;
  passed: boolean;
  checks: QaCheckItem[];
  evaluatedAt: string;
}

export function normalizeHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = raw.trim().replace(/^#+/, "").replace(/[^a-zA-Z0-9_]/g, "");
    if (!cleaned) continue;
    const formatted = `#${cleaned}`;
    const lower = formatted.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(formatted);
    }
  }
  return out.slice(0, 15);
}

/**
 * Deterministic canonical SHA-256 hash of content version payload for exact-version
 * approval immutability and publishing verification.
 */
export function computeContentHash(content: ContentVersionContent): string {
  const canonical = {
    format: content.format,
    title: content.title.trim(),
    hook: (content.hook ?? "").trim(),
    caption: content.caption.trim(),
    hashtags: normalizeHashtags(content.hashtags),
    cta: (content.cta ?? "").trim(),
    structuredPayload: {
      format: content.structuredPayload.format,
      coverHeadline: content.structuredPayload.coverHeadline.trim(),
      learningObjective: content.structuredPayload.learningObjective.trim(),
      targetTakeaway: content.structuredPayload.targetTakeaway.trim(),
      scenes: [...content.structuredPayload.scenes]
        .sort((a, b) => a.sceneIndex - b.sceneIndex)
        .map((s) => ({
          sceneIndex: s.sceneIndex,
          startMs: s.startMs,
          durationMs: s.durationMs,
          narrationText: s.narrationText.trim(),
          subtitleText: s.subtitleText.trim(),
          onScreenText: (s.onScreenText ?? "").trim(),
          visualCue: (s.visualCue ?? "").trim(),
        })),
      slides: [...content.structuredPayload.slides]
        .sort((a, b) => a.slideIndex - b.slideIndex)
        .map((sl) => ({
          slideIndex: sl.slideIndex,
          slideRole: sl.slideRole,
          headline: sl.headline.trim(),
          bodyText: (sl.bodyText ?? "").trim(),
          codeSnippet: (sl.codeSnippet ?? "").trim(),
          visualNotes: (sl.visualNotes ?? "").trim(),
        })),
    },
  };

  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

const HYPE_PATTERNS = [
  /guaranteed\s+100%/i,
  /get\s+rich\s+quick/i,
  /secret\s+hack/i,
  /no\s+effort\s+needed/i,
  /instant\s+faang\s+offer/i,
];

export function evaluateContentQuality(content: ContentVersionContent): QaReport {
  const checks: QaCheckItem[] = [];

  // 1. Format structure check
  if (content.format === "reel") {
    const scenes = content.structuredPayload.scenes;
    const totalMs = scenes.reduce((sum, s) => sum + s.durationMs, 0);
    const totalSec = Math.round((totalMs / 1000) * 10) / 10;

    if (scenes.length >= 5 && scenes.length <= 7) {
      checks.push({
        key: "reel_scene_count",
        label: "Reel Scene Count",
        status: "pass",
        message: `${scenes.length} scenes (target: 5–7 scenes).`,
      });
    } else if (scenes.length >= 4 && scenes.length <= 8) {
      checks.push({
        key: "reel_scene_count",
        label: "Reel Scene Count",
        status: "warn",
        message: `${scenes.length} scenes (ideal range is 5–7 scenes).`,
      });
    } else {
      checks.push({
        key: "reel_scene_count",
        label: "Reel Scene Count",
        status: "fail",
        message: `${scenes.length} scenes found; Reels require 5–7 scenes.`,
      });
    }

    if (totalMs >= 30_000 && totalMs <= 40_000) {
      checks.push({
        key: "reel_duration",
        label: "Reel Duration",
        status: "pass",
        message: `${totalSec}s total duration (target: 30–40s).`,
      });
    } else if (totalMs >= 22_000 && totalMs <= 48_000) {
      checks.push({
        key: "reel_duration",
        label: "Reel Duration",
        status: "warn",
        message: `${totalSec}s total duration (target is 30–40s).`,
      });
    } else {
      checks.push({
        key: "reel_duration",
        label: "Reel Duration",
        status: "fail",
        message: `${totalSec}s total duration is outside acceptable Reel bounds (30–40s).`,
      });
    }
  } else if (content.format === "carousel") {
    const slides = content.structuredPayload.slides;
    if (slides.length >= 6 && slides.length <= 8) {
      checks.push({
        key: "carousel_slide_count",
        label: "Carousel Slide Count",
        status: "pass",
        message: `${slides.length} slides (target: 6–8 slides).`,
      });
    } else if (slides.length >= 4 && slides.length <= 10) {
      checks.push({
        key: "carousel_slide_count",
        label: "Carousel Slide Count",
        status: "warn",
        message: `${slides.length} slides (ideal range is 6–8 slides).`,
      });
    } else {
      checks.push({
        key: "carousel_slide_count",
        label: "Carousel Slide Count",
        status: "fail",
        message: `${slides.length} slides found; Carousels require 6–8 slides.`,
      });
    }

    const hasCover = slides.some((s) => s.slideRole === "cover");
    const hasCta = slides.some((s) => s.slideRole === "cta");
    checks.push({
      key: "carousel_narrative_arc",
      label: "Carousel Narrative Arc",
      status: hasCover && hasCta ? "pass" : "warn",
      message:
        hasCover && hasCta
          ? "Includes cover slide and closing CTA slide."
          : "Add both a cover slide and a closing CTA slide for stronger retention.",
    });
  } else {
    const slides = content.structuredPayload.slides;
    checks.push({
      key: "single_image_structure",
      label: "Single-Image Structure",
      status: slides.length === 1 ? "pass" : "fail",
      message:
        slides.length === 1
          ? "1 focused single-image layout ready for rendering."
          : `Expected 1 slide for single-image post, found ${slides.length}.`,
    });
  }

  // 2. Hook check
  const hookLen = (content.hook ?? "").trim().length;
  checks.push({
    key: "hook_clarity",
    label: "Opening Hook",
    status: hookLen >= 15 && hookLen <= 180 ? "pass" : hookLen > 0 ? "warn" : "fail",
    message:
      hookLen >= 15 && hookLen <= 180
        ? "Clear, scannable opening hook."
        : hookLen > 0
          ? "Hook could be tightened for immediate scroll-stopping clarity."
          : "Missing opening hook.",
  });

  // 3. Caption check
  const capLen = content.caption.trim().length;
  checks.push({
    key: "caption_depth",
    label: "Caption Depth & Length",
    status:
      capLen >= 120 && capLen <= 2000
        ? "pass"
        : capLen >= 60 && capLen <= 2200
          ? "warn"
          : "fail",
    message:
      capLen >= 120 && capLen <= 2000
        ? `${capLen} characters — informative and within Instagram limits.`
        : `${capLen} characters (aim for 120–2000 characters).`,
  });

  // 4. Hashtags check
  const tags = normalizeHashtags(content.hashtags);
  checks.push({
    key: "hashtag_hygiene",
    label: "Hashtag Hygiene",
    status:
      tags.length >= 4 && tags.length <= 12
        ? "pass"
        : tags.length >= 1
          ? "warn"
          : "fail",
    message:
      tags.length >= 4 && tags.length <= 12
        ? `${tags.length} clean hashtags ready.`
        : `${tags.length} hashtags (recommended: 4–12 relevant tags).`,
  });

  // 5. CTA check
  const ctaLen = (content.cta ?? "").trim().length;
  checks.push({
    key: "cta_presence",
    label: "Call to Action",
    status: ctaLen >= 10 ? "pass" : "warn",
    message:
      ctaLen >= 10
        ? "Actionable educational CTA included."
        : "Consider adding a clear save/comment/practice CTA.",
  });

  // 6. Brand tone / anti-hype check
  const fullText = [
    content.title,
    content.hook ?? "",
    content.caption,
    content.cta ?? "",
  ].join(" ");
  const matchedHype = HYPE_PATTERNS.find((rx) => rx.test(fullText));
  checks.push({
    key: "brand_voice_integrity",
    label: "Learntagus Brand Voice",
    status: matchedHype ? "fail" : "pass",
    message: matchedHype
      ? "Detected clickbait or exaggerated claim; keep tone grounded and accurate."
      : "Grounded, technically accurate educational tone.",
  });

  let score = 0;
  const weight = 100 / checks.length;
  let hasFail = false;
  for (const c of checks) {
    if (c.status === "pass") score += weight;
    else if (c.status === "warn") score += weight * 0.65;
    else hasFail = true;
  }

  const overallScore = Math.round(score);
  return {
    overallScore,
    passed: !hasFail && overallScore >= 70,
    checks,
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Returns today's date string (YYYY-MM-DD) in Asia/Kolkata (IST).
 */
export function getTodayIstDate(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

const ROTATION_ORDER: ContentFormat[] = ["carousel", "reel", "single_image"];

/**
 * Selects the next primary daily format based on recent posts (most-recent first).
 * Guarantees we never repeat the immediately preceding format and balances all 3 formats.
 */
export function selectNextDailyFormat(recentFormats: ContentFormat[]): {
  recommendedFormat: ContentFormat;
  reason: string;
} {
  if (recentFormats.length === 0) {
    return {
      recommendedFormat: "carousel",
      reason: "Starting rotation with an educational Carousel for structured step-by-step clarity.",
    };
  }

  const lastFormat = recentFormats[0]!;
  const lastIdx = ROTATION_ORDER.indexOf(lastFormat);
  const nextInCycle = ROTATION_ORDER[(lastIdx + 1) % ROTATION_ORDER.length]!;

  // Count distribution across last 6 posts to prevent starvation
  const recentWindow = recentFormats.slice(0, 6);
  const counts: Record<ContentFormat, number> = {
    carousel: 0,
    reel: 0,
    single_image: 0,
  };
  for (const f of recentWindow) {
    counts[f] = (counts[f] ?? 0) + 1;
  }

  const candidates = ROTATION_ORDER.filter((f) => f !== lastFormat).sort(
    (a, b) => counts[a] - counts[b],
  );
  const chosen = candidates[0] ?? nextInCycle;

  const formatLabel: Record<ContentFormat, string> = {
    reel: "Instagram Reel (30–40s)",
    carousel: "Educational Carousel (6–8 slides)",
    single_image: "Single-Image Post",
  };

  return {
    recommendedFormat: chosen,
    reason: `Last post was ${formatLabel[lastFormat]}; rotating to ${formatLabel[chosen]} to maintain a balanced daily cadence.`,
  };
}
