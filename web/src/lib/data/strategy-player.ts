import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { players, splits } from "@/db/schema";
import type { PlayerDossier, TraitRow } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { toSplitRow } from "@/lib/metrics";
import { cached } from "./cache";
import { getPlayerSummary } from "./players";

/**
 * A scouting dossier built only from stored evidence: the player's claims
 * (each with its value, baseline and balls) and their gated splits.
 */
async function loadPlayerDossier(slug: string, fmt?: Fmt): Promise<PlayerDossier | null> {
  const s = await getPlayerSummary(slug, fmt);
  if (!s?.formatKey) return null;
  const fk = s.formatKey;
  const [p] = await db.select({ id: players.id }).from(players).where(eq(players.slug, slug)).limit(1);
  const rows = await db
    .select()
    .from(splits)
    .where(and(eq(splits.playerId, p.id), eq(splits.formatKey, fk), inArray(splits.dimension, ["type", "phase", "hand"])));
  const all = rows.map(toSplitRow).sort((a, b) => b.balls - a.balls);
  const career = s.careers.find((c) => c.formatKey === fk) ?? null;
  const of = (ts: TraitRow[], d: "batting" | "bowling") => ts.filter((t) => t.discipline === d);
  const batted = (career?.balls ?? 0) > 0;
  const bowled = (career?.bowlBalls ?? 0) > 0;
  return {
    player: s.player,
    formatKey: fk,
    career,
    batting: batted
      ? {
          attack: of(s.weaknesses, "batting"),
          avoid: of(s.strengths, "batting"),
          vsType: all.filter((x) => x.discipline === "batting" && x.dimension === "type"),
          byPhase: all.filter((x) => x.discipline === "batting" && x.dimension === "phase"),
        }
      : null,
    bowling: bowled
      ? {
          strengths: of(s.strengths, "bowling"),
          weaknesses: of(s.weaknesses, "bowling"),
          byHand: all.filter((x) => x.discipline === "bowling" && x.dimension === "hand"),
          byPhase: all.filter((x) => x.discipline === "bowling" && x.dimension === "phase"),
        }
      : null,
  };
}

export const buildPlayerDossier = cached("buildPlayerDossier", loadPlayerDossier);
