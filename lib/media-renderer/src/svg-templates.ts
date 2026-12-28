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
  { value: "Caveat", label: "Caveat (Handwritten)" },
] as const;

export function normalizeRenderFont(raw: unknown): string {
  if (typeof raw !== "string") return "DejaVu Sans";
  const match = RENDER_FONT_OPTIONS.find(
    (f) => f.value.toLowerCase() === raw.trim().toLowerCase(),
  );
  return match ? match.value : "DejaVu Sans";
}

export const RENDER_TEMPLATE_OPTIONS = [
  { value: "editorial_default", label: "Template: Editorial Classic (Default)" },
  { value: "radar_badge", label: "Template: Radar Badge" },
  { value: "learner_notes", label: "Template: Learner Notes" },
  { value: "paper_clip", label: "Template: Paper Clip Note" },
  { value: "minimal_serif", label: "Template: Minimalist Quote" },
  { value: "handwritten_accent", label: "Template: Handwritten Accent" },
  { value: "blueprint_grid", label: "Template: Blueprint Grid" },
  { value: "split_banner", label: "Template: Bold Split Banner" },
  { value: "terminal_card", label: "Template: Code Terminal" },
  { value: "bento_highlight", label: "Template: Bento Highlight" },
  { value: "glass_aurora", label: "Template: Glassmorphism Aurora" },
  { value: "magazine_kinetic", label: "Template: Kinetic Magazine" },
  { value: "kinetic_story_cards", label: "Template: Kinetic Story Cards" },
] as const;

export type RenderTemplateId = (typeof RENDER_TEMPLATE_OPTIONS)[number]["value"];

export function normalizeRenderTemplate(raw: unknown): RenderTemplateId {
  if (typeof raw !== "string") return "editorial_default";
  const match = RENDER_TEMPLATE_OPTIONS.find((t) => t.value === raw.trim());
  return match ? match.value : "editorial_default";
}

export const RENDER_THEME_OPTIONS = [
  { value: "light_editorial", label: "Theme: Clean Light (Default)" },
  { value: "dark_neon", label: "Theme: Dark Neon" },
  { value: "midnight_emerald", label: "Theme: Midnight Tech" },
  { value: "warm_cream", label: "Theme: Warm Paper" },
  { value: "royal_indigo", label: "Theme: Royal Indigo" },
  { value: "paper_cobalt", label: "Theme: Paper & Cobalt" },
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
  paper_cobalt: {
    bg: "#F8F7F4",
    surface: "#F1EFEA",
    border: "#E2DFD7",
    ink: "#111827",
    muted: "#374151",
    subtle: "#6B7280",
    red: "#1D4ED8",
    redSoft: "#DBEAFE",
    green: "#0F766E",
    greenSoft: "#CCFBF1",
    subtitleBg: "#111827",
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

function renderConcentricRings(cx: number, cy: number, stroke: string, opacity = 0.08): string {
  return `<g fill="none" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="28">
    <circle cx="${cx}" cy="${cy}" r="180" />
    <circle cx="${cx}" cy="${cy}" r="300" />
    <circle cx="${cx}" cy="${cy}" r="420" />
  </g>`;
}

function renderSplitAccentHeadline(
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  inkColor: string,
  accentColor: string,
): string {
  const splitIdx = Math.max(1, Math.floor(lines.length / 2));
  return lines
    .map((line, idx) => {
      const fill = idx >= splitIdx ? accentColor : inkColor;
      return `<tspan x="${x}" y="${startY + idx * lineHeight}" fill="${fill}">${escapeXml(line)}</tspan>`;
    })
    .join("");
}

function renderCenteredMultilineTspan(
  lines: string[],
  cx: number,
  startY: number,
  lineHeight: number,
): string {
  return lines
    .map(
      (line, idx) =>
        `<tspan x="${cx}" y="${startY + idx * lineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join("");
}

function renderBrandHeaderText(params: {
  x: number;
  y: number;
  brandName: string;
  logoUrl?: string | null;
  fontFamily: string;
  fontSize: number;
  fill: string;
  letterSpacing?: string;
  logoSize?: number;
}): string {
  const { x, y, brandName, logoUrl, fontFamily, fontSize, fill, letterSpacing = "1.5", logoSize = 42 } = params;
  const cleanLogo = typeof logoUrl === "string" && logoUrl.startsWith("data:image/") ? logoUrl : null;
  if (!cleanLogo) {
    return `<text x="${x}" y="${y}" font-family="${fontFamily}" font-size="${fontSize}" font-weight="700" fill="${fill}" letter-spacing="${letterSpacing}">${escapeXml(brandName.toUpperCase())}</text>`;
  }
  const logoY = y - Math.round(logoSize * 0.78);
  return `<image href="${escapeXml(cleanLogo)}" x="${x}" y="${logoY}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet" />
  <text x="${x + logoSize + 14}" y="${y}" font-family="${fontFamily}" font-size="${fontSize}" font-weight="700" fill="${fill}" letter-spacing="${letterSpacing}">${escapeXml(brandName.toUpperCase())}</text>`;
}

function renderAltSlideTemplate(params: {
  templateId: Exclude<RenderTemplateId, "editorial_default">;
  slide: ContentSlideInput;
  totalSlides: number;
  brandName: string;
  pillar: string;
  targetTakeaway?: string;
  uiFont: string;
  PALETTE: RenderPalette;
  logoUrl?: string | null;
}): string {
  const { templateId, slide, totalSlides, brandName, pillar, targetTakeaway, uiFont, PALETTE, logoUrl } = params;
  const W = 1080;
  const H = 1350;
  const pad = 84;
  const isCover = slide.slideRole === "cover";
  const isCta = slide.slideRole === "cta";
  const accent = isCta ? PALETTE.green : PALETTE.red;
  const accentSoft = isCta ? PALETTE.greenSoft : PALETTE.redSoft;
  const counter = totalSlides > 1 ? `${String(slide.slideIndex).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}` : "SINGLE POST";
  const headlineLines = wrapText(slide.headline, isCover ? 19 : 24, 4);
  const bodyLines = slide.bodyText ? wrapText(slide.bodyText, 38, slide.codeSnippet ? 5 : 8) : [];
  const codeLines = slide.codeSnippet ? slide.codeSnippet.split("\n").slice(0, 7).map((l) => (l.length > 50 ? l.slice(0, 47) + "..." : l)) : [];
  const takeawayText = (isCover || isCta) && targetTakeaway ? targetTakeaway : "";
  const bodyY = 300 + headlineLines.length * 76 + 36;
  const codeY = bodyY + Math.max(1, bodyLines.length) * 46 + 28;
  const codeH = codeLines.length > 0 ? codeLines.length * 34 + 54 : 0;

  if (templateId === "radar_badge") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  ${renderConcentricRings(W - 80, H * 0.56, PALETTE.ink, 0.06)}
  <rect x="${pad}" y="86" width="${Math.min(540, formatPillarLabel(pillar).length * 16 + 56)}" height="52" rx="10" fill="${accent}" />
  <text x="${pad + 26}" y="120" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF" letter-spacing="1.2">${escapeXml(formatPillarLabel(pillar))}</text>
  <text x="${W - pad}" y="120" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.subtle}">${escapeXml(counter)}</text>

  <text font-family="${uiFont}" font-size="${isCover ? 74 : 62}" font-weight="700">
    ${renderSplitAccentHeadline(headlineLines, pad, 290, isCover ? 88 : 74, PALETTE.ink, accent)}
  </text>

  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, pad, bodyY + (isCover ? 60 : 10), 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${codeY}" width="${W - pad * 2}" height="${codeH}" rx="14" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="${PALETTE.ink}">${renderMultilineTspan(codeLines, pad + 28, codeY + 42, 34)}</text>` : ""}

  <line x1="${pad}" y1="${H - 132}" x2="${W - pad}" y2="${H - 132}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad}" y="${H - 76}" font-family="${uiFont}" font-size="24" font-weight="600" fill="${PALETTE.muted}">${escapeXml(brandName)}${takeawayText ? "  •  " + escapeXml(takeawayText.slice(0, 42)) : ""}</text>
  ${logoUrl && logoUrl.startsWith("data:image/") ? `<image href="${escapeXml(logoUrl)}" x="${pad}" y="${H - 200}" width="52" height="52" preserveAspectRatio="xMidYMid meet" />` : ""}
  <text x="${W - pad}" y="${H - 76}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${accent}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "SWIPE →" : "SAVE"}</text>
</svg>`;
  }

  if (templateId === "learner_notes") {
    const bodyStart = 390 + headlineLines.length * 76 + 24;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderConcentricRings(W - 90, H - 220, PALETTE.ink, 0.05)}
  ${renderBrandHeaderText({ x: pad, y: 106, brandName: `${brandName} / NOTES`, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.ink, letterSpacing: "1.6", logoSize: 36 })}
  <text x="${W - pad}" y="106" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.ink}" letter-spacing="1.4">${escapeXml(counter)}</text>

  <!-- Accent Corner Arrow / Monogram -->
  <path d="M ${W - pad - 72} 280 L ${W - pad} 280 L ${W - pad} 352 M ${W - pad} 280 L ${W - pad - 80} 360" fill="none" stroke="${accent}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" />

  <text font-family="${uiFont}" font-size="${isCover ? 70 : 58}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad, 390, 76)}
  </text>
  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, pad, bodyStart, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${bodyStart + bodyLines.length * 48 + 24}" width="${W - pad * 2}" height="${codeH}" rx="14" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="${PALETTE.ink}">${renderMultilineTspan(codeLines, pad + 28, bodyStart + bodyLines.length * 48 + 66, 34)}</text>` : ""}

  <!-- Crisp Footer Bar -->
  <rect x="0" y="${H - 165}" width="${W}" height="165" fill="${PALETTE.bg}" />
  <line x1="0" y1="${H - 165}" x2="${W}" y2="${H - 165}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad}" y="${H - 72}" font-family="${uiFont}" font-size="28" font-weight="600" fill="${PALETTE.muted}">${escapeXml(formatPillarLabel(pillar))}</text>
  <rect x="${W - pad - 330}" y="${H - 116}" width="330" height="68" rx="34" fill="${accentSoft}" />
  <text x="${W - pad - 165}" y="${H - 74}" text-anchor="middle" font-family="${uiFont}" font-size="22" font-weight="700" fill="${accent}">${escapeXml(slide.slideRole.toUpperCase())} • ${escapeXml(brandName.slice(0, 14))}</text>
</svg>`;
  }

  if (templateId === "paper_clip") {
    const innerY = 210;
    const innerH = H - 410;
    const bodyStart = innerY + 120 + headlineLines.length * 76 + 30;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderBrandHeaderText({ x: pad, y: 114, brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.ink, letterSpacing: "2", logoSize: 38 })}
  <text x="${W - pad}" y="114" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" fill="${PALETTE.subtle}">${escapeXml(counter)}</text>

  <!-- Overlapping Note Card -->
  <rect x="0" y="${innerY}" width="${W - 72}" height="${innerH}" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <!-- Vector Paperclip pinned at top-right of inner card -->
  <path d="M ${W - 210} ${innerY - 36} v 145 a 34 34 0 0 0 68 0 v -128 a 22 22 0 0 0 -44 0 v 108" fill="none" stroke="${accent}" stroke-width="10" stroke-linecap="round" />

  <text font-family="${uiFont}" font-size="${isCover ? 70 : 58}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad, innerY + 120, 76)}
  </text>
  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, pad, bodyStart, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${bodyStart + bodyLines.length * 48 + 20}" width="${W - 180}" height="${codeH}" rx="12" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="DejaVu Sans Mono" font-size="21" fill="${PALETTE.ink}">${renderMultilineTspan(codeLines, pad + 24, bodyStart + bodyLines.length * 48 + 60, 34)}</text>` : ""}

  <text x="${pad}" y="${H - 86}" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.ink}" letter-spacing="1.4">${escapeXml(formatPillarLabel(pillar))}</text>
  <rect x="${W - pad - 110}" y="${H - 122}" width="110" height="54" rx="27" fill="none" stroke="${PALETTE.ink}" stroke-width="2.5" />
  <text x="${W - pad - 55}" y="${H - 87}" text-anchor="middle" font-family="${uiFont}" font-size="26" font-weight="700" fill="${PALETTE.ink}">→</text>
