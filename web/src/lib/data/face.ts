import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { careerStats, dismissalCounts, players, splits } from "@/db/schema";
import type { BowlerGroup, BowlingRecord, FaceRecord } from "@/lib/contract/db";
import type { BowledTo, Fmt, FormatKey, PersonId } from "@/lib/contract/pipeline";
import { addUp, masters, type Spell } from "@/lib/face";
import { cached } from "./cache";
import { getDatasetMeta } from "./meta";
import { getPlayerSummary, withMainTeamFirst } from "./players";

const DIMENSIONS = ["phase", "batterIn", "hand", "batOrder", "groundAssist", "groundScoring", "country", "opposition", "home"];
type Typical = Record<BowlerGroup, BowlingRecord["typical"]>;

/** Everyone's figures added up, for pace, for spin and for all, those of unknown style included: bowlers with 300 balls or more. */
async function loadTypical(fk: FormatKey): Promise<Typical> {
  const meta = await getDatasetMeta();
  const spin = Object.entries(meta?.bowlingTypes ?? {}).flatMap(([key, t]) => (t.family === "spin" ? [key] : []));
  const list = (xs: string[]) => sql.join(xs.map((x) => sql`${x}`), sql`, `);
  const group = sql`
    SELECT p.id, CASE WHEN p.bowling_type IN (${list(spin.length ? spin : ["-"])}) THEN 'spin' WHEN coalesce(p.bowling_type, '') <> '' THEN 'pace' END AS grp FROM ${players} p
    WHERE p.id IN (SELECT m.player_id FROM ${splits} m WHERE m.format_key = ${fk} AND m.dimension = 'batterIn')`;
  const [parts, how] = await Promise.all([
    db.execute<{ grp: "pace" | "spin" | null; dimension: string; subject: string; balls: number; runs: number; outs: number }>(sql`
      SELECT g.grp, s.dimension, s.subject, sum(s.balls)::float8 AS balls, sum(s.runs)::float8 AS runs, sum(s.wickets)::float8 AS outs
      FROM ${splits} s JOIN (${group}) g ON g.id = s.player_id
      WHERE s.format_key = ${fk} AND s.discipline = 'bowling' AND s.dimension IN (${list(DIMENSIONS.filter((d) => d !== "opposition"))})
      GROUP BY 1, 2, 3`),
    db.execute<{ grp: "pace" | "spin" | null; subject: string; n: number }>(sql`
      SELECT g.grp, d.subject, sum(d.count)::float8 AS n FROM ${dismissalCounts} d JOIN (${group}) g ON g.id = d.player_id
      WHERE d.format_key = ${fk} AND d.discipline = 'bowling' AND d.kind = 'wicketKind' GROUP BY 1, 2`),
  ]);
  const out: Typical = { pace: { splits: {}, how: {} }, spin: { splits: {}, how: {} }, all: { splits: {}, how: {} } };
  for (const { grp, dimension, subject, ...t } of parts.rows) {
    if (grp) (out[grp].splits[dimension] ??= {})[subject] = t;
    const sum = ((out.all.splits[dimension] ??= {})[subject] ??= { balls: 0, runs: 0, outs: 0 });
    sum.balls += t.balls;
    sum.runs += t.runs;
    sum.outs += t.outs;
  }
  for (const { grp, subject, n } of how.rows) {
    if (grp) out[grp].how[subject] = n;
    out.all.how[subject] = (out.all.how[subject] ?? 0) + n;
  }
  return out;
}
const getTypical = cached("faceTypical", loadTypical);

