import type {
  ContentSceneInput,
  ContentSlideInput,
} from "@workspace/content-schemas";

export const RENDER_FONT_OPTIONS = [
  { value: "DejaVu Sans", label: "DejaVu Sans (Default)" },
  { value: "DejaVu Sans Mono", label: "DejaVu Sans Mono (Default)" },
  { value: "Poppins", label: "Poppins" },
  { value: "Montserrat", label: "Montserrat" },
  { value: "Playfair Display", label: "Playfair Display" },
  { value: "Space Grotesk", label: "Space Grotesk" },
] as const;

export function normalizeRenderFont(raw: unknown): string {
  if (typeof raw !== "string") return "DejaVu Sans";
  const match = RENDER_FONT_OPTIONS.find(
    (f) => f.value.toLowerCase() === raw.trim().toLowerCase(),
  );
  return match ? match.value : "DejaVu Sans";
}

export const RENDER_THEME_OPTIONS = [
  { value: "light_editorial", label: "Theme: Clean Light (Default)" },
  { value: "dark_neon", label: "Theme: Dark Neon" },
  { value: "midnight_emerald", label: "Theme: Midnight Tech" },
  { value: "warm_cream", label: "Theme: Warm Paper" },
  { value: "royal_indigo", label: "Theme: Royal Indigo" },
] as const;

export type RenderThemeId = (typeof RENDER_THEME_OPTIONS)[number]["value"];

export function normalizeRenderTheme(raw: unknown): RenderThemeId {
  if (typeof raw !== "string") return "light_editorial";
  const match = RENDER_THEME_OPTIONS.find((t) => t.value === raw.trim());
  return match ? match.value : "light_editorial";
}

interface RenderPalette {
  bg: string;
  surface: string;
  border: string;
  ink: string;
  muted: string;
  subtle: string;
  red: string;
  redSoft: string;
  green: string;
  greenSoft: string;
  subtitleBg: string;
}

const THEME_PALETTES: Record<RenderThemeId, RenderPalette> = {
  light_editorial: {
    bg: "#FFFFFF",
    surface: "#F8FAFC",
    border: "#E5E7EB",
    ink: "#101828",
    muted: "#475467",
    subtle: "#667085",
    red: "#E5484D",
    redSoft: "#FEF2F2",
    green: "#16A36A",
    greenSoft: "#ECFDF3",
    subtitleBg: "#101828",
  },
  dark_neon: {
    bg: "#0B0F19",
    surface: "#111827",
    border: "#1F2937",
    ink: "#F9FAFB",
    muted: "#CBD5E1",
    subtle: "#94A3B8",
    red: "#38BDF8",
    redSoft: "#0C4A6E",
    green: "#A78BFA",
    greenSoft: "#3B0764",
    subtitleBg: "#020617",
  },
  midnight_emerald: {
    bg: "#0F172A",
    surface: "#1E293B",
    border: "#334155",
    ink: "#F8FAFC",
    muted: "#CBD5E1",
    subtle: "#94A3B8",
    red: "#10B981",
    redSoft: "#064E3B",
    green: "#F59E0B",
    greenSoft: "#451A03",
    subtitleBg: "#020617",
  },
  warm_cream: {
    bg: "#FAF7F2",
    surface: "#F3EDE2",
    border: "#E5DCCB",
    ink: "#1C1917",
    muted: "#57534E",
    subtle: "#78716C",
    red: "#EA580C",
    redSoft: "#FFEDD5",
    green: "#15803D",
    greenSoft: "#DCFCE7",
    subtitleBg: "#1C1917",
  },
  royal_indigo: {
    bg: "#1E1B4B",
    surface: "#2E2A6E",
    border: "#4338CA",
    ink: "#EEF2FF",
    muted: "#C7D2FE",
    subtle: "#A5B4FC",
    red: "#F472B6",
    redSoft: "#831843",
    green: "#38BDF8",
    greenSoft: "#0C4A6E",
    subtitleBg: "#0F0D2E",
  },
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length + 3) {
    const last = lines[maxLines - 1]!;
    lines[maxLines - 1] = last.slice(0, Math.max(0, maxCharsPerLine - 3)) + "...";
  }
  return lines;
}