</svg>`;
  }

  if (templateId === "handwritten_accent") {
    const words = slide.headline.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const splitAt = Math.max(1, Math.ceil(words.length * 0.6));
    const topHeadline = words.slice(0, splitAt).join(" ").toUpperCase();
    const scriptPhrase = words.slice(splitAt).join(" ") || formatPillarLabel(pillar);
    const topLines = wrapText(topHeadline, 24, 3);
    const scriptLines = wrapText(scriptPhrase, 22, 2);
    const scriptY = 470 + topLines.length * 64 + 14;
    const underlineY = scriptY + 18;
    const subLines = bodyLines.length > 0 ? bodyLines.slice(0, 4) : wrapText(takeawayText || formatPillarLabel(pillar), 38, 3);
    const cleanLogo = typeof logoUrl === "string" && logoUrl.startsWith("data:image/") ? logoUrl : null;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  ${cleanLogo ? `<image href="${escapeXml(cleanLogo)}" x="${W - pad - 42}" y="72" width="38" height="38" preserveAspectRatio="xMidYMid meet" />` : ""}
  <text x="${cleanLogo ? W - pad - 54 : W - pad}" y="100" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${PALETTE.subtle}" letter-spacing="2">${escapeXml(brandName.toUpperCase())}</text>

  <text font-family="${uiFont}" font-size="52" font-weight="700" fill="${PALETTE.ink}" text-anchor="middle" letter-spacing="1.2">
    ${renderCenteredMultilineTspan(topLines, W / 2, 470, 66)}
  </text>

  <text font-family="Caveat" font-size="94" font-weight="700" fill="${accent}" text-anchor="middle">
    ${renderCenteredMultilineTspan(scriptLines, W / 2, scriptY, 96)}
  </text>
  <path d="M ${W / 2 - 220} ${underlineY} Q ${W / 2 - 90} ${underlineY - 6} ${W / 2 + 10} ${underlineY - 2}" fill="none" stroke="${PALETTE.ink}" stroke-width="6" stroke-linecap="round" />

  ${codeLines.length > 0 ? `<rect x="${pad}" y="${scriptY + scriptLines.length * 96 + 36}" width="${W - pad * 2}" height="${codeH}" rx="12" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="DejaVu Sans Mono" font-size="21" fill="${PALETTE.ink}">${renderMultilineTspan(codeLines, pad + 26, scriptY + scriptLines.length * 96 + 76, 34)}</text>` : ""}

  <text font-family="${uiFont}" font-size="30" fill="${PALETTE.muted}" text-anchor="middle">
    ${renderCenteredMultilineTspan(subLines, W / 2, H - 200, 44)}
  </text>
</svg>`;
  }

  if (templateId === "minimal_serif") {
    const centerY = bodyLines.length > 0 ? 450 : 540;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${W / 2}" y="200" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${PALETTE.subtle}" letter-spacing="2.2">${escapeXml(formatPillarLabel(pillar))}  •  ${escapeXml(counter)}</text>

  <text font-family="${uiFont}" font-size="${isCover ? 74 : 62}" font-weight="700" fill="${PALETTE.ink}" text-anchor="middle">
    ${renderCenteredMultilineTspan(headlineLines, W / 2, centerY, 82)}
  </text>

  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" font-style="italic" fill="${accent}" text-anchor="middle">${renderCenteredMultilineTspan(bodyLines.slice(0, 5), W / 2, centerY + headlineLines.length * 82 + 44, 48)}</text>` : ""}
  ${takeawayText ? `<text x="${W / 2}" y="${H - 250}" text-anchor="middle" font-family="${uiFont}" font-size="25" fill="${PALETTE.muted}">${escapeXml(takeawayText.slice(0, 56))}</text>` : ""}

  <text x="${W / 2}" y="${H - 146}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.ink}" letter-spacing="1.5">@${escapeXml(brandName.toUpperCase())}</text>
</svg>`;
  }

  if (templateId === "blueprint_grid") {
    const stepTag = String(slide.slideIndex).padStart(2, "0");
    const bodyStart = 320 + headlineLines.length * 76 + 24;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="bpGrid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="${PALETTE.border}" stroke-width="1.2" opacity="0.6" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#bpGrid)" />
  <rect x="${pad}" y="78" width="84" height="48" rx="8" fill="${accent}" />
  <text x="${pad + 42}" y="110" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">[${stepTag}]</text>
  ${renderBrandHeaderText({ x: pad + 104, y: 112, brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.ink, letterSpacing: "1.4", logoSize: 36 })}
  <text x="${W - pad}" y="112" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${PALETTE.subtle}">${escapeXml(formatPillarLabel(pillar))}</text>

  <text font-family="${uiFont}" font-size="${isCover ? 70 : 58}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad, 310, 76)}
  </text>
  ${bodyLines.length > 0 ? `<rect x="${pad}" y="${bodyStart - 24}" width="${W - pad * 2}" height="${bodyLines.length * 48 + 44}" rx="14" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="32" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, pad + 28, bodyStart + 18, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${bodyStart + bodyLines.length * 48 + 38}" width="${W - pad * 2}" height="${codeH}" rx="14" fill="${PALETTE.subtitleBg}" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="#F8FAFC">${renderMultilineTspan(codeLines, pad + 28, bodyStart + bodyLines.length * 48 + 80, 34)}</text>` : ""}

  <line x1="${pad}" y1="${H - 128}" x2="${W - pad}" y2="${H - 128}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad}" y="${H - 74}" font-family="DejaVu Sans Mono" font-size="21" fill="${PALETTE.subtle}">${escapeXml(counter)}  •  ${escapeXml(takeawayText ? takeawayText.slice(0, 38) : brandName)}</text>
  <text x="${W - pad}" y="${H - 74}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${accent}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "NEXT →" : "SAVE"}</text>
</svg>`;
  }

  if (templateId === "split_banner") {
    const bannerH = isCover ? 520 : 440;
    const bodyStart = bannerH + 92;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${bannerH}" fill="${accent}" />
  <text x="${pad}" y="96" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF" opacity="0.9">${escapeXml(formatPillarLabel(pillar))}  •  ${escapeXml(counter)}</text>
  <text font-family="${uiFont}" font-size="${isCover ? 68 : 56}" font-weight="700" fill="#FFFFFF">
    ${renderMultilineTspan(headlineLines, pad, 198, isCover ? 82 : 70)}
  </text>

  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="35" fill="${PALETTE.ink}">${renderMultilineTspan(bodyLines, pad, bodyStart, 52)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${bodyStart + bodyLines.length * 52 + 28}" width="${W - pad * 2}" height="${codeH}" rx="16" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="${PALETTE.ink}">${renderMultilineTspan(codeLines, pad + 28, bodyStart + bodyLines.length * 52 + 70, 34)}</text>` : ""}

  <rect x="${pad}" y="${H - 134}" width="${W - pad * 2}" height="74" rx="14" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="1.5" />
  ${renderBrandHeaderText({ x: pad + 24, y: H - 88, brandName, logoUrl, fontFamily: uiFont, fontSize: 24, fill: PALETTE.ink, logoSize: 34 })}
  <text x="${W - pad - 24}" y="${H - 88}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "SWIPE →" : "SAVE POST"}</text>
</svg>`;
  }

  if (templateId === "terminal_card") {
    const winX = 64;
    const winY = 76;
    const winW = W - 128;
    const winH = H - 152;
    const bodyStart = 350 + headlineLines.length * 74 + 28;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  <rect x="${winX}" y="${winY}" width="${winW}" height="${winH}" rx="22" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2.5" />
  <rect x="${winX}" y="${winY}" width="${winW}" height="64" rx="22" fill="${PALETTE.surface}" />
  <rect x="${winX}" y="${winY + 42}" width="${winW}" height="22" fill="${PALETTE.surface}" />
  <circle cx="${winX + 36}" cy="${winY + 32}" r="9" fill="#EF4444" />
  <circle cx="${winX + 66}" cy="${winY + 32}" r="9" fill="#F59E0B" />
  <circle cx="${winX + 96}" cy="${winY + 32}" r="9" fill="#10B981" />
  <text x="${winX + winW - 28}" y="${winY + 39}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="19" fill="${accent}">${escapeXml(counter)}</text>

  <text font-family="${uiFont}" font-size="${isCover ? 66 : 56}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, winX + 44, 290, 74)}
  </text>
  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, winX + 44, bodyStart, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${winX + 44}" y="${bodyStart + bodyLines.length * 48 + 24}" width="${winW - 88}" height="${codeH}" rx="12" fill="${PALETTE.subtitleBg}" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="#E2E8F0">${renderMultilineTspan(codeLines, winX + 70, bodyStart + bodyLines.length * 48 + 66, 34)}</text>` : ""}

  ${renderBrandHeaderText({ x: winX + 44, y: winY + winH - 42, brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 21, fill: PALETTE.subtle, logoSize: 32 })}
  <text x="${winX + winW - 44}" y="${winY + winH - 42}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">${escapeXml(formatPillarLabel(pillar))}</text>
</svg>`;
  }

  if (templateId === "bento_highlight") {
    const heroH = headlineLines.length * 76 + 150;
    const bodyBoxY = 176 + heroH + 24;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderBrandHeaderText({ x: pad, y: 108, brandName, logoUrl, fontFamily: uiFont, fontSize: 26, fill: PALETTE.ink, logoSize: 38 })}
  <rect x="${W - pad - 140}" y="76" width="140" height="44" rx="22" fill="${accentSoft}" />
  <text x="${W - pad - 70}" y="105" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${escapeXml(counter)}</text>

  <rect x="${pad}" y="160" width="${W - pad * 2}" height="${heroH}" rx="24" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad + 32}" y="194" width="${Math.min(460, formatPillarLabel(pillar).length * 14 + 40)}" height="38" rx="19" fill="${accentSoft}" />
  <text x="${pad + 52}" y="220" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${accent}">${escapeXml(formatPillarLabel(pillar))}</text>
  <text font-family="${uiFont}" font-size="${isCover ? 66 : 56}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad + 32, 294, 74)}
  </text>

  ${bodyLines.length > 0 ? `<rect x="${pad}" y="${bodyBoxY}" width="${W - pad * 2}" height="${bodyLines.length * 48 + 72}" rx="24" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, pad + 32, bodyBoxY + 56, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${bodyBoxY + (bodyLines.length > 0 ? bodyLines.length * 48 + 92 : 0)}" width="${W - pad * 2}" height="${codeH}" rx="20" fill="${PALETTE.subtitleBg}" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="#F8FAFC">${renderMultilineTspan(codeLines, pad + 32, bodyBoxY + (bodyLines.length > 0 ? bodyLines.length * 48 + 134 : 42), 34)}</text>` : ""}

  <rect x="${pad}" y="${H - 134}" width="${W - pad * 2}" height="74" rx="20" fill="${accent}" />
  <text x="${pad + 32}" y="${H - 88}" font-family="${uiFont}" font-size="24" font-weight="700" fill="#FFFFFF">${escapeXml(takeawayText ? takeawayText.slice(0, 44) : brandName)}</text>
  <text x="${W - pad - 32}" y="${H - 88}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">${totalSlides > 1 && slide.slideIndex < totalSlides ? "SWIPE →" : "SAVE"}</text>
</svg>`;
  }

  if (templateId === "glass_aurora") {
    const bodyStart = 366 + headlineLines.length * 76 + 24;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="auroraA" cx="85%" cy="18%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.45" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="auroraB" cx="15%" cy="85%" r="55%">
      <stop offset="0%" stop-color="${PALETTE.green}" stop-opacity="0.34" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="auroraRibbon" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.26" />
      <stop offset="100%" stop-color="${PALETTE.green}" stop-opacity="0.20" />
    </linearGradient>
    <linearGradient id="glassSpecular" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.65" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
    <pattern id="auroraDotsSlide" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="14" cy="14" r="1.5" fill="${PALETTE.ink}" opacity="0.12" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#auroraDotsSlide)" />
  <rect width="${W}" height="${H}" fill="url(#auroraA)" />
  <rect width="${W}" height="${H}" fill="url(#auroraB)" />

  <!-- Diagonal Geometric Aurora Slash + Concentric Orbital Rings -->
  <polygon points="0,240 ${W},80 ${W},420 0,580" fill="url(#auroraRibbon)" />
  <circle cx="${W - 130}" cy="240" r="148" fill="${accent}" fill-opacity="0.15" />
  <circle cx="${W - 130}" cy="240" r="148" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2" />
  <circle cx="${W - 130}" cy="240" r="198" fill="none" stroke="${PALETTE.green}" stroke-opacity="0.30" stroke-width="1.5" stroke-dasharray="8 8" />

  <!-- 3D Layered Frosted Glass Card -->
  <rect x="64" y="84" width="${W - 96}" height="${H - 136}" rx="40" fill="${accent}" fill-opacity="0.10" />
  <rect x="44" y="64" width="${W - 96}" height="${H - 136}" rx="40" fill="${PALETTE.surface}" fill-opacity="0.86" stroke="${accent}" stroke-opacity="0.45" stroke-width="2" />
  <line x1="92" y1="66" x2="${W - 140}" y2="66" stroke="url(#glassSpecular)" stroke-width="3" />

  ${renderBrandHeaderText({ x: pad + 10, y: 132, brandName, logoUrl, fontFamily: uiFont, fontSize: 25, fill: PALETTE.ink, logoSize: 36 })}
  <!-- Double-Ring Progress Orb -->
  <circle cx="${W - pad - 44}" cy="122" r="42" fill="none" stroke="${accent}" stroke-opacity="0.42" stroke-width="2" />
  <circle cx="${W - pad - 44}" cy="122" r="34" fill="${accent}" />
  <text x="${W - pad - 44}" y="129" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="#FFFFFF">${escapeXml(counter)}</text>

  <rect x="${pad + 10}" y="186" width="${Math.min(460, formatPillarLabel(pillar).length * 14 + 48)}" height="40" rx="20" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5" />
  <circle cx="${pad + 32}" cy="206" r="5" fill="${accent}" />
  <text x="${pad + 46}" y="213" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${accent}">${escapeXml(formatPillarLabel(pillar))}</text>

  <text font-family="${uiFont}" font-size="${isCover ? 68 : 56}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(headlineLines, pad + 10, 316, 76)}
  </text>

  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, pad + 10, bodyStart, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad + 10}" y="${bodyStart + bodyLines.length * 48 + 22}" width="${W - (pad + 10) * 2}" height="${codeH}" rx="20" fill="${PALETTE.subtitleBg}" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="#F8FAFC">${renderMultilineTspan(codeLines, pad + 34, bodyStart + bodyLines.length * 48 + 64, 34)}</text>` : ""}

  <!-- Floating Glass Footer Bar -->
  <rect x="${pad + 10}" y="${H - 168}" width="${W - (pad + 10) * 2}" height="68" rx="22" fill="${PALETTE.bg}" fill-opacity="0.72" stroke="${PALETTE.border}" stroke-width="1.5" />
  <circle cx="${pad + 38}" cy="${H - 134}" r="6" fill="${PALETTE.green}" />
  <text x="${pad + 56}" y="${H - 126}" font-family="${uiFont}" font-size="22" font-weight="600" fill="${PALETTE.ink}">${escapeXml(takeawayText ? takeawayText.slice(0, 40) : brandName)}</text>
  <text x="${W - pad - 34}" y="${H - 126}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "SWIPE →" : "SAVE POST"}</text>
