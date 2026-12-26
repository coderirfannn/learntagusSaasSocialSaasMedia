import {
  type ContentFormat,
  type ContentSceneInput,
  type ContentSlideInput,
  type ContentVersionContent,
  type QaReport,
  ContentVersionContentSchema,
  computeContentHash,
  evaluateContentQuality,
  normalizeHashtags,
} from "@workspace/content-schemas";
import type { AIProvider, SupportedAIProvider } from "./provider";

export interface ContentGenerationEvidence {
  sourceTitle: string;
  sourceUrl: string | null;
  excerpt: string;
}

export interface GenerateContentInput {
  brandName: string;
  targetAudience: string;
  tone: string;
  format: ContentFormat;
  topic: {
    title: string;
    pillar: string;
    summary: string;
  };
  evidence: ContentGenerationEvidence[];
  editorInstructions?: string | null;
  previousVersionSummary?: {
    title: string;
    hook: string | null;
    caption: string;
  } | null;
}

export interface GenerateContentOutput {
  content: ContentVersionContent;
  contentHash: string;
  qaReport: QaReport;
  providerUsed: SupportedAIProvider;
  modelUsed: string;
  usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  return JSON.parse(candidate);
}

function normalizeScenes(rawScenes: unknown[]): ContentSceneInput[] {
  let cursorMs = 0;
  return rawScenes.slice(0, 8).map((item, idx) => {
    const obj = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    const rawDuration = Number(obj["durationMs"] ?? obj["duration_ms"] ?? 6000);
    const durationMs = Number.isFinite(rawDuration)
      ? Math.max(2000, Math.min(15000, Math.round(rawDuration)))
      : 6000;
    const narrationText = String(
      obj["narrationText"] ?? obj["narration_text"] ?? obj["narration"] ?? "",
    ).trim();
    const subtitleText = String(
      obj["subtitleText"] ??
        obj["subtitle_text"] ??
        obj["subtitle"] ??
        narrationText,
    )
      .trim()
      .slice(0, 240);

    const scene: ContentSceneInput = {
      sceneIndex: idx + 1,
      startMs: cursorMs,
      durationMs,
      narrationText: narrationText || `Scene ${idx + 1} explanation`,
      subtitleText: subtitleText || narrationText || `Scene ${idx + 1}`,
      onScreenText: obj["onScreenText"]
        ? String(obj["onScreenText"]).trim().slice(0, 180)
        : obj["on_screen_text"]
          ? String(obj["on_screen_text"]).trim().slice(0, 180)
          : null,
      visualCue: obj["visualCue"]
        ? String(obj["visualCue"]).trim().slice(0, 350)
        : obj["visual_cue"]
          ? String(obj["visual_cue"]).trim().slice(0, 350)
          : null,
    };
    cursorMs += durationMs;
    return scene;
  });
}

const VALID_SLIDE_ROLES = new Set([
  "cover",
  "explanation",
  "example",
  "summary",
  "cta",
  "single",
]);

function normalizeSlides(
  rawSlides: unknown[],
  format: ContentFormat,
): ContentSlideInput[] {
  const maxSlides = format === "single_image" ? 1 : 9;
  return rawSlides.slice(0, maxSlides).map((item, idx, arr) => {
    const obj = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    const rawRole = String(
      obj["slideRole"] ?? obj["slide_role"] ?? obj["role"] ?? "",
    )
      .trim()
      .toLowerCase();

    let slideRole: ContentSlideInput["slideRole"];
    if (format === "single_image") {
      slideRole = "single";
    } else if (VALID_SLIDE_ROLES.has(rawRole) && rawRole !== "single") {
      slideRole = rawRole as ContentSlideInput["slideRole"];
    } else if (idx === 0) {
      slideRole = "cover";
    } else if (idx === arr.length - 1) {
      slideRole = "cta";
    } else if (idx === arr.length - 2) {
      slideRole = "summary";
    } else {
      slideRole = "explanation";
    }

    return {
      slideIndex: idx + 1,
      slideRole,
      headline: String(obj["headline"] ?? obj["title"] ?? `Slide ${idx + 1}`)
        .trim()
        .slice(0, 160),
      bodyText: obj["bodyText"]
        ? String(obj["bodyText"]).trim().slice(0, 900)
        : obj["body_text"]
          ? String(obj["body_text"]).trim().slice(0, 900)
          : null,
      codeSnippet: obj["codeSnippet"]
        ? String(obj["codeSnippet"]).slice(0, 1200)
        : obj["code_snippet"]
          ? String(obj["code_snippet"]).slice(0, 1200)
          : null,
      visualNotes: obj["visualNotes"]
        ? String(obj["visualNotes"]).trim().slice(0, 400)
        : obj["visual_notes"]
          ? String(obj["visual_notes"]).trim().slice(0, 400)
          : null,
    };
  });
}