function renderMultilineTspan(
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
): string {
  return lines
    .map(
      (line, idx) =>
        `<tspan x="${x}" y="${startY + idx * lineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join("");
}

function formatPillarLabel(pillar: string): string {
  return pillar
    .replace(/_/g, " ")
    .toUpperCase()
    .slice(0, 28);
}

/**
 * Generates a branded 1080x1350 SVG for a Carousel slide or Single-Image post.
 */
export function renderSlideSvg(params: {
  slide: ContentSlideInput;
  totalSlides: number;
  brandName: string;
  pillar: string;
  targetTakeaway?: string;
  fontFamily?: string;
  theme?: string;
}): string {
  const { slide, totalSlides, brandName, pillar, targetTakeaway } = params;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];
  const uiFont = escapeXml(normalizeRenderFont(params.fontFamily));
  const W = 1080;
  const H = 1350;
  const pad = 84;
  const isCover = slide.slideRole === "cover";
  const isCta = slide.slideRole === "cta";
  const isSummary = slide.slideRole === "summary";

  const accentColor = isCta || isSummary ? PALETTE.green : PALETTE.red;
  const accentSoft = isCta || isSummary ? PALETTE.greenSoft : PALETTE.redSoft;
  const roleLabel =
    slide.slideRole === "single"
      ? formatPillarLabel(pillar)
      : `${formatPillarLabel(pillar)}  •  ${slide.slideRole.toUpperCase()}`;

  const headlineFontSize = isCover ? 68 : 54;
  const headlineLineHeight = isCover ? 82 : 66;
  const headlineMaxChars = isCover ? 22 : 28;
  const headlineLines = wrapText(slide.headline, headlineMaxChars, isCover ? 5 : 3);
  const headlineStartY = isCover ? 340 : 275;

  const bodyLines = slide.bodyText
    ? wrapText(slide.bodyText, 40, slide.codeSnippet ? 6 : 10)
    : [];
  const bodyStartY =
    headlineStartY + headlineLines.length * headlineLineHeight + 48;

  const codeLines = slide.codeSnippet
    ? slide.codeSnippet
        .split("\n")
        .slice(0, 9)
        .map((l) => (l.length > 54 ? l.slice(0, 51) + "..." : l))
    : [];
  const codeBoxY = bodyStartY + Math.max(1, bodyLines.length) * 48 + 36;
  const codeBoxH = codeLines.length > 0 ? codeLines.length * 36 + 64 : 0;

  const takeawayLines =
    (isCover || isCta) && targetTakeaway
      ? wrapText(targetTakeaway, 44, 3)
      : [];

  const slideCounter =
    totalSlides > 1
      ? `${String(slide.slideIndex).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}`
      : "CHEAT SHEET";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <!-- Top brand accent strip -->
  <rect x="0" y="0" width="${W}" height="12" fill="${accentColor}" />

  <!-- Header row -->
  <rect x="${pad}" y="78" width="12" height="44" rx="2" fill="${accentColor}" />
  <text x="${pad + 28}" y="110" font-family="${uiFont}" font-size="26" font-weight="700" fill="${PALETTE.ink}" letter-spacing="1.5">${escapeXml(brandName.toUpperCase())}</text>

  <rect x="${W - pad - 210}" y="76" width="210" height="48" rx="24" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${W - pad - 105}" y="108" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.muted}">${escapeXml(slideCounter)}</text>

  <line x1="${pad}" y1="156" x2="${W - pad}" y2="156" stroke="${PALETTE.border}" stroke-width="2" />

  <!-- Role / Pillar pill -->
  <rect x="${pad}" y="186" width="${Math.min(540, roleLabel.length * 14 + 44)}" height="44" rx="6" fill="${accentSoft}" />
  <text x="${pad + 22}" y="215" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accentColor}">${escapeXml(roleLabel)}</text>

  <!-- Main Headline -->
  <text font-family="${uiFont}" font-size="${headlineFontSize}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad, headlineStartY, headlineLineHeight)}
  </text>

  ${
    bodyLines.length > 0
      ? `<text font-family="${uiFont}" font-size="33" font-weight="400" fill="${PALETTE.muted}">
    ${renderMultilineTspan(bodyLines, pad, bodyStartY, 48)}
  </text>`
      : ""
  }

  ${
    codeLines.length > 0
      ? `<!-- Code Snippet Card -->
  <rect x="${pad}" y="${codeBoxY}" width="${W - pad * 2}" height="${codeBoxH}" rx="14" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad}" y="${codeBoxY}" width="8" height="${codeBoxH}" rx="4" fill="${PALETTE.ink}" />
  <text font-family="DejaVu Sans Mono" font-size="23" fill="${PALETTE.ink}">
    ${renderMultilineTspan(codeLines, pad + 34, codeBoxY + 46, 36)}
  </text>`
      : ""
  }

  ${
    takeawayLines.length > 0 && codeLines.length === 0
      ? `<!-- Key Takeaway Callout -->
  <rect x="${pad}" y="${H - 360}" width="${W - pad * 2}" height="184" rx="14" fill="${accentSoft}" stroke="${accentColor}" stroke-width="2" />
  <text x="${pad + 32}" y="${H - 314}" font-family="DejaVu Sans Mono" font-size="19" font-weight="700" fill="${accentColor}">${isCta ? "NEXT STEP" : "KEY TAKEAWAY"}</text>
  <text font-family="${uiFont}" font-size="28" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(takeawayLines, pad + 32, H - 270, 40)}
  </text>`
      : ""
  }

  <!-- Footer -->
  <line x1="${pad}" y1="${H - 122}" x2="${W - pad}" y2="${H - 122}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad}" y="${H - 72}" font-family="DejaVu Sans Mono" font-size="21" fill="${PALETTE.subtle}">${escapeXml(brandName)}</text>
  <text x="${W - pad}" y="${H - 72}" text-anchor="end" font-family="${uiFont}" font-size="21" font-weight="600" fill="${accentColor}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "SWIPE →" : "SAVE FOR PREP"}</text>
</svg>`;
}