</svg>`;
  }

  if (templateId === "kinetic_story_cards") {
    const words = slide.headline.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const splitAt = Math.max(1, Math.ceil(words.length * 0.6));
    const headLead = words.slice(0, splitAt).join(" ");
    const headAccent = words.slice(splitAt).join(" ");
    const leadLines = wrapText(headLead, isCover ? 18 : 22, 2);
    const accentLines = headAccent ? wrapText(headAccent, isCover ? 18 : 22, 2) : [];
    const accentStartY = 296 + leadLines.length * 74;
    const cardTop = accentStartY + accentLines.length * 74 + 34;
    const segGap = 10;
    const segCount = Math.max(1, totalSlides);
    const segW = (W - pad * 2 - segGap * (segCount - 1)) / segCount;
    const slideSegments = Array.from({ length: segCount }, (_, idx) => {
      const sx = pad + idx * (segW + segGap);
      const filled = idx < slide.slideIndex;
      return `<rect x="${sx.toFixed(1)}" y="142" width="${segW.toFixed(1)}" height="6" rx="3" fill="${filled ? PALETTE.ink : PALETTE.border}" />`;
    }).join("\n  ");

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="kineticSlideGrid" width="90" height="90" patternUnits="userSpaceOnUse">
      <path d="M 90 0 L 0 0 0 90" fill="none" stroke="${PALETTE.border}" stroke-width="1" opacity="0.45" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#kineticSlideGrid)" />

  ${renderBrandHeaderText({ x: pad, y: 102, brandName, logoUrl, fontFamily: uiFont, fontSize: 28, fill: PALETTE.ink, logoSize: 38 })}
  <text x="${W - pad}" y="102" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.muted}">${escapeXml(counter)}</text>
  ${slideSegments}

  <rect x="${pad}" y="182" width="${Math.min(460, formatPillarLabel(pillar).length * 14 + 86)}" height="38" rx="19" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="1.5" />
  <rect x="${pad + 6}" y="188" width="44" height="26" rx="13" fill="${PALETTE.ink}" />
  <text x="${pad + 28}" y="207" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="15" font-weight="700" fill="${PALETTE.bg}">${String(slide.slideIndex).padStart(2, "0")}</text>
  <text x="${pad + 62}" y="207" font-family="DejaVu Sans Mono" font-size="17" font-weight="700" fill="${PALETTE.ink}">${escapeXml(formatPillarLabel(pillar))}</text>

  <text font-family="${uiFont}" font-size="${isCover ? 66 : 58}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(leadLines, pad, 296, 74)}
  </text>
  ${accentLines.length > 0 ? `<text font-family="${uiFont}" font-size="${isCover ? 66 : 58}" font-weight="700" fill="${accent}">${renderMultilineTspan(accentLines, pad, accentStartY, 74)}</text>` : ""}

  <rect x="${pad}" y="${cardTop}" width="${W - pad * 2}" height="${Math.max(240, bodyLines.length * 50 + 110)}" rx="24" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad + 28}" y="${cardTop + 28}" width="44" height="44" rx="12" fill="${accentSoft}" />
  <circle cx="${pad + 50}" cy="${cardTop + 50}" r="8" fill="${accent}" />
  <text x="${pad + 86}" y="${cardTop + 58}" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${isCover ? "KEY INSIGHT" : "STEP BREAKDOWN"}</text>
  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" font-weight="500" fill="${PALETTE.ink}">${renderMultilineTspan(bodyLines, pad + 28, cardTop + 116, 50)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${pad}" y="${cardTop + Math.max(240, bodyLines.length * 50 + 110) + 22}" width="${W - pad * 2}" height="${codeH}" rx="20" fill="${PALETTE.subtitleBg}" />
  <text font-family="DejaVu Sans Mono" font-size="22" fill="#F8FAFC">${renderMultilineTspan(codeLines, pad + 28, cardTop + Math.max(240, bodyLines.length * 50 + 110) + 64, 34)}</text>` : ""}

  <rect x="${pad}" y="${H - 134}" width="${W - pad * 2}" height="74" rx="20" fill="#111111" />
  <circle cx="${pad + 34}" cy="${H - 97}" r="14" fill="${accent}" />
  <text x="${pad + 34}" y="${H - 91}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="#FFFFFF">!</text>
  <text x="${pad + 62}" y="${H - 89}" font-family="${uiFont}" font-size="23" font-weight="700" fill="#FFFFFF">${escapeXml(takeawayText ? takeawayText.slice(0, 40) : brandName)}</text>
  <text x="${W - pad - 28}" y="${H - 89}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "SWIPE →" : "SAVE"}</text>
</svg>`;
  }

  // magazine_kinetic
  const bigNum = String(slide.slideIndex).padStart(2, "0");
  const magLeft = 136;
  const magW = W - magLeft - pad;
  const magHeadlineLines = wrapText(slide.headline, isCover ? 17 : 21, 3);
  const bodyStart = 360 + magHeadlineLines.length * 76 + 32;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <!-- Left Vertical Flagship Brand Spine + Editorial Barcode -->
  <rect x="0" y="0" width="92" height="${H}" fill="${PALETTE.ink}" />
  <rect x="0" y="0" width="92" height="148" fill="${accent}" />
  <text x="46" y="88" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="30" font-weight="700" fill="#FFFFFF">${bigNum}</text>
  <text x="46" y="${H / 2 + 20}" text-anchor="middle" transform="rotate(-90 46 ${H / 2 + 20})" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.bg}" letter-spacing="5">${escapeXml(brandName.toUpperCase())}</text>
  <rect x="24" y="${H - 170}" width="44" height="4" fill="${PALETTE.bg}" opacity="0.85" />
  <rect x="24" y="${H - 158}" width="44" height="10" fill="${accent}" />
  <rect x="24" y="${H - 140}" width="44" height="3" fill="${PALETTE.bg}" opacity="0.7" />
  <rect x="24" y="${H - 130}" width="44" height="14" fill="${PALETTE.bg}" opacity="0.9" />
  <rect x="24" y="${H - 108}" width="44" height="5" fill="${accent}" />
  <rect x="24" y="${H - 96}" width="44" height="8" fill="${PALETTE.bg}" opacity="0.8" />

  <!-- Hollow Outlined Giant Watermark Number -->
  <text x="${W - 36}" y="365" text-anchor="end" font-family="DejaVu Sans" font-size="310" font-weight="700" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.22">${bigNum}</text>

  <!-- Double-Rule Editorial Masthead -->
  <rect x="${magLeft}" y="68" width="${magW}" height="6" fill="${PALETTE.ink}" />
  <line x1="${magLeft}" y1="78" x2="${W - pad}" y2="78" stroke="${PALETTE.ink}" stroke-width="1.5" />
  ${renderBrandHeaderText({ x: magLeft, y: 124, brandName: formatPillarLabel(pillar), logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 21, fill: accent, letterSpacing: "2", logoSize: 32 })}
  <text x="${W - pad}" y="124" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${PALETTE.ink}">${escapeXml(counter)}</text>
  <line x1="${magLeft}" y1="148" x2="${W - pad}" y2="148" stroke="${PALETTE.ink}" stroke-width="2" />

  <!-- Kinetic Accent Block + Corner Registration Bracket Behind Headline -->
  <rect x="${magLeft - 14}" y="220" width="${Math.min(magW + 14, 540)}" height="${magHeadlineLines.length * 76 + 28}" fill="${accent}" fill-opacity="0.14" />
  <rect x="${magLeft - 14}" y="220" width="12" height="${magHeadlineLines.length * 76 + 28}" fill="${accent}" />
  <path d="M ${W - pad - 24} 220 H ${W - pad} V 244" fill="none" stroke="${PALETTE.ink}" stroke-width="3" />
  <text font-family="${uiFont}" font-size="${isCover ? 70 : 58}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(magHeadlineLines, magLeft + 14, 290, 76)}
  </text>

  <rect x="${magLeft}" y="${bodyStart - 18}" width="6" height="${Math.max(110, bodyLines.length * 48 + 14)}" fill="${PALETTE.ink}" />
  ${bodyLines.length > 0 ? `<text font-family="${uiFont}" font-size="33" fill="${PALETTE.muted}">${renderMultilineTspan(bodyLines, magLeft + 28, bodyStart + 18, 48)}</text>` : ""}
  ${codeLines.length > 0 ? `<rect x="${magLeft}" y="${bodyStart + bodyLines.length * 48 + 30}" width="${magW}" height="${codeH}" fill="${PALETTE.surface}" stroke="${PALETTE.ink}" stroke-width="2" />
  <text font-family="DejaVu Sans Mono" font-size="21" fill="${PALETTE.ink}">${renderMultilineTspan(codeLines, magLeft + 24, bodyStart + bodyLines.length * 48 + 72, 34)}</text>` : ""}

  <!-- Framed Editorial Footer Strip -->
  <rect x="${magLeft}" y="${H - 128}" width="${magW}" height="56" fill="none" stroke="${PALETTE.ink}" stroke-width="2" />
  <rect x="${magLeft}" y="${H - 128}" width="110" height="56" fill="${PALETTE.ink}" />
  <text x="${magLeft + 55}" y="${H - 93}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="19" font-weight="700" fill="${PALETTE.bg}">#${bigNum}</text>
  <text x="${magLeft + 130}" y="${H - 93}" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${PALETTE.ink}">${escapeXml(brandName.toUpperCase())}</text>
  <text x="${W - pad - 20}" y="${H - 93}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${totalSlides > 1 && slide.slideIndex < totalSlides ? "NEXT PAGE →" : "BOOKMARK"}</text>
</svg>`;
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
  templateId?: string;
  logoUrl?: string | null;
}): string {
  const { slide, totalSlides, brandName, pillar, targetTakeaway, logoUrl } = params;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];
  const uiFont = escapeXml(normalizeRenderFont(params.fontFamily));
  const templateId = normalizeRenderTemplate(params.templateId);
  if (templateId !== "editorial_default") {
    return renderAltSlideTemplate({
      templateId,
      slide,
      totalSlides,
      brandName,
      pillar,
      targetTakeaway,
      uiFont,
      PALETTE,
      logoUrl,
    });
  }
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
  ${renderBrandHeaderText({ x: pad + 28, y: 110, brandName, logoUrl, fontFamily: uiFont, fontSize: 26, fill: PALETTE.ink, letterSpacing: "1.5", logoSize: 40 })}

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
  templateId?: string;
  logoUrl?: string | null;
  coverImageDataUrl?: string | null;
}): string {
  const W = 1080;
  const H = 1920;
  const pad = 88;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];
  const uiFont = escapeXml(normalizeRenderFont(params.fontFamily));
  const templateId = normalizeRenderTemplate(params.templateId);
  const logoUrl = params.logoUrl;
  const headlineLines = wrapText(params.coverHeadline, 17, 5);
  const objectiveLines = wrapText(params.learningObjective, 34, 4);
  const watchPill = `<rect x="${pad}" y="${H - 256}" width="310" height="58" rx="29" fill="${PALETTE.red}" />
  <text x="${pad + 155}" y="${H - 219}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">▶  ${Math.round(params.durationSec)}S EXPLAINER</text>`;

  if (templateId === "radar_badge") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  ${renderConcentricRings(W - 80, H * 0.52, PALETTE.ink, 0.06)}
  ${renderBrandHeaderText({ x: pad, y: 152, brandName: params.brandName, logoUrl, fontFamily: uiFont, fontSize: 28, fill: PALETTE.ink, letterSpacing: "2", logoSize: 42 })}
  <rect x="${pad}" y="220" width="${Math.min(540, formatPillarLabel(params.pillar).length * 16 + 56)}" height="54" rx="10" fill="${PALETTE.red}" />
  <text x="${pad + 26}" y="255" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">${escapeXml(formatPillarLabel(params.pillar))}</text>
  <text font-family="${uiFont}" font-size="82" font-weight="700">
    ${renderSplitAccentHeadline(headlineLines, pad, 520, 98, PALETTE.ink, PALETTE.red)}
  </text>
  <text font-family="${uiFont}" font-size="36" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad, 1180, 52)}</text>
  ${watchPill}
</svg>`;
  }

  if (templateId === "learner_notes") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderConcentricRings(W - 100, H - 360, PALETTE.ink, 0.05)}
  ${renderBrandHeaderText({ x: pad, y: 150, brandName: `${params.brandName.toUpperCase()} / REEL`, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 24, fill: PALETTE.ink, logoSize: 40 })}
  <path d="M ${W - pad - 80} 420 L ${W - pad} 420 L ${W - pad} 500 M ${W - pad} 420 L ${W - pad - 90} 510" fill="none" stroke="${PALETTE.red}" stroke-width="16" stroke-linecap="round" />
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, pad, 620, 94)}</text>
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad, 1180, 50)}</text>
  <rect x="0" y="${H - 220}" width="${W}" height="220" fill="${PALETTE.bg}" />
  <text x="${pad}" y="${H - 100}" font-family="${uiFont}" font-size="30" font-weight="600" fill="${PALETTE.muted}">${escapeXml(formatPillarLabel(params.pillar))}</text>
</svg>`;
  }

  if (templateId === "paper_clip") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderBrandHeaderText({ x: pad, y: 150, brandName: params.brandName.toUpperCase(), logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 24, fill: PALETTE.ink, logoSize: 40 })}
  <rect x="0" y="280" width="${W - 80}" height="${H - 560}" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <path d="M ${W - 220} 240 v 160 a 36 36 0 0 0 72 0 v -140 a 24 24 0 0 0 -48 0 v 120" fill="none" stroke="${PALETTE.red}" stroke-width="10" stroke-linecap="round" />
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, pad, 460, 94)}</text>
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad, 1120, 50)}</text>
  <text x="${pad}" y="${H - 120}" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="${PALETTE.ink}">${escapeXml(formatPillarLabel(params.pillar))}  •  ${Math.round(params.durationSec)}S</text>
</svg>`;
  }

  if (templateId === "handwritten_accent") {
    const words = params.coverHeadline.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const splitAt = Math.max(1, Math.ceil(words.length * 0.6));
    const topHeadline = words.slice(0, splitAt).join(" ").toUpperCase();
    const scriptPhrase = words.slice(splitAt).join(" ") || formatPillarLabel(params.pillar);
    const topLines = wrapText(topHeadline, 20, 3);
    const scriptLines = wrapText(scriptPhrase, 18, 2);
    const scriptY = 760 + topLines.length * 76 + 18;
    const cleanLogo = typeof logoUrl === "string" && logoUrl.startsWith("data:image/") ? logoUrl : null;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  ${cleanLogo ? `<image href="${escapeXml(cleanLogo)}" x="${W - pad - 44}" y="114" width="42" height="42" preserveAspectRatio="xMidYMid meet" />` : ""}
  <text x="${cleanLogo ? W - pad - 56 : W - pad}" y="144" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.subtle}" letter-spacing="2">${escapeXml(params.brandName.toUpperCase())}</text>
  <text font-family="${uiFont}" font-size="60" font-weight="700" fill="${PALETTE.ink}" text-anchor="middle" letter-spacing="1.2">${renderCenteredMultilineTspan(topLines, W / 2, 760, 76)}</text>
  <text font-family="Caveat" font-size="108" font-weight="700" fill="${PALETTE.red}" text-anchor="middle">${renderCenteredMultilineTspan(scriptLines, W / 2, scriptY, 108)}</text>
  <path d="M ${W / 2 - 240} ${scriptY + 20} Q ${W / 2 - 90} ${scriptY + 14} ${W / 2 + 20} ${scriptY + 18}" fill="none" stroke="${PALETTE.ink}" stroke-width="7" stroke-linecap="round" />
  <text font-family="${uiFont}" font-size="32" fill="${PALETTE.muted}" text-anchor="middle">${renderCenteredMultilineTspan(objectiveLines, W / 2, H - 300, 48)}</text>
</svg>`;
  }

  if (templateId === "minimal_serif") {
    const cleanLogo = typeof logoUrl === "string" && logoUrl.startsWith("data:image/") ? logoUrl : null;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  ${cleanLogo ? `<image href="${escapeXml(cleanLogo)}" x="${W / 2 - 26}" y="140" width="52" height="52" preserveAspectRatio="xMidYMid meet" />` : ""}
  <text x="${W / 2}" y="260" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.subtle}">${escapeXml(formatPillarLabel(params.pillar))}  •  ${Math.round(params.durationSec)}S REEL</text>
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}" text-anchor="middle">${renderCenteredMultilineTspan(headlineLines, W / 2, 660, 96)}</text>
  <text font-family="${uiFont}" font-size="34" font-style="italic" fill="${PALETTE.red}" text-anchor="middle">${renderCenteredMultilineTspan(objectiveLines, W / 2, 1260, 50)}</text>
  <text x="${W / 2}" y="${H - 180}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="${PALETTE.ink}">@${escapeXml(params.brandName.toUpperCase())}</text>
