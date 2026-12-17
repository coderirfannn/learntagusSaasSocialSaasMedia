import { eq } from "drizzle-orm";
import {
  db,
  workspacesTable,
  workspaceMembersTable,
  brandProfilesTable,
  brandTemplatesTable,
  automationEventsTable,
  type ContentPillarConfig,
  type FormatRotationPolicyConfig,
  type VisualTokensConfig,
  type PostingWindowIstConfig,
} from "@workspace/db";

export const DEFAULT_CONTENT_PILLARS: ContentPillarConfig[] = [
  { key: "dsa", label: "Data Structures & Algorithms", weight: 0.25 },
  { key: "web_dev", label: "Web Development", weight: 0.2 },
  { key: "placement_prep", label: "Placement Preparation", weight: 0.2 },
  { key: "cs_fundamentals", label: "CS Fundamentals", weight: 0.15 },
  { key: "programming", label: "Programming Craft", weight: 0.1 },
  { key: "tech_edu", label: "Tech & Education", weight: 0.1 },
];

export const DEFAULT_FORMAT_ROTATION_POLICY: FormatRotationPolicyConfig = {
  dailyItemTarget: 1,
  weeklySchedule: {
    monday: "reel",
    tuesday: "carousel",
    wednesday: "reel",
    thursday: "carousel",
    friday: "reel",
    saturday: "carousel",
    sunday: "single_image",
  },
};

export const DEFAULT_VISUAL_TOKENS: VisualTokensConfig = {
  background: "#FFFFFF",
  primaryText: "#101828",
  redAccent: "#E5484D",
  greenAccent: "#16A36A",
  fontHeading: "Geist",
  fontBody: "Geist",
};

export const DEFAULT_POSTING_WINDOW_IST: PostingWindowIstConfig = {
  preferredHour: 19,
  preferredMinute: 0,
};

export const DEFAULT_HASHTAGS = [
  "#DSA",
  "#WebDevelopment",
  "#PlacementPreparation",
  "#ComputerScience",
  "#CodingInterview",
  "#SoftwareEngineering",
];

export const DEFAULT_VOICE_GUIDELINES =
  "Natural, warm, and conversational Indian tech-mentor tone tailored for Indian CS students and job seekers. Write spoken narration as a real Indian engineer explaining concepts to a junior—clear, practical, first-principles, zero fluff, using relatable Indian placement/interview examples and natural spoken phrasing (light, natural Hinglish-friendly cadence without forced slang).";

export const DEFAULT_TARGET_AUDIENCE =
  "College computer science students, placement aspirants, and early-career software developers in India learning programming, DSA, web development, and CS fundamentals.";

export const DEFAULT_CTA =
  "Save this post for your next revision and follow for daily tech & coding breakdowns.";

export function getIstDateInfo(now: Date = new Date()): {
  dateIst: string;
  weekdayKey: string;
  formattedTimeIst: string;
} {
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = dateParts.find((p) => p.type === "year")?.value ?? "2026";
  const month = dateParts.find((p) => p.type === "month")?.value ?? "01";
  const day = dateParts.find((p) => p.type === "day")?.value ?? "01";

  const weekdayKey = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  })
    .format(now)
    .toLowerCase();

  const formattedTimeIst = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(now);

  return {
    dateIst: `${year}-${month}-${day}`,
    weekdayKey,
    formattedTimeIst: `${formattedTimeIst} IST`,
  };
}

export interface ActiveWorkspaceContext {
  workspace: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
  };
  role: "owner" | "admin" | "editor" | "viewer";
}

function deriveBrandName(userEmail: string, fullName?: string | null): string {
  const cleanFull = fullName?.trim();
  if (cleanFull) return cleanFull.slice(0, 80);
  const local = (userEmail.split("@")[0] ?? "")
    .replace(/[._-]+/g, " ")
    .replace(/\d+/g, "")
    .trim();
  if (!local) return "My Brand";
  return local
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ")
    .slice(0, 80);
}

