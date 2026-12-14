import { db, workspacesTable, pool } from "@workspace/db";
import { executeTopicResearchRun } from "../../../artifacts/api-server/src/lib/research-service";

/**
 * Standalone scheduled worker entrypoint for Topic Discovery (Phase 2).
 * Designed to be executed by a Replit Scheduled Deployment or n8n cron trigger.
 *
 * Usage:
 *   pnpm --filter @workspace/scripts exec tsx ../workers/topic-discovery/src/index.ts
 */
async function main() {
  const targetWorkspaceId = process.env["WORKSPACE_ID"]?.trim();
  const pillarFocus = process.env["PILLAR_FOCUS"]?.trim() || null;
  const maxTopics = process.env["MAX_TOPICS"]
    ? Number(process.env["MAX_TOPICS"])
    : 5;

  const workspaces = await db.select().from(workspacesTable);
  const targets = targetWorkspaceId
    ? workspaces.filter((w) => w.id === targetWorkspaceId)
    : workspaces;

  if (targets.length === 0) {
    console.log("No matching workspaces found for topic discovery.");
    return;
  }

  for (const ws of targets) {
    console.log(`Running topic discovery for workspace ${ws.name} (${ws.id})...`);
    const result = await executeTopicResearchRun({
      workspaceId: ws.id,
      triggerType: "scheduled",
      pillarFocus,
      maxTopics,
    });
    console.log(
      `Completed run ${result.run.id}: discovered=${result.run.topicsDiscovered}, accepted=${result.run.topicsAccepted} (${result.providerUsed}/${result.modelUsed})`,
    );
  }
}

main()
  .catch((err) => {
    console.error("Topic discovery worker failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