</svg>`;
  }

  if (templateId === "blueprint_grid") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="reelBpGrid" width="54" height="54" patternUnits="userSpaceOnUse">
      <path d="M 54 0 L 0 0 0 54" fill="none" stroke="${PALETTE.border}" stroke-width="1.3" opacity="0.65" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#reelBpGrid)" />
  <rect x="${pad}" y="128" width="94" height="50" rx="8" fill="${PALETTE.red}" />
  <text x="${pad + 47}" y="161" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">[00]</text>
  ${renderBrandHeaderText({ x: pad + 114, y: 162, brandName: params.brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 24, fill: PALETTE.ink, letterSpacing: "1.5", logoSize: 40 })}
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, pad, 520, 96)}</text>
  <rect x="${pad}" y="1140" width="${W - pad * 2}" height="280" rx="18" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad + 32, 1218, 50)}</text>
  <text x="${pad}" y="${H - 210}" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.red}">${escapeXml(formatPillarLabel(params.pillar))}  •  ${Math.round(params.durationSec)}S REEL</text>
</svg>`;
  }

  if (templateId === "split_banner") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="splitCoverGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${PALETTE.red}" />
      <stop offset="100%" stop-color="${PALETTE.ink}" stop-opacity="0.88" />
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="980" fill="url(#splitCoverGrad)" />
  <text x="${pad}" y="160" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="#FFFFFF" opacity="0.92">${escapeXml(formatPillarLabel(params.pillar))}  •  ${Math.round(params.durationSec)}S</text>
  <text font-family="${uiFont}" font-size="80" font-weight="700" fill="#FFFFFF">${renderMultilineTspan(headlineLines, pad, 360, 98)}</text>
  <text font-family="${uiFont}" font-size="38" fill="${PALETTE.ink}">${renderMultilineTspan(objectiveLines, pad, 1110, 56)}</text>
  ${renderBrandHeaderText({ x: pad, y: H - 220, brandName: params.brandName, logoUrl, fontFamily: uiFont, fontSize: 30, fill: PALETTE.ink, logoSize: 44 })}
  <rect x="${W - pad - 240}" y="${H - 252}" width="240" height="52" rx="26" fill="${PALETTE.redSoft}" />
  <text x="${W - pad - 120}" y="${H - 219}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${PALETTE.red}">▶  WATCH NOW</text>
</svg>`;
  }

  if (templateId === "terminal_card") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  <rect x="64" y="120" width="${W - 128}" height="${H - 300}" rx="26" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2.5" />
  <circle cx="110" cy="166" r="10" fill="#EF4444" />
  <circle cx="144" cy="166" r="10" fill="#F59E0B" />
  <circle cx="178" cy="166" r="10" fill="#10B981" />
  <text font-family="${uiFont}" font-size="74" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, 108, 440, 92)}</text>
  <rect x="108" y="1080" width="${W - 216}" height="290" rx="18" fill="${PALETTE.subtitleBg}" />
  <text font-family="DejaVu Sans Mono" font-size="30" fill="#E2E8F0">${renderMultilineTspan(objectiveLines, 144, 1158, 46)}</text>
  ${renderBrandHeaderText({ x: 108, y: H - 240, brandName: params.brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 24, fill: PALETTE.subtle, logoSize: 38 })}
</svg>`;
  }

  if (templateId === "bento_highlight") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderBrandHeaderText({ x: pad, y: 150, brandName: params.brandName, logoUrl, fontFamily: uiFont, fontSize: 30, fill: PALETTE.ink, logoSize: 44 })}
  <rect x="${pad}" y="220" width="${W - pad * 2}" height="760" rx="28" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad + 36}" y="264" width="${Math.min(480, formatPillarLabel(params.pillar).length * 15 + 44)}" height="46" rx="23" fill="${PALETTE.redSoft}" />
  <text x="${pad + 58}" y="295" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${PALETTE.red}">${escapeXml(formatPillarLabel(params.pillar))}</text>
  <text font-family="${uiFont}" font-size="74" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, pad + 36, 400, 92)}</text>
  <rect x="${pad}" y="1020" width="${W - pad * 2}" height="320" rx="28" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad + 36, 1100, 50)}</text>
  <rect x="${pad}" y="1380" width="${W - pad * 2}" height="96" rx="24" fill="${PALETTE.red}" />
  <text x="${W / 2}" y="1440" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="26" font-weight="700" fill="#FFFFFF">WATCH ${Math.round(params.durationSec)}S REEL →</text>
</svg>`;
  }

  if (templateId === "glass_aurora") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="reelAuroraA" cx="85%" cy="18%" r="55%">
      <stop offset="0%" stop-color="${PALETTE.red}" stop-opacity="0.45" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="reelAuroraB" cx="15%" cy="82%" r="55%">
      <stop offset="0%" stop-color="${PALETTE.green}" stop-opacity="0.34" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="reelCoverRibbon" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${PALETTE.red}" stop-opacity="0.26" />
      <stop offset="100%" stop-color="${PALETTE.green}" stop-opacity="0.20" />
    </linearGradient>
    <linearGradient id="reelCoverSpecular" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.65" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
    <pattern id="auroraDotsCover" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="16" cy="16" r="1.5" fill="${PALETTE.ink}" opacity="0.12" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#auroraDotsCover)" />
  <rect width="${W}" height="${H}" fill="url(#reelAuroraA)" />
  <rect width="${W}" height="${H}" fill="url(#reelAuroraB)" />
  <polygon points="0,340 ${W},150 ${W},620 0,810" fill="url(#reelCoverRibbon)" />
  <circle cx="${W - 130}" cy="340" r="165" fill="${PALETTE.red}" fill-opacity="0.15" />
  <circle cx="${W - 130}" cy="340" r="165" fill="none" stroke="${PALETTE.red}" stroke-opacity="0.35" stroke-width="2" />
  <circle cx="${W - 130}" cy="340" r="220" fill="none" stroke="${PALETTE.green}" stroke-opacity="0.30" stroke-width="1.5" stroke-dasharray="10 10" />
  <rect x="68" y="122" width="${W - 104}" height="${H - 268}" rx="42" fill="${PALETTE.red}" fill-opacity="0.10" />
  <rect x="48" y="100" width="${W - 104}" height="${H - 268}" rx="42" fill="${PALETTE.surface}" fill-opacity="0.86" stroke="${PALETTE.red}" stroke-opacity="0.45" stroke-width="2" />
  <line x1="96" y1="102" x2="${W - 140}" y2="102" stroke="url(#reelCoverSpecular)" stroke-width="3" />
  ${renderBrandHeaderText({ x: pad + 10, y: 178, brandName: params.brandName, logoUrl, fontFamily: uiFont, fontSize: 28, fill: PALETTE.ink, logoSize: 40 })}
  <circle cx="${W - pad - 48}" cy="166" r="44" fill="none" stroke="${PALETTE.red}" stroke-opacity="0.42" stroke-width="2" />
  <circle cx="${W - pad - 48}" cy="166" r="36" fill="${PALETTE.red}" />
  <text x="${W - pad - 48}" y="174" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="#FFFFFF">00</text>
  <rect x="${pad + 10}" y="250" width="${Math.min(520, formatPillarLabel(params.pillar).length * 15 + 54)}" height="46" rx="23" fill="${PALETTE.red}" fill-opacity="0.14" stroke="${PALETTE.red}" stroke-opacity="0.45" stroke-width="1.5" />
  <circle cx="${pad + 34}" cy="273" r="5" fill="${PALETTE.red}" />
  <text x="${pad + 48}" y="280" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${PALETTE.red}">${escapeXml(formatPillarLabel(params.pillar))}</text>
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, pad + 10, 440, 96)}</text>
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad + 10, 1140, 50)}</text>
  ${watchPill}
</svg>`;
  }

  if (templateId === "kinetic_story_cards") {
    const words = params.coverHeadline.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const splitAt = Math.max(1, Math.ceil(words.length * 0.58));
    const headLead = words.slice(0, splitAt).join(" ");
    const headAccent = words.slice(splitAt).join(" ");
    const leadLines = wrapText(headLead, 16, 2);
    const accentLines = headAccent ? wrapText(headAccent, 16, 2) : [];
    const accentStartY = 380 + leadLines.length * 90;
    const durStr = `0:${String(Math.min(59, Math.max(5, Math.round(params.durationSec)))).padStart(2, "0")}`;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="kineticCoverGrid" width="96" height="96" patternUnits="userSpaceOnUse">
      <path d="M 96 0 L 0 0 0 96" fill="none" stroke="${PALETTE.border}" stroke-width="1" opacity="0.45" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#kineticCoverGrid)" />
  ${renderBrandHeaderText({ x: pad, y: 112, brandName: params.brandName, logoUrl, fontFamily: uiFont, fontSize: 32, fill: PALETTE.ink, logoSize: 42 })}
  <text x="${W - pad}" y="106" text-anchor="end" font-family="DejaVu Sans Mono" font-size="30" font-weight="700" fill="${PALETTE.muted}">${durStr}</text>
  <text x="${W - pad}" y="134" text-anchor="end" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${PALETTE.subtle}">00 / 05</text>
  <rect x="${pad}" y="154" width="${W - pad * 2}" height="6" rx="3" fill="${PALETTE.border}" />
  <rect x="${pad}" y="154" width="160" height="6" rx="3" fill="${PALETTE.ink}" />
  <rect x="${pad}" y="206" width="${Math.min(460, formatPillarLabel(params.pillar).length * 14 + 92)}" height="42" rx="21" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="1.5" />
  <rect x="${pad + 6}" y="212" width="46" height="30" rx="15" fill="${PALETTE.ink}" />
  <text x="${pad + 29}" y="233" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="16" font-weight="700" fill="${PALETTE.bg}">00</text>
  <text x="${pad + 66}" y="234" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${PALETTE.ink}">${escapeXml(formatPillarLabel(params.pillar))}</text>
  <text font-family="${uiFont}" font-size="76" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(leadLines, pad, 380, 90)}</text>
  ${accentLines.length > 0 ? `<text font-family="${uiFont}" font-size="76" font-weight="700" fill="${PALETTE.red}">${renderMultilineTspan(accentLines, pad, accentStartY, 90)}</text>` : ""}
  <rect x="${pad}" y="760" width="${W - pad * 2}" height="320" rx="28" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <circle cx="${pad + 56}" cy="828" r="24" fill="${PALETTE.redSoft}" />
  <text x="${pad + 56}" y="836" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${PALETTE.red}">${escapeXml(params.brandName.slice(0, 2).toUpperCase())}</text>
  <text x="${pad + 96}" y="824" font-family="${uiFont}" font-size="24" font-weight="700" fill="${PALETTE.ink}">${escapeXml(params.brandName)}</text>
  <text x="${W - pad - 32}" y="824" text-anchor="end" font-family="DejaVu Sans Mono" font-size="18" fill="${PALETTE.subtle}">now</text>
  <text font-family="${uiFont}" font-size="34" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, pad + 32, 904, 50)}</text>
  <rect x="${W / 2 - 210}" y="${H - 360}" width="420" height="84" rx="42" fill="${PALETTE.green}" />
  <text x="${W / 2}" y="${H - 309}" text-anchor="middle" font-family="${uiFont}" font-size="28" font-weight="700" fill="#FFFFFF">▶  Watch ${Math.round(params.durationSec)}s Breakdown</text>