export class ContentGenerationService {
  constructor(private readonly provider: AIProvider) {}

  async generate(input: GenerateContentInput): Promise<GenerateContentOutput> {
    const evidenceBlock =
      input.evidence.length > 0
        ? input.evidence
            .slice(0, 6)
            .map(
              (ev, i) =>
                `[${i + 1}] ${ev.sourceTitle}${ev.sourceUrl ? ` (${ev.sourceUrl})` : ""}\n    ${ev.excerpt}`,
            )
            .join("\n")
        : "No external citations attached; ground all technical statements in standard CS, DSA, and web engineering documentation.";

    const formatSpec =
      input.format === "reel"
        ? `FORMAT: Instagram Reel & YouTube Short (1080x1920 vertical video).
- Produce EXACTLY 6 scenes (must be 5-7 scenes).
- Total duration across all scenes MUST be between 30000 and 36000 milliseconds (30-36 seconds, fast-paced for high retention).
- Scene 1 MUST be a fast 3000-4500ms pattern-interrupt hook (<= 12 spoken words, immediate curiosity or common mistake) so viewers do not swipe away in the first 2 seconds.
- Scenes 2-6: 4500-6500ms each, tight and punchy with zero filler.
- Each scene needs: sceneIndex (1..N), startMs (cumulative), durationMs (3000-6500ms), narrationText (spoken voiceover, crisp & conversational), subtitleText (tight on-screen captions, <= 100 chars), onScreenText (bold 3-5 word visual hook), visualCue (diagram/code/highlight cue).
- "slides" MUST be an empty array [].`
        : input.format === "carousel"
          ? `FORMAT: Instagram Educational Carousel (1080x1350).
- Produce EXACTLY 7 slides (must be 6-8 slides).
- Slide 1 role="cover", Slides 2-5 roles="explanation" or "example" (include concise codeSnippet where helpful), Slide 6 role="summary", Slide 7 role="cta".
- Each slide needs: slideIndex (1..N), slideRole, headline (sharp, <= 90 chars), bodyText (clear, scannable, <= 320 chars), codeSnippet (optional short code block or null), visualNotes (layout/diagram cue for Learntagus light-theme #FFFFFF/#101828/#E5484D/#16A36A template).
- "scenes" MUST be an empty array [].`
          : `FORMAT: Single-Image Educational Post (1080x1350).
- Produce EXACTLY 1 slide with slideIndex=1 and slideRole="single".
- Include a punchy headline, high-value bodyText (cheat sheet, mental model, or comparison), optional concise codeSnippet, and visualNotes.
- "scenes" MUST be an empty array [].`;

    const revisionBlock = input.editorInstructions
      ? `\nEDITOR REVISION INSTRUCTIONS (prioritize these carefully):\n${input.editorInstructions}\n`
      : "";

    const previousBlock = input.previousVersionSummary
      ? `\nPREVIOUS VERSION CONTEXT (improve upon this rather than repeating verbatim):\nTitle: ${input.previousVersionSummary.title}\nHook: ${input.previousVersionSummary.hook ?? ""}\nCaption: ${input.previousVersionSummary.caption.slice(0, 400)}\n`
      : "";

    const systemPrompt = `You are the Lead Curriculum & Social Media Editor for ${input.brandName} (an educational tech brand teaching programming, DSA, web development, CS fundamentals, and placement preparation).
Audience: ${input.targetAudience}
Brand tone: ${input.tone}
Brand rules:
- Technically accurate, crystal clear, zero fluff, zero clickbait or exaggerated job guarantees.
- Write for ambitious CS students and early-career developers in India and globally.
- Return STRICT valid JSON only, with no markdown prose outside the JSON object.`;

    const userPrompt = `Create a complete Instagram ${input.format} draft for the following researched topic:

TOPIC: ${input.topic.title}
PILLAR: ${input.topic.pillar}
SUMMARY: ${input.topic.summary}

EVIDENCE & REFERENCES:
${evidenceBlock}
${previousBlock}${revisionBlock}
${formatSpec}

Return a single JSON object matching this exact schema:
{
  "title": "${input.format === "reel" ? "Punchy, curiosity-driven SEO title (35-52 chars so it never truncates on YouTube Shorts mobile feed; front-load primary keyword)" : "SEO-friendly, high-CTR title (45-80 chars, front-loaded with primary search keywords)"}",
  "hook": "Scroll-stopping opening line (25-140 chars)",
  "caption": "SEO-optimized caption for Instagram Search and YouTube Shorts description: start with a keyword-rich hook line, use scannable line breaks, naturally weave in 3-5 searchable topic keywords + concrete technical takeaways, and end with a save/comment/subscribe CTA (350-1200 chars, no hashtags inside caption)",
  "hashtags": ["5-9 high-intent searchable niche & topic hashtags (e.g. #SystemDesign, #ReactJS, #CodingInterview); also used as YouTube tags"],
  "cta": "Clear educational call to action (e.g., Save this for interview prep and comment which pattern tripped you up)",
  "structuredPayload": {
    "format": "${input.format}",
    "coverHeadline": "High-contrast cover headline (<= 90 chars)",
    "learningObjective": "What the learner will understand after viewing",
    "targetTakeaway": "One memorable rule of thumb they will retain",
    "scenes": [],
    "slides": []
  }
}`;

    const completion = await this.provider.completeJson({
      systemPrompt,
      userPrompt,
      maxTokens: 4096,
    });

    const parsed = extractJsonObject(completion.content) as Record<
      string,
      unknown
    >;
    const rawPayload = (
      parsed["structuredPayload"] &&
      typeof parsed["structuredPayload"] === "object"
        ? parsed["structuredPayload"]
        : {}
    ) as Record<string, unknown>;

    const scenes =
      input.format === "reel"
        ? normalizeScenes(
            Array.isArray(rawPayload["scenes"]) ? rawPayload["scenes"] : [],
          )
        : [];
    const slides =
      input.format !== "reel"
        ? normalizeSlides(
            Array.isArray(rawPayload["slides"]) ? rawPayload["slides"] : [],
            input.format,
          )
        : [];

    const rawTags = Array.isArray(parsed["hashtags"])
      ? parsed["hashtags"].map((t) => String(t))
      : ["#Learntagus", "#Programming", "#ComputerScience"];

    const normalizedInput: ContentVersionContent =
      ContentVersionContentSchema.parse({
        format: input.format,
        title: String(parsed["title"] ?? input.topic.title).trim(),
        hook: parsed["hook"] ? String(parsed["hook"]).trim() : null,
        caption: String(parsed["caption"] ?? input.topic.summary).trim(),
        hashtags: normalizeHashtags(
          rawTags.some((t) => t.toLowerCase().includes("learntagus"))
            ? rawTags
            : ["#Learntagus", ...rawTags],
        ),
        cta: parsed["cta"] ? String(parsed["cta"]).trim() : null,
        structuredPayload: {
          format: input.format,
          coverHeadline: String(
            rawPayload["coverHeadline"] ?? parsed["title"] ?? input.topic.title,
          ).trim(),
          learningObjective: String(
            rawPayload["learningObjective"] ?? input.topic.summary,
          ).trim(),
          targetTakeaway: String(
            rawPayload["targetTakeaway"] ??
              parsed["hook"] ??
              input.topic.summary,
          ).trim(),
          scenes,
          slides,
        },
      });

    const contentHash = computeContentHash(normalizedInput);
    const qaReport = evaluateContentQuality(normalizedInput);

    return {
      content: normalizedInput,
      contentHash,
      qaReport,
      providerUsed: completion.provider,
      modelUsed: completion.model,
      usage: completion.usage,
    };
  }
}
