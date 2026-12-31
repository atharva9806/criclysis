import { readImportStatus } from "@/lib/data";

export const dynamic = "force-dynamic";

const STALE_HOURS = 72;

const hoursSince = (t: string) => Math.round(((Date.now() - Date.parse(t)) / 3600000) * 10) / 10;

/**
 * Liveness plus the age of the active dataset (uncached: this is what monitors
 * read). `stale` counts from the last check against Cricsheet, not the last
 * import: a quiet week at Cricsheet is not a fault, a refresh that stops is.
 */
export async function GET() {
  try {
    const row = await readImportStatus();
    if (!row) return Response.json({ ok: true, dataset: null }, { headers: { "cache-control": "no-store" } });
    const imported = row.importedAt ?? row.generatedAt;
    return Response.json(
      { ok: true, dataset: { ...row, ageHours: hoursSince(imported), stale: hoursSince(row.checkedAt ?? imported) > STALE_HOURS } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return Response.json({ ok: false }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
