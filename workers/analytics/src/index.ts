import { db, workspacesTable } from "@workspace/db";
import { syncWorkspaceAnalytics } from "../../artifacts/api-server/src/lib/analytics-service";

async function main() {
  const targetWorkspaceId = process.env["WORKSPACE_ID"]?.trim();
  const workspaces = targetWorkspaceId
    ? [{ id: targetWorkspaceId }]
    : await db.select({ id: workspacesTable.id }).from(workspacesTable);

  for (const ws of workspaces) {
    const result = await syncWorkspaceAnalytics(ws.id);
    console.log(
      `[analytics-worker] Workspace ${ws.id}: synced ${result.syncedAccounts} account(s), ${result.syncedMedia} media item(s), ${result.errors.length} error(s)`,
    );
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("[analytics-worker] Fatal error:", err);
  process.exit(1);
});
