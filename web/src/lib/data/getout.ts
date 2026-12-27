import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { careerStats, dismissalCounts, players, splits } from "@/db/schema";
import type { GetOutRecord } from "@/lib/contract/db";
import type { BowledTo, Fmt, FormatKey, PersonId } from "@/lib/contract/pipeline";
import { hunters, sum, type Tally } from "@/lib/getout";
import { cached } from "./cache";
import { getPlayerSummary, withMainTeamFirst } from "./players";

const MOMENTS = ["ballInOver", "ballsFaced", "ballBefore"];
const DIMENSIONS = [...MOMENTS, "type", "family", "phase", "groundAssist", "groundScoring", "country", "opposition", "home"];

type Group = "top" | "lower";
type Typical = Record<Group, { splits: Record<string, Record<string, Tally>>; how: Record<string, number> }>;

/**
 * Everyone's figures added up, for batters who face most of their balls in the
 * top seven and for those below: a number eleven is no measure of an opener.
 * Only batters whose innings are kept ball by ball (300 balls or more).
 */
async function loadTypical(fk: FormatKey): Promise<Typical> {
  const group = sql`
    SELECT p.player_id, CASE WHEN 2 * coalesce(sum(p.balls) FILTER (WHERE p.subject::int <= 7), 0) >= sum(p.balls) THEN 'top' ELSE 'lower' END AS grp
    FROM ${splits} p WHERE p.format_key = ${fk} AND p.discipline = 'batting' AND p.dimension = 'position'
      AND p.player_id IN (SELECT m.player_id FROM ${splits} m WHERE m.format_key = ${fk} AND m.dimension = 'ballInOver')
    GROUP BY 1`;
  const [parts, how] = await Promise.all([
    db.execute<{ grp: Group; dimension: string; subject: string; balls: number; runs: number; outs: number }>(sql`
      SELECT g.grp, s.dimension, s.subject, sum(s.balls)::float8 AS balls, sum(s.runs)::float8 AS runs, sum(s.outs)::float8 AS outs
      FROM ${splits} s JOIN (${group}) g ON g.player_id = s.player_id
      WHERE s.format_key = ${fk} AND s.discipline = 'batting' AND s.dimension IN (${sql.join(DIMENSIONS.filter((d) => d !== "opposition").map((d) => sql`${d}`), sql`, `)})
      GROUP BY 1, 2, 3`),
    db.execute<{ grp: Group; subject: string; n: number }>(sql`
      SELECT g.grp, d.subject, sum(d.count)::float8 AS n
      FROM ${dismissalCounts} d JOIN (${group}) g ON g.player_id = d.player_id
      WHERE d.format_key = ${fk} AND d.discipline = 'batting' AND d.kind = 'how' GROUP BY 1, 2`),
  ]);
  const out: Typical = { top: { splits: {}, how: {} }, lower: { splits: {}, how: {} } };
  for (const { grp, dimension, subject, ...t } of parts.rows) (out[grp].splits[dimension] ??= {})[subject] = t;
  for (const { grp, subject, n } of how.rows) out[grp].how[subject] = n;
  return out;
}
const getTypical = cached("getOutTypical", loadTypical);

/** The bowlers who got the batter out most. */
async function loadHunters(playerId: number, fk: FormatKey): Promise<GetOutRecord["hunters"]> {
  const { rows } = await db.execute<{ id: PersonId; t: BowledTo }>(sql`
    SELECT e.key AS id, json_build_array(count(*), sum((m->>2)::int), sum((m->>3)::int), sum((m->>4)::int), sum((m->>5)::int), sum((m->>6)::int), count(*) FILTER (WHERE m->>7 <> '')) AS t
    FROM duels d, json_each(d.faced) e, json_array_elements(e.value) m WHERE d.player_id = ${playerId} AND d.format_key = ${fk} GROUP BY 1`);
  const top = hunters(rows.map(({ id, t }) => ({ id, runs: Number(t[1]), balls: Number(t[2]), outs: Number(t[6]) })));
  if (!top.length) return [];
  const known = await withMainTeamFirst(await db.select().from(players).where(inArray(players.sourceId, top.map((h) => h.id))), [fk]);
  return top.flatMap(({ id, ...t }) => {
    const p = known.find((k) => k.sourceId === id);
    return p ? [{ ...t, slug: p.slug, name: p.name, team: p.teams[0] ?? p.country, bowlingType: p.bowlingType || null }] : [];
  });
}