</svg>`;
  }

  if (templateId === "magazine_kinetic") {
    const magLeft = 136;
    const magW = W - magLeft - pad;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="0" y="0" width="92" height="${H}" fill="${PALETTE.ink}" />
  <rect x="0" y="0" width="92" height="176" fill="${PALETTE.red}" />
  <text x="46" y="106" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="32" font-weight="700" fill="#FFFFFF">00</text>
  <text x="46" y="${H / 2 + 40}" text-anchor="middle" transform="rotate(-90 46 ${H / 2 + 40})" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="${PALETTE.bg}" letter-spacing="5">${escapeXml(params.brandName.toUpperCase())}</text>
  <rect x="24" y="${H - 220}" width="44" height="5" fill="${PALETTE.bg}" opacity="0.85" />
  <rect x="24" y="${H - 205}" width="44" height="12" fill="${PALETTE.red}" />
  <rect x="24" y="${H - 183}" width="44" height="4" fill="${PALETTE.bg}" opacity="0.7" />
  <rect x="24" y="${H - 170}" width="44" height="16" fill="${PALETTE.bg}" opacity="0.9" />
  <rect x="24" y="${H - 144}" width="44" height="6" fill="${PALETTE.red}" />
  <rect x="24" y="${H - 128}" width="44" height="9" fill="${PALETTE.bg}" opacity="0.8" />
  <text x="${W - 36}" y="440" text-anchor="end" font-family="DejaVu Sans" font-size="320" font-weight="700" fill="none" stroke="${PALETTE.red}" stroke-width="3" stroke-opacity="0.22">00</text>
  <rect x="${magLeft}" y="108" width="${magW}" height="6" fill="${PALETTE.ink}" />
  <line x1="${magLeft}" y1="118" x2="${W - pad}" y2="118" stroke="${PALETTE.ink}" stroke-width="1.5" />
  ${renderBrandHeaderText({ x: magLeft, y: 168, brandName: formatPillarLabel(params.pillar), logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.red, letterSpacing: "2", logoSize: 36 })}
  <line x1="${magLeft}" y1="196" x2="${W - pad}" y2="196" stroke="${PALETTE.ink}" stroke-width="2" />
  <rect x="${magLeft - 14}" y="352" width="${Math.min(magW + 14, 620)}" height="${headlineLines.length * 96 + 32}" fill="${PALETTE.red}" fill-opacity="0.14" />
  <rect x="${magLeft - 14}" y="352" width="12" height="${headlineLines.length * 96 + 32}" fill="${PALETTE.red}" />
  <path d="M ${W - pad - 28} 352 H ${W - pad} V 380" fill="none" stroke="${PALETTE.ink}" stroke-width="3" />
  <text font-family="${uiFont}" font-size="78" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(headlineLines, magLeft + 14, 440, 96)}</text>
  <rect x="${magLeft}" y="1120" width="8" height="210" fill="${PALETTE.ink}" />
  <text font-family="${uiFont}" font-size="36" fill="${PALETTE.muted}">${renderMultilineTspan(objectiveLines, magLeft + 34, 1170, 52)}</text>
  ${watchPill}
</svg>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="0" y="0" width="${W}" height="16" fill="${PALETTE.red}" />

  <!-- Top Brand Header -->
  <rect x="${pad}" y="120" width="14" height="48" rx="2" fill="${PALETTE.red}" />
  ${renderBrandHeaderText({ x: pad + 32, y: 156, brandName: params.brandName, logoUrl, fontFamily: uiFont, fontSize: 30, fill: PALETTE.ink, letterSpacing: "2", logoSize: 44 })}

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
  templateId?: string;
  logoUrl?: string | null;
  hideStaticSubtitle?: boolean;
  sceneImageDataUrl?: string | null;
}): string {
  const { scene, totalScenes, brandName, pillar, logoUrl, hideStaticSubtitle, sceneImageDataUrl } = params;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];

  const uiFont = escapeXml(normalizeRenderFont(params.fontFamily));
  const templateId = normalizeRenderTemplate(params.templateId);
  const W = 1080;
  const H = 1920;
  const pad = 84;
  const isHook = scene.sceneIndex === 1;
  const isFinal = scene.sceneIndex === totalScenes;
  const isEven = scene.sceneIndex % 2 === 0 && !isFinal;
  const accent = isFinal ? PALETTE.green : PALETTE.red;
  const accentSoft = isFinal ? PALETTE.greenSoft : PALETTE.redSoft;

  const progressWidth = Math.round(((W - pad * 2) * scene.sceneIndex) / Math.max(1, totalScenes));
  const heroText = scene.onScreenText?.trim() || scene.subtitleText;
  const heroLines = wrapText(heroText, isHook ? 15 : 19, 4);
  const narrationLines = wrapText(scene.narrationText, 30, 4);
  const subtitleLines = wrapText(scene.subtitleText, 32, 3);
  const safeCardWidth = W - pad - 128; // Leave right safe-zone margin for IG/YT action buttons
  const stepBadge = `${String(scene.sceneIndex).padStart(2, "0")} / ${String(totalScenes).padStart(2, "0")}`;

  // Detect rich visual scene type from content
  const combinedText = `${heroText} ${scene.narrationText} ${scene.visualCue ?? ""}`;
  const isComparison = !isHook && !isFinal && /\b(vs\.?|instead|avoid|mistake|wrong|never|don't|better)\b/i.test(combinedText);
  const isCodeScene = !isHook && !isFinal && !isComparison && /(\(\)|=>|const |let |var |function |return |O\(|async |await |SELECT )/i.test(combinedText);
  const isFlowScene = !isHook && !isFinal && !isComparison && !isCodeScene && /(->|→|\bfirst\b.*\bthen\b|\bstep\b)/i.test(combinedText);

  const cardLabel = isHook
    ? "HOOK"
    : isFinal
      ? "FINAL TAKEAWAY"
      : isComparison
        ? "AVOID VS DO THIS"
        : isCodeScene
          ? "CODE IN ACTION"
          : isFlowScene
            ? "HOW IT FLOWS"
            : isEven
              ? "EXAMPLE / INSIGHT"
              : "KEY POINT";
  const cardFill = isEven ? PALETTE.bg : PALETTE.surface;
  const cardStroke = isEven ? accent : PALETTE.border;
  const cardStrokeW = isEven ? 3 : 2;

  const subtitleBlock = hideStaticSubtitle
    ? (isFinal
        ? `<rect x="${pad}" y="1588" width="${safeCardWidth}" height="56" rx="28" fill="${accentSoft}" />
  <text x="${pad + safeCardWidth / 2}" y="1623" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">SAVE THIS  •  FOLLOW @${escapeXml(brandName.toUpperCase())}</text>`
        : "")
    : `
  <rect x="${pad}" y="1350" width="${safeCardWidth}" height="210" rx="20" fill="${PALETTE.subtitleBg}" />
  <text font-family="${uiFont}" font-size="34" font-weight="600" fill="#FFFFFF" text-anchor="middle">
    ${subtitleLines
      .map(
        (line, idx) =>
          `<tspan x="${pad + safeCardWidth / 2}" y="${1424 + idx * 48}">${escapeXml(line)}</tspan>`,
      )
      .join("")}
  </text>`;

  // Rich middle visual block when scene matches Hook / AI Vector Diagram / Image / Comparison / Code / Flow
  const cleanVectorDiagram =
    typeof sceneImageDataUrl === "string" && sceneImageDataUrl.trim().startsWith("<g")
      ? sceneImageDataUrl.trim()
      : null;
  const cleanSceneImg =
    typeof sceneImageDataUrl === "string" && sceneImageDataUrl.startsWith("data:image/")
      ? sceneImageDataUrl
      : null;

  const renderDynamicMiddleVisual = (): string | null => {
    if (cleanVectorDiagram) {
      return `
  <rect x="${pad}" y="790" width="${safeCardWidth}" height="320" rx="22" fill="#0F172A" stroke="${accent}" stroke-width="2.5" />
  <svg x="${pad}" y="790" width="${safeCardWidth}" height="320" viewBox="0 0 868 320">
    ${cleanVectorDiagram}
  </svg>
  <rect x="${pad}" y="1126" width="${safeCardWidth}" height="154" rx="18" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="30" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(wrapText(scene.narrationText, 34, 2), pad + 28, 1184, 44)}
  </text>`;
    }
    if (isHook && cleanSceneImg) {
      return `
  <defs>
    <clipPath id="hookImgClip"><rect x="${pad}" y="790" width="${safeCardWidth}" height="460" rx="26" /></clipPath>
  </defs>
  <rect x="${pad}" y="790" width="${safeCardWidth}" height="460" rx="26" fill="#FFFFFF" />
  <!-- Oversize image height/width by ~16% inside clipPath to physically crop out any bottom/corner watermark -->
  <image href="${escapeXml(cleanSceneImg)}" x="${pad - 24}" y="782" width="${safeCardWidth + 48}" height="545" clip-path="url(#hookImgClip)" preserveAspectRatio="xMidYMin slice" />
  <rect x="${pad}" y="790" width="${safeCardWidth}" height="460" rx="26" fill="#0B1120" opacity="0.56" stroke="${accent}" stroke-width="2.5" />
  <text x="${pad + 34}" y="856" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">QUICK BREAKDOWN</text>
  <text font-family="${uiFont}" font-size="38" font-weight="700" fill="#FFFFFF">
    ${renderMultilineTspan(wrapText(scene.narrationText, 28, 4), pad + 34, 932, 54)}
  </text>`;
    }

    if (cleanSceneImg && !isCodeScene && !isComparison) {
      return `
  <defs>
    <clipPath id="sceneImgClip"><rect x="${pad}" y="790" width="${safeCardWidth}" height="320" rx="22" /></clipPath>
  </defs>
  <rect x="${pad}" y="790" width="${safeCardWidth}" height="320" rx="22" fill="#FFFFFF" />
  <!-- Oversize image height/width by ~18% inside clipPath to physically crop out any bottom/corner watermark -->
  <image href="${escapeXml(cleanSceneImg)}" x="${pad - 24}" y="782" width="${safeCardWidth + 48}" height="385" clip-path="url(#sceneImgClip)" preserveAspectRatio="xMidYMin slice" />
  <rect x="${pad}" y="790" width="${safeCardWidth}" height="320" rx="22" fill="none" stroke="${accent}" stroke-width="2.5" />
  <rect x="${pad}" y="1126" width="${safeCardWidth}" height="154" rx="18" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="30" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(wrapText(scene.narrationText, 34, 2), pad + 28, 1184, 44)}
  </text>`;
    }

    if (isHook) {
      return `
  <rect x="${pad}" y="860" width="${safeCardWidth}" height="320" rx="24" fill="${PALETTE.surface}" stroke="${accent}" stroke-width="2.5" />
  <text x="${pad + 34}" y="924" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${accent}">QUICK BREAKDOWN</text>
  <text font-family="${uiFont}" font-size="40" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(wrapText(scene.narrationText, 28, 3), pad + 34, 998, 58)}
  </text>`;
    }

    if (isComparison) {
      const halfW = Math.floor((safeCardWidth - 20) / 2);
      const parts = scene.narrationText.split(/\b(?:instead|vs\.?|but)\b/i);
      const leftLines = wrapText((parts[0] ?? scene.narrationText).trim(), 16, 4);
      const rightLines = wrapText((parts[1] ?? heroText).trim(), 16, 4);
      return `
  <rect x="${pad}" y="810" width="${halfW}" height="430" rx="20" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="2.5" />
  <text x="${pad + 24}" y="868" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.red}">X  AVOID</text>
  <text font-family="${uiFont}" font-size="31" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(leftLines, pad + 24, 932, 48)}
  </text>
  <rect x="${pad + halfW + 20}" y="810" width="${halfW}" height="430" rx="20" fill="${PALETTE.greenSoft}" stroke="${PALETTE.green}" stroke-width="2.5" />
  <text x="${pad + halfW + 44}" y="868" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.green}">✓  BETTER</text>
  <text font-family="${uiFont}" font-size="31" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(rightLines, pad + halfW + 44, 932, 48)}
  </text>`;
    }

    if (isCodeScene) {
      const codeLines = wrapText(scene.narrationText, 34, 5);
      return `
  <rect x="${pad}" y="810" width="${safeCardWidth}" height="430" rx="20" fill="#0F172A" stroke="#334155" stroke-width="2.5" />
  <circle cx="${pad + 32}" cy="848" r="8" fill="#EF4444" />
  <circle cx="${pad + 60}" cy="848" r="8" fill="#F59E0B" />
  <circle cx="${pad + 88}" cy="848" r="8" fill="#10B981" />
  <text x="${pad + 116}" y="855" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="#94A3B8">LIVE CODE</text>
  <text font-family="DejaVu Sans Mono" font-size="29" fill="#38BDF8">
    ${renderMultilineTspan(codeLines, pad + 32, 922, 52)}
  </text>`;
    }

    if (isFlowScene) {
      const segments = scene.narrationText
        .split(/(?:->|→|\.|\bthen\b)/i)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);
      const steps = segments.length >= 2 ? segments : [heroText, scene.narrationText];
      return steps
        .map((step, idx) => {
          const boxY = 805 + idx * 148;
          return `
  <rect x="${pad}" y="${boxY}" width="${safeCardWidth}" height="118" rx="18" fill="${PALETTE.surface}" stroke="${idx === steps.length - 1 ? accent : PALETTE.border}" stroke-width="2.5" />
  <rect x="${pad + 20}" y="${boxY + 33}" width="52" height="52" rx="14" fill="${accent}" />
  <text x="${pad + 46}" y="${boxY + 67}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">0${idx + 1}</text>
  <text font-family="${uiFont}" font-size="30" font-weight="600" fill="${PALETTE.ink}">
    ${renderMultilineTspan(wrapText(step, 28, 2), pad + 92, boxY + 50, 40)}
  </text>`;
        })
        .join("");
    }

    return null;
  };
  const dynamicMiddle = renderDynamicMiddleVisual();

  if (templateId === "split_banner") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="780" fill="${accent}" />
  <text x="${pad}" y="128" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF" opacity="0.9">${escapeXml(formatPillarLabel(pillar))}</text>
  <rect x="${pad}" y="154" width="${W - pad * 2}" height="8" rx="4" fill="#FFFFFF" opacity="0.28" />
  <rect x="${pad}" y="154" width="${progressWidth}" height="8" rx="4" fill="#FFFFFF" />
  <text font-family="${uiFont}" font-size="${isHook ? 76 : 70}" font-weight="700" fill="#FFFFFF">
    ${renderMultilineTspan(heroLines, pad, 300, 88)}
  </text>

  ${dynamicMiddle ?? `<rect x="${pad}" y="840" width="${safeCardWidth}" height="430" rx="22" fill="${cardFill}" stroke="${cardStroke}" stroke-width="${cardStrokeW}" />
  <text x="${pad + 34}" y="900" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">${cardLabel}</text>
  <text font-family="${uiFont}" font-size="38" font-weight="500" fill="${PALETTE.ink}">
    ${renderMultilineTspan(narrationLines, pad + 34, 968, 56)}
  </text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "terminal_card") {
    const winW = W - 128;
    const gutterNums = [1, 2, 3, 4, 5, 6, 7, 8]
      .map((n, idx) => `<text x="108" y="${336 + idx * 112}" font-family="DejaVu Sans Mono" font-size="20" fill="${PALETTE.subtle}" opacity="0.55">${String(n).padStart(2, "0")}</text>`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  <rect x="64" y="100" width="${winW}" height="${H - 280}" rx="26" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2.5" />
  <circle cx="110" cy="148" r="10" fill="#EF4444" />
  <circle cx="144" cy="148" r="10" fill="#F59E0B" />
  <circle cx="178" cy="148" r="10" fill="#10B981" />
  <text x="${W - 104}" y="156" text-anchor="end" font-family="DejaVu Sans Mono" font-size="19" font-weight="700" fill="${accent}">${stepBadge}</text>
  <rect x="104" y="182" width="${W - 208}" height="6" rx="3" fill="${PALETTE.border}" />
  <rect x="104" y="182" width="${Math.round(((W - 208) * scene.sceneIndex) / Math.max(1, totalScenes))}" height="6" rx="3" fill="${accent}" />
  <line x1="156" y1="220" x2="156" y2="${H - 220}" stroke="${PALETTE.border}" stroke-width="1.5" opacity="0.7" />
  ${gutterNums}

  <text x="182" y="290" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${accent}">&gt; ${escapeXml(formatPillarLabel(pillar))}</text>
  <text font-family="${uiFont}" font-size="62" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(heroLines, 182, 365, 80)}
  </text>
  ${dynamicMiddle ?? `<rect x="182" y="790" width="${W - 318}" height="430" rx="20" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="214" y="850" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">// ${isFinal ? "TAKEAWAY" : "KEY POINT"}</text>
  <text font-family="${uiFont}" font-size="35" font-weight="500" fill="${PALETTE.ink}">
    ${renderMultilineTspan(narrationLines, 214, 920, 52)}
  </text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "bento_highlight") {
    const leftTileW = 190;
    const rightTileW = W - pad * 2 - leftTileW - 20;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  <rect x="${pad}" y="110" width="${leftTileW}" height="150" rx="26" fill="${accent}" />
  <text x="${pad + leftTileW / 2}" y="198" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="64" font-weight="700" fill="#FFFFFF">${String(scene.sceneIndex).padStart(2, "0")}</text>
  <rect x="${pad + leftTileW + 20}" y="110" width="${rightTileW}" height="150" rx="26" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  ${renderBrandHeaderText({ x: pad + leftTileW + 48, y: 170, brandName, logoUrl, fontFamily: uiFont, fontSize: 26, fill: PALETTE.ink, logoSize: 36 })}
  <text x="${pad + leftTileW + 48}" y="226" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${escapeXml(formatPillarLabel(pillar))}</text>

  <rect x="${pad}" y="284" width="${W - pad * 2}" height="480" rx="28" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="66" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(heroLines, pad + 34, 410, 82)}
  </text>

  ${dynamicMiddle ?? `<rect x="${pad}" y="790" width="${safeCardWidth}" height="480" rx="28" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <text x="${pad + 34}" y="854" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${isFinal ? "FINAL TAKEAWAY" : "KEY POINT"}</text>
  <text font-family="${uiFont}" font-size="38" font-weight="500" fill="${PALETTE.ink}">
    ${renderMultilineTspan(narrationLines, pad + 34, 926, 56)}
  </text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "handwritten_accent") {
    const words = heroText.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const splitAt = Math.max(1, Math.ceil(words.length * 0.6));
    const topWords = wrapText(words.slice(0, splitAt).join(" ").toUpperCase(), 20, 3);
    const scriptWords = wrapText(words.slice(splitAt).join(" ") || formatPillarLabel(pillar), 18, 2);
    const scriptY = 340 + topWords.length * 72 + 12;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  ${renderBrandHeaderText({ x: pad, y: 130, brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.subtle, letterSpacing: "2", logoSize: 38 })}
  <text x="${W - pad}" y="130" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${accent}">${stepBadge}</text>
  <text font-family="${uiFont}" font-size="58" font-weight="700" fill="${PALETTE.ink}" text-anchor="middle">${renderCenteredMultilineTspan(topWords, W / 2, 340, 72)}</text>
  <text font-family="Caveat" font-size="102" font-weight="700" fill="${accent}" text-anchor="middle">${renderCenteredMultilineTspan(scriptWords, W / 2, scriptY, 100)}</text>
  <path d="M ${W / 2 - 210} ${scriptY + 18} Q ${W / 2 - 80} ${scriptY + 12} ${W / 2 + 20} ${scriptY + 16}" fill="none" stroke="${PALETTE.ink}" stroke-width="6" stroke-linecap="round" />

  ${dynamicMiddle ?? `<rect x="${pad}" y="820" width="${safeCardWidth}" height="430" rx="22" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="38" font-weight="500" fill="${PALETTE.ink}">
    ${renderMultilineTspan(narrationLines, pad + 34, 910, 56)}
  </text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "radar_badge") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  ${renderConcentricRings(W - 80, H * 0.5, PALETTE.ink, 0.06)}
  ${renderBrandHeaderText({ x: pad, y: 132, brandName, logoUrl, fontFamily: uiFont, fontSize: 28, fill: PALETTE.ink, letterSpacing: "2", logoSize: 42 })}
  <text x="${W - pad}" y="132" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.subtle}">${stepBadge}</text>
  <rect x="${pad}" y="200" width="${Math.min(540, formatPillarLabel(pillar).length * 16 + 56)}" height="54" rx="10" fill="${accent}" />
  <text x="${pad + 26}" y="235" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">${escapeXml(formatPillarLabel(pillar))}</text>
  <text font-family="${uiFont}" font-size="74" font-weight="700">
    ${renderSplitAccentHeadline(heroLines, pad, 410, 92, PALETTE.ink, accent)}
  </text>
  ${dynamicMiddle ?? `<text font-family="${uiFont}" font-size="38" font-weight="500" fill="${PALETTE.muted}">
    ${renderMultilineTspan(narrationLines, pad, 900, 56)}
  </text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "learner_notes") {
    const ruledLines = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      .map((idx) => `<line x1="0" y1="${260 + idx * 110}" x2="${W}" y2="${260 + idx * 110}" stroke="${PALETTE.border}" stroke-width="1.5" opacity="0.55" />`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${ruledLines}
  <line x1="62" y1="0" x2="62" y2="${H}" stroke="${accent}" stroke-width="3" opacity="0.55" />
  ${renderBrandHeaderText({ x: pad + 10, y: 136, brandName: `${brandName.toUpperCase()} / NOTES`, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.ink, logoSize: 38 })}
  <text x="${W - pad}" y="136" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.ink}">${stepBadge}</text>
  <path d="M ${W - pad - 72} 250 L ${W - pad} 250 L ${W - pad} 322 M ${W - pad} 250 L ${W - pad - 80} 330" fill="none" stroke="${accent}" stroke-width="14" stroke-linecap="round" />
  <text font-family="${uiFont}" font-size="68" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(heroLines, pad + 10, 420, 86)}</text>
  ${dynamicMiddle ?? `<text font-family="${uiFont}" font-size="38" fill="${PALETTE.muted}">${renderMultilineTspan(narrationLines, pad + 10, 880, 56)}</text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "paper_clip") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.surface}" />
  ${renderBrandHeaderText({ x: pad, y: 136, brandName: brandName.toUpperCase(), logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 24, fill: PALETTE.ink, logoSize: 38 })}
  <text x="${W - pad}" y="136" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.subtle}">${stepBadge}</text>
  <rect x="44" y="238" width="${W - 104}" height="${H - 470}" rx="12" fill="${PALETTE.border}" opacity="0.55" />
  <rect x="28" y="220" width="${W - 104}" height="${H - 470}" rx="12" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="2" />
  <path d="M ${W - 210} 180 v 150 a 34 34 0 0 0 68 0 v -130 a 22 22 0 0 0 -44 0 v 110" fill="none" stroke="${accent}" stroke-width="10" stroke-linecap="round" />
  <text font-family="${uiFont}" font-size="68" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(heroLines, pad, 390, 86)}</text>
  ${dynamicMiddle ?? `<text font-family="${uiFont}" font-size="38" fill="${PALETTE.muted}">${renderMultilineTspan(narrationLines, pad, 860, 56)}</text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "minimal_serif") {
    const cleanLogo = typeof logoUrl === "string" && logoUrl.startsWith("data:image/") ? logoUrl : null;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <rect x="${pad + 14}" y="${pad + 14}" width="${W - (pad + 14) * 2}" height="${H - (pad + 14) * 2}" fill="none" stroke="${PALETTE.border}" stroke-width="1" />
  ${cleanLogo ? `<image href="${escapeXml(cleanLogo)}" x="${W / 2 - 24}" y="136" width="48" height="48" preserveAspectRatio="xMidYMid meet" />` : ""}
  <text x="${W / 2}" y="236" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.subtle}">${escapeXml(formatPillarLabel(pillar))}  •  ${stepBadge}</text>
  <text font-family="${uiFont}" font-size="70" font-weight="700" fill="${PALETTE.ink}" text-anchor="middle">${renderCenteredMultilineTspan(heroLines, W / 2, 430, 88)}</text>
  <line x1="${W / 2 - 140}" y1="785" x2="${W / 2 - 24}" y2="785" stroke="${accent}" stroke-width="2" />
  <polygon points="${W / 2},777 ${W / 2 + 8},785 ${W / 2},793 ${W / 2 - 8},785" fill="${accent}" />
  <line x1="${W / 2 + 24}" y1="785" x2="${W / 2 + 140}" y2="785" stroke="${accent}" stroke-width="2" />
  ${dynamicMiddle ?? `<text font-family="${uiFont}" font-size="36" font-style="italic" fill="${accent}" text-anchor="middle">${renderCenteredMultilineTspan(narrationLines, W / 2, 880, 54)}</text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "blueprint_grid") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="sceneBpGrid" width="54" height="54" patternUnits="userSpaceOnUse">
      <path d="M 54 0 L 0 0 0 54" fill="none" stroke="${PALETTE.border}" stroke-width="1.2" opacity="0.6" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#sceneBpGrid)" />
  <rect x="${pad}" y="114" width="94" height="48" rx="8" fill="${accent}" />
  <text x="${pad + 47}" y="146" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="#FFFFFF">[${String(scene.sceneIndex).padStart(2, "0")}]</text>
  ${renderBrandHeaderText({ x: pad + 114, y: 147, brandName, logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 24, fill: PALETTE.ink, letterSpacing: "1.5", logoSize: 38 })}
  <text font-family="${uiFont}" font-size="70" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(heroLines, pad, 390, 88)}</text>
  ${dynamicMiddle ?? `<rect x="${pad}" y="820" width="${safeCardWidth}" height="410" rx="18" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
  <text font-family="${uiFont}" font-size="38" fill="${PALETTE.ink}">${renderMultilineTspan(narrationLines, pad + 34, 910, 56)}</text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "glass_aurora") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="sceneAuroraA" cx="85%" cy="18%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.45" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="sceneAuroraB" cx="15%" cy="82%" r="55%">
      <stop offset="0%" stop-color="${PALETTE.green}" stop-opacity="0.34" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="sceneRibbon" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.26" />
      <stop offset="100%" stop-color="${PALETTE.green}" stop-opacity="0.20" />
    </linearGradient>
    <linearGradient id="sceneSpecular" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.65" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
    <pattern id="auroraDotsScene" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="16" cy="16" r="1.5" fill="${PALETTE.ink}" opacity="0.12" />
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#auroraDotsScene)" />
  <rect width="${W}" height="${H}" fill="url(#sceneAuroraA)" />
  <rect width="${W}" height="${H}" fill="url(#sceneAuroraB)" />
  <polygon points="0,340 ${W},150 ${W},620 0,810" fill="url(#sceneRibbon)" />
  <circle cx="${W - 130}" cy="340" r="165" fill="${accent}" fill-opacity="0.15" />
  <circle cx="${W - 130}" cy="340" r="165" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2" />
  <circle cx="${W - 130}" cy="340" r="220" fill="none" stroke="${PALETTE.green}" stroke-opacity="0.30" stroke-width="1.5" stroke-dasharray="10 10" />
  <rect x="64" y="114" width="${W - 96}" height="${H - 250}" rx="42" fill="${accent}" fill-opacity="0.10" />
  <rect x="44" y="94" width="${W - 96}" height="${H - 250}" rx="42" fill="${PALETTE.surface}" fill-opacity="0.86" stroke="${accent}" stroke-opacity="0.45" stroke-width="2" />
  <line x1="92" y1="96" x2="${W - 140}" y2="96" stroke="url(#sceneSpecular)" stroke-width="3" />
  ${renderBrandHeaderText({ x: pad + 10, y: 162, brandName, logoUrl, fontFamily: uiFont, fontSize: 26, fill: PALETTE.ink, logoSize: 38 })}
  <circle cx="${W - pad - 48}" cy="150" r="44" fill="none" stroke="${accent}" stroke-opacity="0.42" stroke-width="2" />
  <circle cx="${W - pad - 48}" cy="150" r="36" fill="${accent}" />
  <text x="${W - pad - 48}" y="158" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="19" font-weight="700" fill="#FFFFFF">${stepBadge}</text>
  <text font-family="${uiFont}" font-size="68" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(heroLines, pad + 10, 366, 86)}
  </text>
  ${dynamicMiddle ?? `<rect x="${pad + 10}" y="820" width="${safeCardWidth - 16}" height="410" rx="28" fill="${PALETTE.bg}" fill-opacity="0.86" stroke="${accent}" stroke-opacity="0.65" stroke-width="2" />
  <circle cx="${pad + 46}" cy="874" r="6" fill="${accent}" />
  <text x="${pad + 62}" y="881" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${cardLabel}</text>
  <text font-family="${uiFont}" font-size="37" font-weight="500" fill="${PALETTE.ink}">${renderMultilineTspan(narrationLines, pad + 40, 948, 54)}</text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "magazine_kinetic") {
    const bigNum = String(scene.sceneIndex).padStart(2, "0");
    const magLeft = 136;
    const magW = W - magLeft - 128;
    const magHeroLines = wrapText(scene.onScreenText || scene.narrationText, 16, 4);
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="0" y="0" width="92" height="${H}" fill="${PALETTE.ink}" />
  <rect x="0" y="0" width="92" height="176" fill="${accent}" />
  <text x="46" y="106" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="32" font-weight="700" fill="#FFFFFF">${bigNum}</text>
  <text x="46" y="${H / 2 + 40}" text-anchor="middle" transform="rotate(-90 46 ${H / 2 + 40})" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="${PALETTE.bg}" letter-spacing="5">${escapeXml(brandName.toUpperCase())}</text>
  <rect x="24" y="${H - 220}" width="44" height="5" fill="${PALETTE.bg}" opacity="0.85" />
  <rect x="24" y="${H - 205}" width="44" height="12" fill="${accent}" />
  <rect x="24" y="${H - 183}" width="44" height="4" fill="${PALETTE.bg}" opacity="0.7" />
  <rect x="24" y="${H - 170}" width="44" height="16" fill="${PALETTE.bg}" opacity="0.9" />
  <rect x="24" y="${H - 144}" width="44" height="6" fill="${accent}" />
  <rect x="24" y="${H - 128}" width="44" height="9" fill="${PALETTE.bg}" opacity="0.8" />
  <text x="${W - 36}" y="420" text-anchor="end" font-family="DejaVu Sans" font-size="320" font-weight="700" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.22">${bigNum}</text>
  <rect x="${magLeft}" y="104" width="${magW}" height="6" fill="${PALETTE.ink}" />
  <line x1="${magLeft}" y1="114" x2="${W - 128}" y2="114" stroke="${PALETTE.ink}" stroke-width="1.5" />
  ${renderBrandHeaderText({ x: magLeft, y: 158, brandName: brandName.toUpperCase(), logoUrl, fontFamily: "DejaVu Sans Mono", fontSize: 22, fill: PALETTE.ink, letterSpacing: "2", logoSize: 36 })}
  <text x="${W - 128}" y="158" text-anchor="end" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">${stepBadge}</text>
  <line x1="${magLeft}" y1="184" x2="${W - 128}" y2="184" stroke="${PALETTE.ink}" stroke-width="2" />
  <rect x="${magLeft - 14}" y="314" width="${Math.min(magW + 14, 620)}" height="${magHeroLines.length * 88 + 30}" fill="${accent}" fill-opacity="0.14" />
  <rect x="${magLeft - 14}" y="314" width="12" height="${magHeroLines.length * 88 + 30}" fill="${accent}" />
  <path d="M ${W - 128 - 28} 314 H ${W - 128} V 342" fill="none" stroke="${PALETTE.ink}" stroke-width="3" />
  <text font-family="${uiFont}" font-size="70" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(magHeroLines, magLeft + 14, 390, 88)}
  </text>
  ${dynamicMiddle ?? `<rect x="${magLeft}" y="820" width="10" height="390" fill="${accent}" />
  <text x="${magLeft + 34}" y="868" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">${cardLabel}</text>
  <text font-family="${uiFont}" font-size="37" font-weight="500" fill="${PALETTE.ink}">${renderMultilineTspan(narrationLines, magLeft + 34, 938, 56)}</text>`}
  ${subtitleBlock}