export async function ensureUserWorkspace(
  userId: string,
  userEmail: string,
  fullName?: string | null,
): Promise<ActiveWorkspaceContext> {
  const existing = await db
    .select({
      workspaceId: workspacesTable.id,
      workspaceName: workspacesTable.name,
      workspaceSlug: workspacesTable.slug,
      workspaceTimezone: workspacesTable.timezone,
      role: workspaceMembersTable.role,
    })
    .from(workspaceMembersTable)
    .innerJoin(
      workspacesTable,
      eq(workspaceMembersTable.workspaceId, workspacesTable.id),
    )
    .where(eq(workspaceMembersTable.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0]!;
    return {
      workspace: {
        id: row.workspaceId,
        name: row.workspaceName,
        slug: row.workspaceSlug,
        timezone: row.workspaceTimezone,
      },
      role: row.role,
    };
  }

  const slugSuffix = userId.slice(0, 8).toLowerCase();
  const slug = `studio-${slugSuffix}`;
  const brandName = deriveBrandName(userEmail, fullName);
  const workspaceName = `${brandName} Studio`;

  const created = await db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(workspacesTable)
      .values({
        name: workspaceName,
        slug,
        timezone: "Asia/Kolkata",
        createdBy: userId,
      })
      .returning();

    await tx.insert(workspaceMembersTable).values({
      workspaceId: workspace.id,
      userId,
      role: "owner",
    });

    await tx.insert(brandProfilesTable).values({
      workspaceId: workspace.id,
      brandName,
      voiceGuidelines: DEFAULT_VOICE_GUIDELINES,
      targetAudience: DEFAULT_TARGET_AUDIENCE,
      contentPillars: DEFAULT_CONTENT_PILLARS,
      formatRotationPolicy: DEFAULT_FORMAT_ROTATION_POLICY,
      visualTokens: DEFAULT_VISUAL_TOKENS,
      defaultHashtags: DEFAULT_HASHTAGS,
      defaultCta: DEFAULT_CTA,
      postingWindowIst: DEFAULT_POSTING_WINDOW_IST,
    });

    await tx.insert(brandTemplatesTable).values([
      {
        workspaceId: workspace.id,
        name: "Explainer Reel",
        format: "reel",
        templateKey: "learntagus-explainer-reel-v1",
        version: 1,
        isActive: true,
        config: {
          width: 1080,
          height: 1920,
          fps: 30,
          targetDurationSec: [30, 40],
          sceneCount: [5, 7],
          subtitlesEnabled: true,
          separateCover: true,
        },
      },
      {
        workspaceId: workspace.id,
        name: "Concept Carousel",
        format: "carousel",
        templateKey: "learntagus-concept-carousel-v1",
        version: 1,
        isActive: true,
        config: {
          width: 1080,
          height: 1350,
          slideCount: [6, 8],
          structure: ["cover", "explanation", "example", "summary", "cta"],
        },
      },
      {
        workspaceId: workspace.id,
        name: "Insight Single Post",
        format: "single_image",
        templateKey: "learntagus-insight-single-v1",
        version: 1,
        isActive: true,
        config: {
          width: 1080,
          height: 1350,
          safeMarginPx: 72,
        },
      },
    ]);

    await tx.insert(automationEventsTable).values({
      workspaceId: workspace.id,
      severity: "info",
      eventType: "workspace.initialized",
      entityType: "workspace",
      entityId: workspace.id,
      message: `Initialized ${workspaceName} workspace for ${userEmail} (Asia/Kolkata, 1 primary post/day).`,
      metadata: {
        phase: "phase_1",
        timezone: "Asia/Kolkata",
      },
    });

    return workspace;
  });

  return {
    workspace: {
      id: created.id,
      name: created.name,
      slug: created.slug,
      timezone: created.timezone,
    },
    role: "owner",
  };
}