/** What a plan against each of these bowlers is made from, in one format. Players without a bowling record there are left out. */
export async function bowlingOf(ids: readonly number[], fk: FormatKey): Promise<Map<number, BowlingRecord>> {
  if (!ids.length) return new Map();
  const [who, careers, rows, kinds, typical, meta] = await Promise.all([
    db.select({ id: players.id, type: players.bowlingType }).from(players).where(inArray(players.id, [...ids])),
    db.select().from(careerStats).where(and(inArray(careerStats.playerId, [...ids]), eq(careerStats.formatKey, fk))),
    db.select().from(splits).where(and(inArray(splits.playerId, [...ids]), eq(splits.formatKey, fk), eq(splits.discipline, "bowling"), inArray(splits.dimension, DIMENSIONS))),
    db.select().from(dismissalCounts).where(and(inArray(dismissalCounts.playerId, [...ids]), eq(dismissalCounts.formatKey, fk), eq(dismissalCounts.discipline, "bowling"))),
    getTypical(fk),
    getDatasetMeta(),
  ]);
  const out = new Map<number, BowlingRecord>();
  for (const { id, type } of who) {
    const career = careers.find((c) => c.playerId === id);
    if (!career?.bowlBalls) continue;
    const parts: BowlingRecord["parts"] = {};
    for (const r of rows) if (r.playerId === id) (parts[r.dimension] ??= {})[r.subject] = { balls: r.balls, runs: r.runs, outs: r.wickets ?? 0, dots: r.dots ?? 0, fours: r.fours ?? 0, sixes: r.sixes ?? 0 };
    const counts = (kind: string) => Object.fromEntries(kinds.filter((k) => k.playerId === id && k.kind === kind).map((k) => [k.subject, k.count]));
    const family: BowlerGroup = (type && meta?.bowlingTypes[type]?.family) || "all";
    // The bands of balls faced hold every ball; without them, the phases hold all but the smallest.
    const whole: Spell[] = Object.values(parts.batterIn ?? parts.phase ?? {});
    const usual = parts.batterIn ? addUp(whole) : { ...addUp(whole), balls: career.bowlBalls, runs: career.runsConceded ?? 0, outs: career.wickets ?? 0 };
    out.set(id, { usual, parts, how: counts("wicketKind"), handHow: counts("handHow"), family, bowlingType: type || null, typical: typical[family] });
  }
  return out;
}

/** The batters who faced the bowler for 60 balls or more and did best. */
async function loadMasters(playerId: number, fk: FormatKey, usual: Spell): Promise<FaceRecord["masters"]> {
  const { rows } = await db.execute<{ id: PersonId; t: BowledTo }>(sql`SELECT e.key AS id, e.value AS t FROM duels d, json_each(d.bowled_to) e WHERE d.player_id = ${playerId} AND d.format_key = ${fk}`);
  const top = masters(rows.map(({ id, t }) => ({ id, runs: t[1], balls: t[2], outs: t[6] })), usual);
  if (!top.length) return [];
  const known = await withMainTeamFirst(await db.select().from(players).where(inArray(players.sourceId, top.map((h) => h.id))), [fk]);
  return top.flatMap(({ id, ...t }) => {
    const p = known.find((k) => k.sourceId === id);
    return p ? [{ ...t, slug: p.slug, name: p.name, team: p.teams[0] ?? p.country, hand: p.battingHand || null }] : [];
  });
}

/**
 * Everything the "face a bowler" plan is made from, in one format: the one
 * asked for, or the player's main one. `bowling` is null for a player who has
 * not bowled there. How long the batter had been in is empty below 300 balls.
 */
async function loadFace(slug: string, fmt?: Fmt): Promise<FaceRecord | null> {
  const s = await getPlayerSummary(slug, fmt);
  if (!s?.formatKey) return null;
  const fk = s.formatKey;
  const career = s.careers.find((c) => c.formatKey === fk) ?? null;
  const [p] = await db.select({ id: players.id }).from(players).where(eq(players.slug, slug)).limit(1);
  const bowling = (await bowlingOf([p.id], fk)).get(p.id) ?? null;
  return { player: s.player, formatKey: fk, careers: s.careers, career, bowling, masters: bowling ? await loadMasters(p.id, fk, bowling.usual) : [] };
}

export const getFace = cached("getFace", loadFace);