/**
 * Generates a branded 1080x1920 vertical SVG for a Reel Cover.
 */
export function renderReelCoverSvg(params: {
  coverHeadline: string;
  learningObjective: string;
  brandName: string;
  pillar: string;
  durationSec: number;
  fontFamily?: string;
  theme?: string;
}): string {
  const W = 1080;
  const H = 1920;
  const pad = 88;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];
  const uiFont = escapeXml(normalizeRenderFont(params.fontFamily));
  const headlineLines = wrapText(params.coverHeadline, 18, 5);
  const objectiveLines = wrapText(params.learningObjective, 34, 4);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="0" y="0" width="${W}" height="16" fill="${PALETTE.red}" />

  <!-- Top Brand Header -->
  <rect x="${pad}" y="120" width="14" height="48" rx="2" fill="${PALETTE.red}" />
  <text x="${pad + 32}" y="156" font-family="${uiFont}" font-size="30" font-weight="700" fill="${PALETTE.ink}" letter-spacing="2">${escapeXml(params.brandName.toUpperCase())}</text>

  <rect x="${W - pad - 240}" y="118" width="240" height="52" rx="26" fill="${PALETTE.redSoft}" />
  <text x="${W - pad - 120}" y="152" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.red}">REEL  •  ${Math.round(params.durationSec)}S</text>

  <!-- Pillar Pill -->
  <rect x="${pad}" y="420" width="${Math.min(520, formatPillarLabel(params.pillar).length * 16 + 48)}" height="52" rx="8" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad + 24}" y="454" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.muted}">${escapeXml(formatPillarLabel(params.pillar))}</text>

  <!-- Hero Cover Headline -->
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad, 575, 96)}
  </text>

  <!-- Learning Objective Card -->
  <rect x="${pad}" y="1180" width="${W - pad * 2}" height="280" rx="18" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad}" y="1180" width="10" height="280" rx="5" fill="${PALETTE.green}" />
  <text x="${pad + 38}" y="1236" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.green}">WHAT YOU WILL LEARN</text>
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">
    ${renderMultilineTspan(objectiveLines, pad + 38, 1296, 48)}
  </text>

  <!-- Bottom Footer -->
  <line x1="${pad}" y1="${H - 180}" x2="${W - pad}" y2="${H - 180}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad}" y="${H - 118}" font-family="DejaVu Sans Mono" font-size="24" fill="${PALETTE.subtle}">${escapeXml(params.brandName)}</text>
