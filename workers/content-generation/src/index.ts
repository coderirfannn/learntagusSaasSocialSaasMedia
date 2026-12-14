/**
 * Standalone scheduled worker: Daily Content Generation (Phase 3).
 *
 * Designed to run via Replit Scheduled Deployments or cron outside web requests.
 * Enforces the 1 primary content item per day (IST) cadence with intelligent
 * format rotation across Reels, Carousels, and Single-Image posts.
 */
import { eq } from "drizzle-orm";
import { db, workspacesTable } from "@workspace/db";
import {
  generateContentPost,
  getFormatRotationRecommendation,
} from "../../artifacts/api-server/src/lib/content-service";

async function main() {
  const workspaces = await db
    .select({ id: workspacesTable.id, name: workspacesTable.name })
    .from(workspacesTable);

  console.log(
    `[content-generation-worker] Checking ${workspaces.length} workspace(s)...`,
  );

  for (const ws of workspaces) {
    const rec = await getFormatRotationRecommendation(ws.id);
    if (rec.hasPostForToday) {
      console.log(
        `[content-generation-worker] Skipping "${ws.name}" — primary item for ${rec.todayIst} (IST) already exists (${rec.todayPostId}).`,
      );
      continue;
    }

    try {
      const detail = await generateContentPost({
        workspaceId: ws.id,
        userId: null,
        format: rec.recommendedFormat,
        targetDate: rec.todayIst,
        triggerSource: "scheduled_deployment",
      });
      console.log(
        `[content-generation-worker] Generated ${detail.post.format} "${detail.currentVersion.title}" for "${ws.name}" (${rec.todayIst}, QA=${detail.post.qaScore ?? "n/a"}).`,
      );
    } catch (err) {
      console.error(
        `[content-generation-worker] Failed for "${ws.name}":`,
        err instanceof Error ? err.message : err,
      );
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[content-generation-worker] Fatal error:", err);
    process.exit(1);
  });
