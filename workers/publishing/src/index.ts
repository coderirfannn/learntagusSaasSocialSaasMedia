import { processDuePublishingJobs } from "../../artifacts/api-server/src/lib/publishing-service";

async function main() {
  const workerId = `scheduled-publisher-${Date.now()}`;
  console.log(`[publishing-worker] Starting due publishing scan (${workerId})...`);
  const summary = await processDuePublishingJobs({ workerId });
  console.log(
    `[publishing-worker] Processed ${summary.processedCount} due job(s):`,
    JSON.stringify(summary.results, null, 2),
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("[publishing-worker] Fatal error:", err);
  process.exit(1);
});