type Batting = NonNullable<GetOutRecord["batting"]>;

/** What a plan against each of these batters is made from, in one format. Players who have not batted there are left out. */
export async function battingOf(ids: readonly number[], fk: FormatKey): Promise<Map<number, Batting>> {
  if (!ids.length) return new Map();
  const mine = [...ids];
  const [careers, rows, outs, typical] = await Promise.all([
    db.select({ id: careerStats.playerId, balls: careerStats.balls, runs: careerStats.runs, outs: careerStats.outs }).from(careerStats).where(and(inArray(careerStats.playerId, mine), eq(careerStats.formatKey, fk))),
    db.select().from(splits).where(and(inArray(splits.playerId, mine), eq(splits.formatKey, fk), eq(splits.discipline, "batting"), inArray(splits.dimension, [...DIMENSIONS, "position"]))),
    db.select().from(dismissalCounts).where(and(inArray(dismissalCounts.playerId, mine), eq(dismissalCounts.formatKey, fk), eq(dismissalCounts.discipline, "batting"), inArray(dismissalCounts.kind, ["how", "familyHow"]))),
    getTypical(fk),
  ]);
  const out = new Map<number, Batting>();
  for (const career of careers) {
    if (!career.balls) continue;
    const parts: Record<string, Record<string, Tally>> = {};
    for (const r of rows) if (r.playerId === career.id) (parts[r.dimension] ??= {})[r.subject] = { balls: r.balls, runs: r.runs, outs: r.outs ?? 0 };
    const { position = {}, ...rest } = parts;
    const all = sum(Object.values(position)).balls;
    const above = sum(Object.entries(position).flatMap(([n, t]) => (Number(n) <= 7 ? [t] : []))).balls;
    const group: Group = 2 * above >= all ? "top" : "lower";
    const counts = (kind: string) => Object.fromEntries(outs.filter((o) => o.playerId === career.id && o.kind === kind).map((o) => [o.subject, o.count]));
    // Dismissals while facing, when they are kept; else every dismissal, a run-out at the other end included.
    const every = { balls: career.balls, runs: career.runs ?? 0, outs: career.outs ?? 0 };
    const usual = rest.ballInOver ? sum(Object.values(rest.ballInOver)) : every;
    out.set(career.id, { usual, every, parts: rest, how: counts("how"), familyHow: counts("familyHow"), group, typical: typical[group] });
  }
  return out;
}

/**
 * Everything the "get a player out" plan is made from, in one format: the one
 * asked for, or the player's main one. `batting` is null for a player with no
 * batting record there. The moments are empty below 300 balls, and until a
 * refresh has stored them.
 */
async function loadGetOut(slug: string, fmt?: Fmt): Promise<GetOutRecord | null> {
  const s = await getPlayerSummary(slug, fmt);
  if (!s?.formatKey) return null;
  const fk = s.formatKey;
  const career = s.careers.find((c) => c.formatKey === fk) ?? null;
  const record = { player: s.player, formatKey: fk, careers: s.careers, career };
  if (!career?.balls) return { ...record, batting: null, hunters: [] };
  const [p] = await db.select({ id: players.id }).from(players).where(eq(players.slug, slug)).limit(1);
  const [batting, hunted] = await Promise.all([battingOf([p.id], fk), loadHunters(p.id, fk)]);
  return { ...record, batting: batting.get(p.id) ?? null, hunters: hunted };
}

export const getGetOut = cached("getGetOut", loadGetOut);
