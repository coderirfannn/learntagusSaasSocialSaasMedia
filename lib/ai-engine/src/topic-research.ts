import { z } from "zod/v4";
import type { AIProvider, SupportedAIProvider } from "./provider";
import type { FetchedSourceItem } from "./source-fetcher";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "how",
  "why",
  "what",
  "when",
  "that",
  "this",
  "from",
  "into",
  "your",
  "you",
  "are",
  "in",
  "of",
  "to",
  "a",
  "an",
  "on",
  "vs",
  "explained",
  "guide",
]);

export function normalizeTopicSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 110);
}

function tokenizeTopic(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok)),
  );
}

export function computeTopicSimilarity(titleA: string, titleB: string): number {
  const setA = tokenizeTopic(titleA);
  const setB = tokenizeTopic(titleB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface TopicScores {
  relevance: number;
  educational: number;
  originality: number;
  evidence: number;
  brandFit: number;
}

/**
 * Deterministic 5-factor composite score (0.00 - 10.00):
 * - Relevance: 25%
 * - Educational value: 25%
 * - Brand relevance/fit: 20%
 * - Originality: 15%
 * - Evidence quality: 15%
 */
export function computeCompositeScore(scores: TopicScores): number {
  const clamp = (v: number) => Math.max(0, Math.min(10, v));
  const weighted =
    clamp(scores.relevance) * 0.25 +
    clamp(scores.educational) * 0.25 +
    clamp(scores.brandFit) * 0.2 +
    clamp(scores.originality) * 0.15 +
    clamp(scores.evidence) * 0.15;
  return Math.round(weighted * 100) / 100;
}

const CandidateEvidenceSchema = z.object({
  sourceTitle: z.string().min(2).max(200),
  sourceUrl: z.string().nullable().optional(),
  excerpt: z.string().min(10).max(500),
  sourceId: z.string().nullable().optional(),
});

const CandidateTopicSchema = z.object({
  title: z.string().min(6).max(160),
  pillar: z.string().min(2).max(60),
  summary: z.string().min(20).max(600),
  recommendedFormat: z.enum(["reel", "carousel", "single_image"]),
  scores: z.object({
    relevance: z.number().min(0).max(10),
    educational: z.number().min(0).max(10),
    originality: z.number().min(0).max(10),
    evidence: z.number().min(0).max(10),
    brandFit: z.number().min(0).max(10),
  }),
  evidence: z.array(CandidateEvidenceSchema).min(1).max(3),
});

const DiscoveryResponseSchema = z.object({
  topics: z.array(CandidateTopicSchema).min(1).max(10),
});

export interface DiscoverTopicsInput {
  brandName: string;
  voiceGuidelines: string;
  targetAudience: string;
  allowedPillars: Array<{ key: string; label: string }>;
  pillarFocus?: string | null;
  maxTopics: number;
  existingTopics: Array<{ title: string; normalizedSlug: string }>;
  sourceItems: FetchedSourceItem[];
}

export interface DiscoveredTopicCandidate {
  title: string;
  normalizedSlug: string;
  pillar: string;
  summary: string;
  recommendedFormat: "reel" | "carousel" | "single_image";
  scores: TopicScores;
  compositeScore: number;
  isDuplicate: boolean;
  duplicateReason?: string;
  evidence: Array<{
    sourceId: string | null;
    sourceTitle: string;
    sourceUrl: string | null;
    excerpt: string;
  }>;
}

export interface DiscoverTopicsOutput {
  candidates: DiscoveredTopicCandidate[];
  providerUsed: SupportedAIProvider;
  modelUsed: string;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;
  return JSON.parse(candidate);
}

export class TopicResearchService {
  constructor(private readonly provider: AIProvider) {}

  async discoverTopics(
    input: DiscoverTopicsInput,
  ): Promise<DiscoverTopicsOutput> {
    const pillarList = input.allowedPillars
      .map((p) => `- ${p.key}: ${p.label}`)
      .join("\n");

    const sourceContext =
      input.sourceItems.length > 0
        ? input.sourceItems
            .slice(0, 18)
            .map(
              (s, idx) =>
                `[${idx + 1}] sourceId="${s.sourceId}" | pillar="${s.pillar}" | source="${s.sourceName}" | title="${s.title}" | url="${s.url ?? ""}"\n    excerpt: ${s.excerpt}`,
            )
            .join("\n")
        : "No external RSS items returned; draw from authoritative CS, DSA, web dev, and placement interview fundamentals and cite official documentation URLs (e.g., mdn, web.dev, react.dev, postgresql.org).";

    const existingList =
      input.existingTopics.length > 0
        ? input.existingTopics
            .slice(0, 40)
            .map((t) => `- ${t.title} (${t.normalizedSlug})`)
            .join("\n")
        : "None yet.";

    const systemPrompt = `You are the Principal Educational Content Researcher for ${input.brandName} Social Studio (Instagram educational brand for Indian CS students, placement aspirants, and software engineers).

Your job is to propose high-signal, original, technically accurate Instagram educational topics backed by real evidence.

Rules:
1. Return ONLY valid JSON matching the exact schema requested. No markdown prose outside JSON.
2. Focus strictly on the allowed Learntagus pillars:
${pillarList}
${input.pillarFocus ? `3. Prioritize pillar "${input.pillarFocus}" for this run.` : "3. Balance across the allowed pillars."}
4. Choose recommendedFormat deliberately:
   - "reel" (30-40s fast visual breakdown, common misconception, mental model)
   - "carousel" (6-8 slides step-by-step algorithm walkthrough, architecture comparison, interview cheat sheet)
   - "single_image" (high-retention visual diagram, complexity chart, crisp takeaway)
5. Never duplicate or rephrase any topic from the existing topics list.
6. Score each topic honestly from 0.0 to 10.0 on: relevance, educational, originality, evidence, brandFit.
7. Every topic must include 1-2 grounded evidence entries referencing the provided sources (copy sourceId and sourceUrl when matched) or authoritative official documentation.`;

    const userPrompt = `Brand Voice: ${input.voiceGuidelines}
Target Audience: ${input.targetAudience}
Requested Topics Count: ${input.maxTopics}

Existing Topics (DO NOT REPEAT):
${existingList}

Live Research Source Context:
${sourceContext}

Return a JSON object with this exact shape:
{
  "topics": [
    {
      "title": "Concise, specific educational topic title",
      "pillar": "one of the allowed pillar keys",
      "summary": "2-3 sentence educational angle and why students/developers care",
      "recommendedFormat": "reel" | "carousel" | "single_image",
      "scores": {
        "relevance": 8.5,
        "educational": 9.0,
        "originality": 7.8,
        "evidence": 8.2,
        "brandFit": 9.1
      },
      "evidence": [
        {
          "sourceId": "matching sourceId from context or null",
          "sourceTitle": "Source title",
          "sourceUrl": "https://... or null",
          "excerpt": "Concise factual takeaway or reference note"
        }
      ]
    }
  ]
}`;

    const completion = await this.provider.completeJson({
      systemPrompt,
      userPrompt,
      maxTokens: 8192,
    });

    const parsedJson = extractJsonObject(completion.content);
    const validated = DiscoveryResponseSchema.parse(parsedJson);

    const allowedPillarKeys = new Set(input.allowedPillars.map((p) => p.key));
    const fallbackPillar =
      input.pillarFocus && allowedPillarKeys.has(input.pillarFocus)
        ? input.pillarFocus
        : (input.allowedPillars[0]?.key ?? "dsa");

    const knownSourceIds = new Set(input.sourceItems.map((s) => s.sourceId));
    const seenSlugs = new Set(input.existingTopics.map((t) => t.normalizedSlug));
    const seenTitles = input.existingTopics.map((t) => t.title);

    const candidates: DiscoveredTopicCandidate[] = [];

    for (const item of validated.topics.slice(0, input.maxTopics)) {
      const normalizedSlug = normalizeTopicSlug(item.title);
      const pillar = allowedPillarKeys.has(item.pillar)
        ? item.pillar
        : fallbackPillar;

      let isDuplicate = false;
      let duplicateReason: string | undefined;

      if (!normalizedSlug || seenSlugs.has(normalizedSlug)) {
        isDuplicate = true;
        duplicateReason = "Exact normalized slug already exists";
      } else {
        for (const existingTitle of seenTitles) {
          const sim = computeTopicSimilarity(item.title, existingTitle);
          if (sim >= 0.6) {
            isDuplicate = true;
            duplicateReason = `High overlap (${Math.round(sim * 100)}%) with "${existingTitle}"`;
            break;
          }
        }
      }

      if (!isDuplicate) {
        seenSlugs.add(normalizedSlug);
        seenTitles.push(item.title);
      }

      const compositeScore = computeCompositeScore(item.scores);

      candidates.push({
        title: item.title.trim(),
        normalizedSlug: normalizedSlug || `topic-${Date.now()}`,
        pillar,
        summary: item.summary.trim(),
        recommendedFormat: item.recommendedFormat,
        scores: item.scores,
        compositeScore,
        isDuplicate,
        duplicateReason,
        evidence: item.evidence.map((ev) => ({
          sourceId:
            ev.sourceId && knownSourceIds.has(ev.sourceId) ? ev.sourceId : null,
          sourceTitle: ev.sourceTitle.trim(),
          sourceUrl:
            ev.sourceUrl && /^https?:\/\//i.test(ev.sourceUrl)
              ? ev.sourceUrl.trim()
              : null,
          excerpt: ev.excerpt.trim(),
        })),
      });
    }

    return {
      candidates,
      providerUsed: completion.provider,
      modelUsed: completion.model,
    };
  }
}