</svg>`;
  }

  if (templateId === "kinetic_story_cards") {
    const sceneDur = Math.max(2, scene.durationMs / 1000);
    return renderKineticStoryFrameSvg({
      scene,
      totalScenes,
      brandName,
      pillar,
      fontFamily: params.fontFamily,
      theme: params.theme,
      logoUrl,
      hideStaticSubtitle: params.hideStaticSubtitle,
      sceneImageDataUrl: params.sceneImageDataUrl,
      localTimeSec: sceneDur * 0.72,
      sceneDurationSec: sceneDur,
      remainingTotalSec: Math.max(1, (totalScenes - scene.sceneIndex + 1) * sceneDur),
      isLastScene: scene.sceneIndex >= totalScenes,
    });
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect x="0" y="0" width="${W}" height="14" fill="${accent}" />

  <!-- Top Brand & Progress -->
  ${renderBrandHeaderText({ x: pad, y: 130, brandName, logoUrl, fontFamily: uiFont, fontSize: 28, fill: PALETTE.ink, letterSpacing: "1.5", logoSize: 42 })}
  <text x="${W - pad}" y="130" text-anchor="end" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${PALETTE.muted}">${stepBadge}</text>

  <!-- Progress Track -->
  <rect x="${pad}" y="158" width="${W - pad * 2}" height="8" rx="4" fill="${PALETTE.border}" />
  <rect x="${pad}" y="158" width="${progressWidth}" height="8" rx="4" fill="${accent}" />

  <!-- Pillar Badge -->
  <rect x="${pad}" y="220" width="${Math.min(480, formatPillarLabel(pillar).length * 15 + 44)}" height="46" rx="8" fill="${accentSoft}" />
  <text x="${pad + 22}" y="250" font-family="DejaVu Sans Mono" font-size="20" font-weight="700" fill="${accent}">${escapeXml(formatPillarLabel(pillar))}</text>

  <!-- On-Screen Hero Key Point -->
  <text font-family="${uiFont}" font-size="${isHook ? 76 : 70}" font-weight="700" fill="${PALETTE.ink}">
    ${renderMultilineTspan(heroLines, pad, 400, 88)}
  </text>

  <!-- Clean Key Point Card (IG/YT Right Safe-Zone Aware) -->
  ${dynamicMiddle ?? `<rect x="${pad}" y="820" width="${safeCardWidth}" height="410" rx="22" fill="${cardFill}" stroke="${cardStroke}" stroke-width="${cardStrokeW}" />
  <rect x="${pad}" y="820" width="10" height="410" rx="5" fill="${accent}" />
  <text x="${pad + 38}" y="882" font-family="DejaVu Sans Mono" font-size="21" font-weight="700" fill="${accent}">${cardLabel}</text>
  <text font-family="${uiFont}" font-size="38" font-weight="500" fill="${PALETTE.ink}">
    ${renderMultilineTspan(narrationLines, pad + 38, 952, 56)}
  </text>`}

  <!-- High-Contrast Timed Subtitle Bar (IG Reels & YT Shorts Safe Zone: y=1350..1560) -->
  ${subtitleBlock}
</svg>`;
}

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function animProgress(t: number, start: number, dur: number): number {
  return easeOutCubic((t - start) / Math.max(0.05, dur));
}

