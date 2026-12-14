export interface FetchedSourceItem {
  sourceId: string;
  sourceName: string;
  pillar: string;
  title: string;
  url: string | null;
  excerpt: string;
}

export interface ResearchSourceDescriptor {
  id: string;
  name: string;
  sourceType: "rss" | "documentation" | "curriculum" | "trend_query" | "manual_seed";
  url: string | null;
  pillar: string;
  reliabilityWeight: number;
}

function stripXmlTags(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string | null {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(regex);
  return match ? stripXmlTags(match[1]!) : null;
}

function extractAtomLink(block: string): string | null {
  const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  if (hrefMatch) return hrefMatch[1]!.trim();
  return extractTag(block, "link");
}

function parseRssOrAtom(
  xml: string,
  source: ResearchSourceDescriptor,
  maxItems = 4,
): FetchedSourceItem[] {
  const items: FetchedSourceItem[] = [];
  const itemMatches = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const entryMatches = xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const blocks = itemMatches.length > 0 ? itemMatches : entryMatches;

  for (const block of blocks.slice(0, maxItems)) {
    const title = extractTag(block, "title");
    if (!title) continue;
    const link = extractAtomLink(block) || source.url;
    const rawDesc =
      extractTag(block, "description") ||
      extractTag(block, "summary") ||
      extractTag(block, "content") ||
      title;
    const excerpt = rawDesc.slice(0, 320);

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      pillar: source.pillar,
      title: title.slice(0, 180),
      url: link,
      excerpt,
    });
  }

  return items;
}

export async function fetchEvidenceFromSources(
  sources: ResearchSourceDescriptor[],
): Promise<FetchedSourceItem[]> {
  const results = await Promise.all(
    sources.map(async (source): Promise<FetchedSourceItem[]> => {
      if (source.sourceType === "rss" && source.url) {
        try {
          const res = await fetch(source.url, {
            headers: {
              "User-Agent": "LearntagusSocialStudio/1.0 (+https://social.learntagus.com)",
              Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
            },
            signal: AbortSignal.timeout(6_000),
          });
          if (!res.ok) return [];
          const xml = await res.text();
          return parseRssOrAtom(xml, source, 4);
        } catch {
          return [];
        }
      }

      // Non-RSS curriculum, documentation, or manual seed sources provide structured anchor context
      return [
        {
          sourceId: source.id,
          sourceName: source.name,
          pillar: source.pillar,
          title: source.name,
          url: source.url,
          excerpt: `Configured ${source.sourceType} reference for pillar "${source.pillar}" (reliability ${source.reliabilityWeight}).`,
        },
      ];
    }),
  );

  return results.flat();
}
