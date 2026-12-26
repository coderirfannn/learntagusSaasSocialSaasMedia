import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import {
  db,
  workspacesTable,
  aiUsageLogsTable,
  contentPostsTable,
  contentVersionsTable,
} from "@workspace/db";
import { requireAuth, requireRole } from "../middlewares/auth";
import {
  getAnalyticsOverview,
  syncWorkspaceAnalytics,
} from "../lib/analytics-service";

const router: IRouter = Router();

router.get("/analytics/ai-usage", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const workspaceId = auth.workspace.id;

    const [logs, recentVersions] = await Promise.all([
      db
        .select()
        .from(aiUsageLogsTable)
        .where(eq(aiUsageLogsTable.workspaceId, workspaceId))
        .orderBy(desc(aiUsageLogsTable.createdAt))
        .limit(100),
      db
        .select({
          postId: contentPostsTable.id,
          format: contentPostsTable.format,
          title: contentVersionsTable.title,
          aiProvider: contentVersionsTable.aiProvider,
          aiModel: contentVersionsTable.aiModel,
          versionNumber: contentVersionsTable.versionNumber,
          createdAt: contentVersionsTable.createdAt,
        })
        .from(contentVersionsTable)
        .innerJoin(
          contentPostsTable,
          eq(contentVersionsTable.contentPostId, contentPostsTable.id),
        )
        .where(eq(contentPostsTable.workspaceId, workspaceId))
        .orderBy(desc(contentVersionsTable.createdAt))
        .limit(40),
    ]);

    const elevenKey = process.env["ELEVENLABS_API_KEY"]?.trim();
    let elevenLabs: {
      configured: boolean;
      tier?: string;
      characterCount?: number;
      characterLimit?: number;
      nextResetAt?: string | null;
    } = { configured: Boolean(elevenKey) };

    if (elevenKey) {
      try {
        const subRes = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
          headers: { "xi-api-key": elevenKey },
          signal: AbortSignal.timeout(6_000),
        });
        if (subRes.ok) {
          const sub = (await subRes.json()) as {
            tier?: string;
            character_count?: number;
            character_limit?: number;
            next_character_count_reset_unix?: number;
          };
          elevenLabs = {
            configured: true,
            tier: sub.tier,
            characterCount: sub.character_count,
            characterLimit: sub.character_limit,
            nextResetAt: sub.next_character_count_reset_unix
              ? new Date(sub.next_character_count_reset_unix * 1000).toISOString()
              : null,
          };
        }
      } catch {
        // keep configured: true without quota details
      }
    }

    const byModelMap = new Map<
      string,
      {
        provider: string;
        model: string;
        calls: number;
        inputTokens: number;
        outputTokens: number;
        totalTokens: number;
        charactersUsed: number;
      }
    >();

    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalTokens = 0;
    let totalCharactersUsed = 0;

    for (const l of logs) {
      totalInputTokens += l.inputTokens;
      totalOutputTokens += l.outputTokens;
      totalTokens += l.totalTokens;
      totalCharactersUsed += l.charactersUsed;
      const key = `${l.provider}:${l.model}`;
      const cur = byModelMap.get(key) ?? {
        provider: l.provider,
        model: l.model,
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        charactersUsed: 0,
      };
      cur.calls += 1;
      cur.inputTokens += l.inputTokens;
      cur.outputTokens += l.outputTokens;
      cur.totalTokens += l.totalTokens;
      cur.charactersUsed += l.charactersUsed;
      byModelMap.set(key, cur);
    }

    res.json({
      activeModels: {
        draftsAndResearch:
          process.env["AI_MODEL"]?.trim() || "gemini-3.1-flash-lite (auto fallback)",
        reelDiagrams: "gemini-2.5-flash -> gemini-flash-latest",
        voiceover: "eleven_multilingual_v2 (ElevenLabs)",
      },
      elevenLabs,
      totals: {
        totalInputTokens,
        totalOutputTokens,
        totalTokens,
        totalCharactersUsed,
        loggedCalls: logs.length,
      },
      byModel: Array.from(byModelMap.values()),
      logs: logs.map((l) => ({
        id: l.id,
        contentPostId: l.contentPostId,
        postTitle: l.postTitle ?? "Untitled",
        operation: l.operation,
        provider: l.provider,
        model: l.model,
        inputTokens: l.inputTokens,
        outputTokens: l.outputTokens,
        totalTokens: l.totalTokens,
        charactersUsed: l.charactersUsed,
        createdAt: l.createdAt.toISOString(),
      })),
      recentVersions: recentVersions.map((v) => ({
        postId: v.postId,
        format: v.format,
        title: v.title,
        aiProvider: v.aiProvider,
        aiModel: v.aiModel,
        versionNumber: v.versionNumber,
        createdAt: v.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load AI usage summary");
    res.status(500).json({
      error: "Failed to load AI usage summary.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.get("/analytics/overview", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const overview = await getAnalyticsOverview(auth.workspace.id);
    res.json(overview);
  } catch (err) {
    req.log.error({ err }, "Failed to load analytics overview");
    res.status(500).json({
      error: "Failed to load analytics overview.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/analytics/sync",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const result = await syncWorkspaceAnalytics(auth.workspace.id);
      res.json(result);
    } catch (err) {
      req.log.error({ err }, "Failed to sync analytics");
      res.status(500).json({
        error: "Failed to sync analytics from Meta.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/analytics/cron", async (req, res) => {
  const cronSecret = process.env["CRON_SECRET"]?.trim();
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!cronSecret || !token) {
    res.status(401).json({ error: "Unauthorized cron trigger.", code: "UNAUTHORIZED" });
    return;
  }

  const expected = Buffer.from(cronSecret, "utf8");
  const actual = Buffer.from(token, "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    res.status(401).json({ error: "Unauthorized cron trigger.", code: "UNAUTHORIZED" });
    return;
  }

  try {
    const workspaces = await db
      .select({ id: workspacesTable.id })
      .from(workspacesTable);
    const results = [];
    for (const ws of workspaces) {
      const summary = await syncWorkspaceAnalytics(ws.id);
      results.push({ workspaceId: ws.id, ...summary });
    }
    res.json({ workspaceCount: results.length, results });
  } catch (err) {
    req.log.error({ err }, "Analytics cron sync failed");
    res.status(500).json({
      error: "Analytics cron sync failed.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
