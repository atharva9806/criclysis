import { eq } from "drizzle-orm";
import { db } from "@/db";
import { fielding, players } from "@/db/schema";
import type { FieldingRow } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { cached } from "./cache";
import { hasFielding } from "./ready";
import { fmtOfKey } from "./rows";

const ORDER: Record<Fmt, number> = { test: 0, odi: 1, t20i: 2 };

/** A player's catches, stumpings and run-outs in every format, Tests first. Null until a refresh has stored any player's. */
async function loadFielding(slug: string): Promise<FieldingRow[] | null> {
  if (!(await hasFielding())) return null;
  const rows = await db.select({ f: fielding }).from(fielding).innerJoin(players, eq(players.id, fielding.playerId)).where(eq(players.slug, slug));
  return rows
    .map(({ f }) => ({
      format: fmtOfKey(f.formatKey),
      matches: f.matches,
      innings: f.innings,
      catches: f.catches,
      caughtBowled: f.caughtBowled,
      stumpings: f.stumpings,
      runOuts: f.runOuts,
      most: f.most,
      keeper: f.keeper,
      rank: f.rankPercentile !== null && f.rankMedian !== null && f.rankPlayers !== null ? { percentile: f.rankPercentile, median: f.rankMedian, players: f.rankPlayers } : null,
    }))
    .sort((a, b) => ORDER[a.format] - ORDER[b.format]);
}

export const getFielding = cached("getFielding", loadFielding);