</svg>`;
}

/**
 * Generates a branded 1080x1920 vertical SVG frame for an individual Reel scene.
 */
export function renderReelSceneSvg(params: {
  scene: ContentSceneInput;
  totalScenes: number;
  brandName: string;
  pillar: string;
  fontFamily?: string;
  theme?: string;
}): string {
  const { scene, totalScenes, brandName, pillar } = params;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];
  const uiFont = escapeXml(normalizeRenderFont(params.fontFamily));
  const W = 1080;
  const H = 1920;
  const pad = 84;
  const isFinal = scene.sceneIndex === totalScenes;
  const accent = isFinal ? PALETTE.green : PALETTE.red;
  const accentSoft = isFinal ? PALETTE.greenSoft : PALETTE.redSoft;

  const progressWidth = Math.round(((W - pad * 2) * scene.sceneIndex) / Math.max(1, totalScenes));
  const heroText = scene.onScreenText?.trim() || scene.subtitleText;
  const heroLines = wrapText(heroText, 20, 4);
  const narrationLines = wrapText(scene.narrationText, 36, 6);
  const subtitleLines = wrapText(scene.subtitleText, 36, 3);
  const cueLines = scene.visualCue ? wrapText(scene.visualCue, 42, 3) : [];

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="0" y="0" width="${W}" height="14" fill="${accent}" />

  <!-- Top Brand & Scene Progress -->
  <text x="${pad}" y="130" font-family="${uiFont}" font-size="28" font-weight="700" fill="${PALETTE.ink}" letter-spacing="1.5">${escapeXml(brandName.toUpperCase())}</text>
  <text x="${W - pad}" y="130" text-anchor="end" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="${PALETTE.muted}">SCENE ${String(scene.sceneIndex).padStart(2, "0")} / ${String(totalScenes).padStart(2, "0")}</text>

  <!-- Progress Track -->
  <rect x="${pad}" y="158" width="${W - pad * 2}" height="8" rx="4" fill="${PALETTE.border}" />
  <rect x="${pad}" y="158" width="${progressWidth}" height="8" rx="4" fill="${accent}" />

  <!-- Pillar Badge -->
  <rect x="${pad}" y="220" width="${Math.min(480, formatPillarLabel(pillar).length * 15 + 44)}" height="46" rx="8" fill="${accentSoft}" />
  <text x="${pad + 22}" y="250" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${escapeXml(formatPillarLabel(pillar))}</text>

  <!-- On-Screen Hero Key Point -->
  <text font-family="${uiFont}" font-size="68" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(heroLines, pad, 390, 84)}
  </text>

  <!-- Educational Explanation Card -->
  <rect x="${pad}" y="790" width="${W - pad * 2}" height="430" rx="20" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad}" y="790" width="10" height="430" rx="5" fill="${accent}" />
  <text x="${pad + 38}" y="848" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${PALETTE.subtle}">EXPLANATION</text>
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.ink}">
    ${renderMultilineTspan(narrationLines, pad + 38, 908, 48)}
  </text>

  ${
    cueLines.length > 0
      ? `<text x="${pad}" y="1288" font-family="DejaVu Sans Mono" font-size="20" fill="${PALETTE.subtle}">VISUAL FOCUS</text>
  <text font-family="${uiFont}" font-size="26" fill="${PALETTE.muted}">
    ${renderMultilineTspan(cueLines, pad, 1330, 38)}
  </text>`
      : ""
  }

  <!-- High-Contrast Timed Subtitle Bar (Instagram Safe Zone) -->
  <rect x="${pad}" y="1480" width="${W - pad * 2}" height="210" rx="18" fill="${PALETTE.subtitleBg}" />
  <text font-family="${uiFont}" font-size="34" font-weight="600" fill="#FFFFFF" text-anchor="middle">
    ${subtitleLines
      .map(
        (line, idx) =>
          `<tspan x="${W / 2}" y="${1552 + idx * 48}">${escapeXml(line)}</tspan>`,
      )
      .join("")}
  </text>

  <!-- Footer -->
  <text x="${W / 2}" y="${H - 120}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" fill="${PALETTE.subtle}">${escapeXml(brandName)}</text>
</svg>`;
}