function splitKineticPhrases(raw: string): string[] {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[.!?])\s+|,\s+|;\s+|\s+—\s+|\s+-\s+|\s*\|\s*/)
    .map((p) => p.trim().replace(/[.,;]+$/, ""))
    .filter((p) => p.length > 2);
  if (parts.length >= 2) return parts.slice(0, 4);
  const words = cleaned.split(" ");
  if (words.length <= 6) return [cleaned];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
}

/**
 * Renders a single animated 1080x1920 SVG frame for the `kinetic_story_cards`
 * template, complete with countdown timer, segmented story bar, 2-color headline,
 * staggered UI cards, stamp slam, and diagonal wipe transition.
 */
export function renderKineticStoryFrameSvg(params: {
  scene: ContentSceneInput;
  totalScenes: number;
  brandName: string;
  pillar: string;
  fontFamily?: string;
  theme?: string;
  logoUrl?: string | null;
  hideStaticSubtitle?: boolean;
  sceneImageDataUrl?: string | null;
  localTimeSec: number;
  sceneDurationSec: number;
  remainingTotalSec: number;
  isLastScene: boolean;
}): string {
  const { scene, totalScenes, brandName, pillar, logoUrl } = params;
  const PALETTE = THEME_PALETTES[normalizeRenderTheme(params.theme)];
  const uiFont = normalizeRenderFont(params.fontFamily);
  const W = 1080;
  const H = 1920;
  const pad = 76;
  const safeW = W - pad * 2;
  const t = Math.max(0, params.localTimeSec);
  const dur = Math.max(1.2, params.sceneDurationSec);
  const isHook = scene.sceneIndex === 1;
  const isPositive = params.isLastScene || scene.sceneIndex % 3 === 0;
  const accent = isPositive ? PALETTE.green : PALETTE.red;
  const accentSoft = isPositive ? PALETTE.greenSoft : PALETTE.redSoft;

  const remSec = Math.max(0, Math.ceil(params.remainingTotalSec));
  const remMin = Math.floor(remSec / 60);
  const remS = remSec % 60;
  const countdownText = `${remMin}:${String(remS).padStart(2, "0")}`;
  const stepText = `${String(scene.sceneIndex).padStart(2, "0")} / ${String(totalScenes).padStart(2, "0")}`;

  // Segmented Story Progress Bar
  const segGap = 10;
  const segCount = Math.max(1, totalScenes);
  const segW = (safeW - segGap * (segCount - 1)) / segCount;
  const scenePct = Math.max(0.04, Math.min(1, t / dur));
  const progressSegments = Array.from({ length: segCount }, (_, idx) => {
    const sx = pad + idx * (segW + segGap);
    if (idx < scene.sceneIndex - 1) {
      return `<rect x="${sx.toFixed(1)}" y="142" width="${segW.toFixed(1)}" height="6" rx="3" fill="${PALETTE.ink}" />`;
    }
    if (idx === scene.sceneIndex - 1) {
      const fillW = Math.max(6, segW * scenePct);
      return `<rect x="${sx.toFixed(1)}" y="142" width="${segW.toFixed(1)}" height="6" rx="3" fill="${PALETTE.border}" />
  <rect x="${sx.toFixed(1)}" y="142" width="${fillW.toFixed(1)}" height="6" rx="3" fill="${PALETTE.ink}" />`;
    }
    return `<rect x="${sx.toFixed(1)}" y="142" width="${segW.toFixed(1)}" height="6" rx="3" fill="${PALETTE.border}" />`;
  }).join("\n  ");

  // Kicker label
  const kickerNum = String(scene.sceneIndex).padStart(2, "0");
  const kickerLabel = isHook
    ? "The hook"
    : params.isLastScene
      ? "Next step"
      : scene.sceneIndex % 3 === 2
        ? "The problem"
        : scene.sceneIndex % 3 === 0
          ? "The fix"
          : "The breakdown";

  // 2-Color Headline
  const heroSource = (scene.onScreenText || scene.narrationText).replace(/\s+/g, " ").trim();
  const hWords = heroSource.split(" ").filter(Boolean);
  const splitAt = hWords.length <= 2 ? 1 : Math.max(1, Math.ceil(hWords.length * 0.58));
  const leadWords = hWords.slice(0, splitAt).join(" ");
  const accentWords = hWords.slice(splitAt).join(" ");
  const leadLines = wrapText(leadWords, 17, 2);
  const accentLines = accentWords ? wrapText(accentWords, 17, 2) : [];

  const headP = animProgress(t, 0.04, 0.30);
  const headDy = ((1 - headP) * 26).toFixed(1);
  const headOp = headP.toFixed(2);
  const leadY = 338;
  const accentY = leadY + leadLines.length * 88;
  const cardsTop = Math.max(540, accentY + accentLines.length * 88 + 44);

  // Build scene-specific animated UI cards
  const phrases = splitKineticPhrases(scene.narrationText);
  const p1 = phrases[0] || scene.onScreenText || "Key concept";
  const p2 = phrases[1] || scene.subtitleText || "Core breakdown";
  const p3 = phrases[2] || "Apply this directly in your workflow";
  const p4 = phrases[3] || formatPillarLabel(pillar);

  let cardsSvg = "";

  if (isHook) {
    // Archetype 1: Notification Card + Deal/Impact Card with Slamming Stamp + Takeaway
    const c1p = animProgress(t, 0.12, 0.34);
    const c1dx = ((1 - c1p) * 140).toFixed(1);
    const c2p = animProgress(t, 0.52, 0.34);
    const c2dy = ((1 - c2p) * 90).toFixed(1);
    const stampP = animProgress(t, 1.05, 0.24);
    const stampScale = (1.45 - 0.45 * stampP).toFixed(3);
    const takeP = animProgress(t, 1.25, 0.30);
    const p1Lines = wrapText(p1, 34, 2);
    const p2Lines = wrapText(p2, 24, 2);
    const p3Lines = wrapText(p3, 30, 2);

    cardsSvg = `
  <g transform="translate(${c1dx}, 0)" opacity="${c1p.toFixed(2)}">
    <rect x="${pad + 4}" y="${cardsTop + 10}" width="${safeW}" height="210" rx="26" fill="#0F172A" fill-opacity="0.06" />
    <rect x="${pad}" y="${cardsTop}" width="${safeW}" height="210" rx="26" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
    <circle cx="${pad + 56}" cy="${cardsTop + 66}" r="26" fill="${PALETTE.redSoft}" />
    <polygon points="${pad + 58},${cardsTop + 50} ${pad + 46},${cardsTop + 68} ${pad + 56},${cardsTop + 68} ${pad + 54},${cardsTop + 82} ${pad + 66},${cardsTop + 64} ${pad + 56},${cardsTop + 64}" fill="${PALETTE.red}" />
    <text x="${pad + 98}" y="${cardsTop + 64}" font-family="${uiFont}" font-size="24" font-weight="700" fill="${PALETTE.ink}">${escapeXml(brandName)}  •  ${escapeXml(formatPillarLabel(pillar))}</text>
    <text x="${W - pad - 28}" y="${cardsTop + 64}" text-anchor="end" font-family="DejaVu Sans Mono" font-size="18" fill="${PALETTE.subtle}">now</text>
    <text font-family="${uiFont}" font-size="30" fill="${PALETTE.muted}">${renderMultilineTspan(p1Lines, pad + 32, cardsTop + 132, 44)}</text>
  </g>

  <g transform="translate(0, ${c2dy})" opacity="${c2p.toFixed(2)}">
    <rect x="${pad + 4}" y="${cardsTop + 246}" width="${safeW}" height="228" rx="26" fill="#0F172A" fill-opacity="0.06" />
    <rect x="${pad}" y="${cardsTop + 236}" width="${safeW}" height="228" rx="26" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
    <text x="${pad + 32}" y="${cardsTop + 286}" font-family="DejaVu Sans Mono" font-size="20" fill="${PALETTE.subtle}">${escapeXml(formatPillarLabel(pillar))}</text>
    <rect x="${W - pad - 186}" y="${cardsTop + 258}" width="154" height="36" rx="18" fill="${stampP > 0.3 ? PALETTE.redSoft : "#FEF3C7"}" />
    <text x="${W - pad - 109}" y="${cardsTop + 282}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="17" font-weight="700" fill="${stampP > 0.3 ? PALETTE.red : "#D97706"}">${stampP > 0.3 ? "• CRITICAL" : "• ACTIVE"}</text>
    <text font-family="${uiFont}" font-size="44" font-weight="700" fill="${stampP > 0.3 ? PALETTE.subtle : PALETTE.ink}">${renderMultilineTspan(p2Lines, pad + 32, cardsTop + 362, 56)}</text>
    ${stampP > 0.02 ? `<g transform="translate(${W - pad - 150}, ${cardsTop + 372}) rotate(-8) scale(${stampScale})" opacity="${stampP.toFixed(2)}">
      <rect x="-112" y="-36" width="224" height="72" rx="14" fill="${PALETTE.surface}" fill-opacity="0.95" stroke="${PALETTE.red}" stroke-width="4" />
      <rect x="-104" y="-28" width="208" height="56" rx="9" fill="none" stroke="${PALETTE.red}" stroke-opacity="0.35" stroke-width="1.5" />
      <text x="0" y="10" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="28" font-weight="700" fill="${PALETTE.red}" letter-spacing="3">KEY GAP</text>
    </g>` : ""}
  </g>

  <text font-family="${uiFont}" font-size="38" font-weight="700" fill="${PALETTE.ink}" opacity="${takeP.toFixed(2)}">
    ${renderMultilineTspan(p3Lines, pad, cardsTop + 536, 52)}
  </text>`;
  } else if (params.isLastScene && totalScenes > 1) {
    // Archetype 5: CTA Finale — PROVEN Stamp Callback + Brand-Personalized Green CTA Button with Pulse
    const c1p = animProgress(t, 0.12, 0.34);
    const stampP = animProgress(t, 0.48, 0.25);
    const stampScale = (1.45 - 0.45 * stampP).toFixed(3);
    const ctaP = animProgress(t, 0.82, 0.32);
    const pulseR = (130 + ((t * 45) % 45)).toFixed(1);
    const cardTextLines = wrapText(p1, 22, 2);

    cardsSvg = `
  <g transform="translate(0, ${((1 - c1p) * 60).toFixed(1)})" opacity="${c1p.toFixed(2)}">
    <rect x="${pad + 4}" y="${cardsTop + 20}" width="${safeW}" height="240" rx="28" fill="${PALETTE.green}" fill-opacity="0.10" />
    <rect x="${pad}" y="${cardsTop + 10}" width="${safeW}" height="240" rx="28" fill="${PALETTE.surface}" stroke="${PALETTE.green}" stroke-width="2.5" />
    <text x="${pad + 34}" y="${cardsTop + 62}" font-family="DejaVu Sans Mono" font-size="20" fill="${PALETTE.subtle}">${escapeXml(brandName)}  •  ${escapeXml(formatPillarLabel(pillar))}</text>
    <rect x="${W - pad - 180}" y="${cardsTop + 34}" width="146" height="36" rx="18" fill="${PALETTE.greenSoft}" />
    <text x="${W - pad - 107}" y="${cardsTop + 58}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="17" font-weight="700" fill="${PALETTE.green}">• READY</text>
    <text font-family="${uiFont}" font-size="44" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(cardTextLines, pad + 34, cardsTop + 138, 56)}</text>
    ${stampP > 0.02 ? `<g transform="translate(${W - pad - 150}, ${cardsTop + 156}) rotate(-8) scale(${stampScale})" opacity="${stampP.toFixed(2)}">
      <rect x="-106" y="-36" width="212" height="72" rx="14" fill="${PALETTE.surface}" fill-opacity="0.96" stroke="${PALETTE.green}" stroke-width="4" />
      <rect x="-98" y="-28" width="196" height="56" rx="9" fill="none" stroke="${PALETTE.green}" stroke-opacity="0.35" stroke-width="1.5" />
      <text x="0" y="10" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="28" font-weight="700" fill="${PALETTE.green}" letter-spacing="3">PROVEN</text>
    </g>` : ""}
  </g>

  <g opacity="${ctaP.toFixed(2)}">
    <circle cx="${W / 2}" cy="${cardsTop + 430}" r="${pulseR}" fill="none" stroke="${PALETTE.green}" stroke-opacity="0.24" stroke-width="2.5" />
    <rect x="${W / 2 - 230}" y="${cardsTop + 382}" width="460" height="96" rx="48" fill="${PALETTE.green}" />
    <text x="${W / 2}" y="${cardsTop + 440}" text-anchor="middle" font-family="${uiFont}" font-size="31" font-weight="700" fill="#FFFFFF">Follow @${escapeXml(brandName.replace(/\s+/g, "").toLowerCase())}  →</text>
    <rect x="${W / 2 - 180}" y="${cardsTop + 514}" width="360" height="44" rx="22" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="1.5" />
    <text x="${W / 2}" y="${cardsTop + 543}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="19" font-weight="700" fill="${PALETTE.ink}">${escapeXml(formatPillarLabel(pillar))}</text>
  </g>`;
  } else if (scene.sceneIndex % 3 === 2) {
    // Archetype 2: 3 Stacked Horizontal Icon Cards + Full-Width Dark Alert Box
    const items = [p1, p2, p3];
    const stackSvg = items
      .map((item, idx) => {
        const startT = 0.14 + idx * 0.34;
        const cp = animProgress(t, startT, 0.32);
        const dx = ((1 - cp) * 220).toFixed(1);
        const cy = cardsTop + idx * 144;
        const flipped = t > startT + 0.38;
        const itemWords = item.split(" ");
        const title = itemWords.slice(0, 4).join(" ");
        const sub = itemWords.slice(4, 11).join(" ") || formatPillarLabel(pillar);
        const ix = pad + 55;
        const iy = cy + 61;
        const iconShape =
          idx === 0
            ? `<rect x="${ix - 12}" y="${iy - 14}" width="24" height="28" rx="4" fill="none" stroke="${accent}" stroke-width="2.5" /><line x1="${ix - 6}" y1="${iy - 4}" x2="${ix + 6}" y2="${iy - 4}" stroke="${accent}" stroke-width="2.5" /><line x1="${ix - 6}" y1="${iy + 4}" x2="${ix + 4}" y2="${iy + 4}" stroke="${accent}" stroke-width="2.5" />`
            : idx === 1
              ? `<polygon points="${ix},${iy - 15} ${ix + 15},${iy - 5} ${ix},${iy + 5} ${ix - 15},${iy - 5}" fill="none" stroke="${accent}" stroke-width="2.5" /><polyline points="${ix - 15},${iy + 5} ${ix},${iy + 15} ${ix + 15},${iy + 5}" fill="none" stroke="${accent}" stroke-width="2.5" />`
              : `<path d="M ${ix} ${iy - 15} L ${ix + 13} ${iy - 9} V ${iy + 2} C ${ix + 13} ${iy + 11} ${ix} ${iy + 16} ${ix} ${iy + 16} C ${ix} ${iy + 16} ${ix - 13} ${iy + 11} ${ix - 13} ${iy + 2} V ${iy - 9} Z" fill="none" stroke="${accent}" stroke-width="2.5" />`;
        return `
  <g transform="translate(${dx}, 0)" opacity="${cp.toFixed(2)}">
    <rect x="${pad + 4}" y="${cy + 8}" width="${safeW}" height="122" rx="22" fill="#0F172A" fill-opacity="0.05" />
    <rect x="${pad}" y="${cy}" width="${safeW}" height="122" rx="22" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
    <rect x="${pad + 24}" y="${cy + 30}" width="62" height="62" rx="16" fill="${accentSoft}" />
    ${iconShape}
    <text x="${pad + 108}" y="${cy + 56}" font-family="${uiFont}" font-size="28" font-weight="700" fill="${PALETTE.ink}">${escapeXml(title)}</text>
    <text x="${pad + 108}" y="${cy + 92}" font-family="${uiFont}" font-size="22" fill="${PALETTE.muted}">${escapeXml(sub)}</text>
    ${flipped
      ? `<circle cx="${W - pad - 44}" cy="${cy + 61}" r="22" fill="${accentSoft}" />
    <text x="${W - pad - 44}" y="${cy + 69}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="22" font-weight="700" fill="${accent}">${isPositive ? "✓" : "×"}</text>`
      : `<rect x="${W - pad - 134}" y="${cy + 42}" width="108" height="38" rx="19" fill="${PALETTE.bg}" stroke="${PALETTE.border}" stroke-width="1" />
    <text x="${W - pad - 80}" y="${cy + 67}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="16" font-weight="700" fill="${PALETTE.subtle}">Check</text>`}
  </g>`;
      })
      .join("\n");

    const darkP = animProgress(t, 1.22, 0.34);
    const darkDy = ((1 - darkP) * 90).toFixed(1);
    const darkLines = wrapText(p4, 32, 2);
    cardsSvg = `${stackSvg}
  <g transform="translate(0, ${darkDy})" opacity="${darkP.toFixed(2)}">
    <rect x="${pad}" y="${cardsTop + 444}" width="${safeW}" height="148" rx="24" fill="#111111" />
    <circle cx="${pad + 48}" cy="${cardsTop + 518}" r="24" fill="${accent}" />
    <text x="${pad + 48}" y="${cardsTop + 527}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="24" font-weight="700" fill="#FFFFFF">!</text>
    <text font-family="${uiFont}" font-size="28" font-weight="700" fill="#FFFFFF">${renderMultilineTspan(darkLines, pad + 92, cardsTop + 506, 42)}</text>
  </g>`;
  } else if (scene.sceneIndex % 3 === 0) {
    // Archetype 3: Transformation Flow — 2 Diagonal Cards + Dotted Arc + Moving Dot
    const c1p = animProgress(t, 0.14, 0.32);
    const c2p = animProgress(t, 0.42, 0.32);
    const arcP = animProgress(t, 0.65, 0.55);
    const badgeP = animProgress(t, 1.15, 0.25);
    const fromLines = wrapText(p1, 18, 2);
    const toLines = wrapText(p2, 18, 2);
    const ax = pad + 180;
    const ay = cardsTop + 340;
    const bx = W - pad - 180;
    const by = cardsTop + 190;
    const dotX = (ax + (bx - ax) * arcP).toFixed(1);
    const dotY = (ay + (by - ay) * arcP - Math.sin(arcP * Math.PI) * 110).toFixed(1);

    cardsSvg = `
  <g transform="translate(0, ${((1 - c2p) * 50).toFixed(1)})" opacity="${c2p.toFixed(2)}">
    <rect x="${W - pad - 420}" y="${cardsTop + 20}" width="420" height="190" rx="24" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
    <text x="${W - pad - 388}" y="${cardsTop + 68}" font-family="DejaVu Sans Mono" font-size="19" fill="${PALETTE.subtle}">AFTER / TARGET</text>
    <rect x="${W - pad - 170}" y="${cardsTop + 42}" width="142" height="34" rx="17" fill="${PALETTE.greenSoft}" opacity="${badgeP.toFixed(2)}" />
    <text x="${W - pad - 99}" y="${cardsTop + 65}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="16" font-weight="700" fill="${PALETTE.green}" opacity="${badgeP.toFixed(2)}">✓ SOLVED</text>
    <text font-family="${uiFont}" font-size="30" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(toLines, W - pad - 388, cardsTop + 124, 42)}</text>
  </g>

  <path d="M ${ax} ${ay} Q ${(ax + bx) / 2} ${cardsTop + 80} ${bx} ${by}" fill="none" stroke="${accent}" stroke-width="5" stroke-dasharray="10 12" opacity="${arcP.toFixed(2)}" />
  ${arcP > 0.05 ? `<circle cx="${dotX}" cy="${dotY}" r="22" fill="${accent}" />
  <circle cx="${dotX}" cy="${dotY}" r="9" fill="#FFFFFF" />` : ""}

  <g transform="translate(0, ${((1 - c1p) * 50).toFixed(1)})" opacity="${c1p.toFixed(2)}">
    <rect x="${pad}" y="${cardsTop + 340}" width="420" height="190" rx="24" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
    <text x="${pad + 32}" y="${cardsTop + 388}" font-family="DejaVu Sans Mono" font-size="19" fill="${PALETTE.subtle}">START / INPUT</text>
    <text font-family="${uiFont}" font-size="30" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(fromLines, pad + 32, cardsTop + 444, 42)}</text>
  </g>`;
  } else {
    // Archetype 4: 2-Column Bento Feature Grid + Dark Hero Summary Card
    const gridItems = [p1, p2, p3, p4];
    const colW = (safeW - 22) / 2;
    const gridSvg = gridItems
      .map((item, idx) => {
        const gp = animProgress(t, 0.12 + idx * 0.20, 0.28);
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const gx = pad + col * (colW + 22);
        const gy = cardsTop + row * 144 + (1 - gp) * 36;
        const labelLines = wrapText(item, 17, 2);
        return `
  <g opacity="${gp.toFixed(2)}">
    <rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${colW.toFixed(1)}" height="122" rx="22" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="2" />
    <circle cx="${(gx + 34).toFixed(1)}" cy="${(gy + 61).toFixed(1)}" r="15" fill="${PALETTE.greenSoft}" />
    <text x="${(gx + 34).toFixed(1)}" y="${(gy + 67).toFixed(1)}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="16" font-weight="700" fill="${PALETTE.green}">✓</text>
    <text font-family="${uiFont}" font-size="25" font-weight="700" fill="${PALETTE.ink}">${renderMultilineTspan(labelLines, gx + 62, gy + 54, 34)}</text>
  </g>`;
      })
      .join("\n");

    const heroCardP = animProgress(t, 0.96, 0.34);
    const heroCardDy = ((1 - heroCardP) * 70).toFixed(1);
    const summaryText = (scene.subtitleText || scene.narrationText).slice(0, 72);
    const summaryLines = wrapText(summaryText, 24, 2);

    cardsSvg = `${gridSvg}
  <g transform="translate(0, ${heroCardDy})" opacity="${heroCardP.toFixed(2)}">
    <rect x="${pad}" y="${cardsTop + 310}" width="${safeW}" height="210" rx="26" fill="#111111" />
    <rect x="${W - pad - 220}" y="${cardsTop + 338}" width="188" height="40" rx="20" fill="${accent}" />
    <text x="${W - pad - 126}" y="${cardsTop + 365}" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="17" font-weight="700" fill="#FFFFFF">KEY TAKEAWAY</text>
    <text font-family="${uiFont}" font-size="34" font-weight="700" fill="#FFFFFF">${renderMultilineTspan(summaryLines, pad + 34, cardsTop + 408, 46)}</text>
  </g>`;
  }

  // Diagonal Wipe Transition in the last 0.26s (except final scene)
  let wipeSvg = "";
  if (!params.isLastScene && t > dur - 0.26) {
    const wipeP = animProgress(t, dur - 0.26, 0.26);
    const yTop = (H + 220 - wipeP * (H + 420)).toFixed(1);
    const yTopRight = (Number(yTop) - 180).toFixed(1);
    const wipeFill = scene.sceneIndex % 2 === 1 ? PALETTE.red : "#0D0D0D";
    wipeSvg = `<polygon points="0,${yTop} ${W},${yTopRight} ${W},${H + 220} 0,${H + 220}" fill="${wipeFill}" />`;
  }

  // Optional static subtitle for live preview
  const subtitleText = params.hideStaticSubtitle
    ? ""
    : wrapText(scene.subtitleText || scene.narrationText, 36, 2);
  const staticSubSvg =
    !params.hideStaticSubtitle && Array.isArray(subtitleText) && subtitleText.length > 0
      ? `<rect x="${pad}" y="${H - 360}" width="${safeW}" height="128" rx="20" fill="#111111" fill-opacity="0.92" />
  <text font-family="${uiFont}" font-size="31" font-weight="700" fill="#FFFFFF" text-anchor="middle">${renderCenteredMultilineTspan(subtitleText, W / 2, H - 306, 44)}</text>`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="kineticSceneGrid" width="96" height="96" patternUnits="userSpaceOnUse">
      <path d="M 96 0 L 0 0 0 96" fill="none" stroke="${PALETTE.border}" stroke-width="1" opacity="0.45" />
    </pattern>
    <radialGradient id="kineticAmbientGlow" cx="50%" cy="48%" r="48%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.09" />
      <stop offset="100%" stop-color="${PALETTE.bg}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${PALETTE.bg}" />
  <rect width="${W}" height="${H}" fill="url(#kineticSceneGrid)" />
  <rect width="${W}" height="${H}" fill="url(#kineticAmbientGlow)" />

  <!-- Persistent Story Header -->
  ${renderBrandHeaderText({ x: pad, y: 102, brandName, logoUrl, fontFamily: uiFont, fontSize: 30, fill: PALETTE.ink, logoSize: 40 })}
  <text x="${W - pad}" y="96" text-anchor="end" font-family="DejaVu Sans Mono" font-size="30" font-weight="700" fill="${PALETTE.muted}">${countdownText}</text>
  <text x="${W - pad}" y="124" text-anchor="end" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${PALETTE.subtle}">${stepText}</text>
  ${progressSegments}

  <!-- Chapter Kicker Pill -->
  <rect x="${pad}" y="186" width="${Math.min(420, kickerLabel.length * 14 + 98)}" height="40" rx="20" fill="${PALETTE.surface}" stroke="${PALETTE.border}" stroke-width="1.5" />
  <rect x="${pad + 6}" y="192" width="46" height="28" rx="14" fill="${isHook ? "#111111" : accent}" />
  <text x="${pad + 29}" y="212" text-anchor="middle" font-family="DejaVu Sans Mono" font-size="16" font-weight="700" fill="#FFFFFF">${kickerNum}</text>
  <text x="${pad + 64}" y="212" font-family="DejaVu Sans Mono" font-size="18" font-weight="700" fill="${PALETTE.ink}">${escapeXml(kickerLabel)}</text>

  <!-- 2-Color Keyword Headline -->
  <g transform="translate(0, ${headDy})" opacity="${headOp}">
    <text font-family="${uiFont}" font-size="74" font-weight="700" fill="${PALETTE.ink}">
      ${renderMultilineTspan(leadLines, pad, leadY, 88)}
    </text>
    ${accentLines.length > 0 ? `<text font-family="${uiFont}" font-size="74" font-weight="700" fill="${accent}">${renderMultilineTspan(accentLines, pad, accentY, 88)}</text>` : ""}
  </g>

  <!-- Animated Modular UI Cards -->
  ${cardsSvg}

  ${staticSubSvg}
  ${wipeSvg}
</svg>`;
}
