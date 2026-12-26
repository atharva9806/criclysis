import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { players, splits, venues } from "@/db/schema";
import type { PlayerDossier, SplitsByDimension, TraitRow } from "@/lib/contract/db";
import type { Fmt, FormatKey, GroundRating } from "@/lib/contract/pipeline";
import { toSplitRow } from "@/lib/metrics";
import { cached } from "./cache";
import { getPlayerSummary } from "./players";

/** What the plan breaks a record down by; `position` and `inningsNo` are only used to check the overall figures. */
const DIMENSIONS = ["type", "family", "phase", "typePhase", "hand", "handPhase", "batOrder", "groundAssist", "groundScoring", "venue", "country", "home", "opposition", "position", "inningsNo"];

async function loadGrounds(keys: string[], fk: FormatKey): Promise<PlayerDossier["grounds"]> {
  if (!keys.length) return {};
  const rows = await db
    .select({ key: venues.key, city: venues.city, country: venues.country, rating: sql<GroundRating | null>`${venues.formats} -> ${fk}::text -> 'ground'` })
    .from(venues)
    .where(inArray(venues.key, keys));
  return Object.fromEntries(rows.map((r) => [r.key, { city: r.city, country: r.country, assist: r.rating?.assist ?? null, scoring: r.rating?.scoring ?? null }]));
}

const NOT_RATED: PlayerDossier["rated"] = { assist: false, scoring: false };

/** The formats this build rates grounds in, over every venue. */
const getRatedFormats = cached("ratedFormats", async (): Promise<Partial<Record<FormatKey, PlayerDossier["rated"]>>> => {
  const { rows } = await db.execute<{ key: FormatKey; assist: boolean; scoring: boolean }>(sql`
    select f.key, bool_or(f.value -> 'ground' ->> 'assist' is not null) as assist, bool_or(f.value -> 'ground' ->> 'scoring' is not null) as scoring
    from ${venues}, jsonb_each(${venues.formats}) f group by f.key`);
  return Object.fromEntries(rows.map(({ key, assist, scoring }) => [key, { assist, scoring }]));
});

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
    .where(and(eq(splits.playerId, p.id), eq(splits.formatKey, fk), inArray(splits.dimension, DIMENSIONS)));
  const all = rows.map(toSplitRow).sort((a, b) => b.balls - a.balls);
  const [grounds, rated] = await Promise.all([loadGrounds([...new Set(all.filter((x) => x.dimension === "venue").map((x) => x.subject))], fk), getRatedFormats()]);
  const career = s.careers.find((c) => c.formatKey === fk) ?? null;
  const claims = (ts: TraitRow[], d: "batting" | "bowling") => ts.filter((t) => t.discipline === d);
  const by = (d: "batting" | "bowling") => {
    const out: SplitsByDimension = {};
    for (const x of all) if (x.discipline === d) (out[x.dimension] ??= []).push(x);
    return out;
  };
  return {
    player: s.player,
    formatKey: fk,
    career,
    batting: (career?.balls ?? 0) > 0 ? { attack: claims(s.weaknesses, "batting"), avoid: claims(s.strengths, "batting"), splits: by("batting") } : null,
    bowling: (career?.bowlBalls ?? 0) > 0 ? { strengths: claims(s.strengths, "bowling"), weaknesses: claims(s.weaknesses, "bowling"), splits: by("bowling") } : null,
    grounds,
    rated: rated[fk] ?? NOT_RATED,
  };
}

// The key changes with the dossier's shape: hosted caches outlive a deployment.
export const buildPlayerDossier = cached("buildPlayerDossier.3", loadPlayerDossier);
