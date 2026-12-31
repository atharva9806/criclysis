import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { datasetMeta } from "@/db/schema";
import { CHECK_TAG, cached } from "./cache";

/**
 * The active import, and when it was last known to match Cricsheet's files:
 * the latest refresh that found them unchanged (check-fingerprint --record),
 * or the import itself. Uncached: /api/health reads it directly.
 */
export async function readImportStatus() {
  const [row] = await db
    .select({
      buildId: datasetMeta.buildId,
      generatedAt: datasetMeta.generatedAt,
      importedAt: datasetMeta.finishedAt,
      checkedAt: sql<string | null>`coalesce(${datasetMeta.counts}->>'sourceCheckedAt', to_jsonb(${datasetMeta.finishedAt}) #>> '{}')`,
    })
    .from(datasetMeta)
    .where(eq(datasetMeta.status, "complete"))
    .orderBy(desc(datasetMeta.finishedAt), desc(datasetMeta.id))
    .limit(1);
  return row ?? null;
}

export const getLastChecked = cached("getLastChecked", async () => (await readImportStatus())?.checkedAt ?? null, CHECK_TAG);
