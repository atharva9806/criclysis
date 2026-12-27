import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { players } from "@/db/schema";
import type { SideMeetings, SidePlayer, SideRecord } from "@/lib/contract/db";
import type { BowledTo, Fmt, FormatKey, PersonId } from "@/lib/contract/pipeline";
import { cached } from "./cache";
import { getFormatTotals } from "./duels";
import { bowlingOf } from "./face";
import { battingOf } from "./getout";
import { toPlayerPhoto } from "./players";
import { listTeams } from "./teams";

/** A side is whoever batted or bowled in its last matches: this many of them, and at least so many appearances. */
const LAST_MATCHES = 10;
const MIN_PLAYED = 2;
const MAX_PLAYERS = 16;

type Seen = { id: number; played: number; last_seen: number; position: number | null; from: string; to: string; matches: number };
type Recent = { id: number; bat_balls: number; bat_runs: number; bat_outs: number; bowl_balls: number; bowl_runs: number; bowl_wickets: number };

/** A team's present side in a format, each player with the whole career there. Null when the team has not played it. */
async function loadSide(teamId: string, fmt: Fmt): Promise<SideRecord | null> {
  const team = (await listTeams()).find((t) => t.id === teamId);
  if (!team?.formats[fmt]) return null;
  const fk: FormatKey = `${fmt}-${team.gender === "female" ? "w" : "m"}`;
  // An innings names only the opponent, so the player's side is the other one.
  const games = sql`
    SELECT m.id, m.start_date, m.end_date, CASE WHEN m.team1_id = ${teamId} THEN m.team2 ELSE m.team1 END AS opp, row_number() OVER (ORDER BY m.end_date DESC, m.id DESC) AS n
    FROM matches m WHERE m.format_key = ${fk} AND (m.team1_id = ${teamId} OR m.team2_id = ${teamId})`;
  const { rows: seen } = await db.execute<Seen>(sql`
    WITH last AS (SELECT * FROM (${games}) g WHERE g.n <= ${LAST_MATCHES})
    SELECT i.player_id AS id, count(DISTINCT i.match_id)::int AS played, min(l.n)::int AS last_seen,
      percentile_disc(0.5) WITHIN GROUP (ORDER BY i.position) FILTER (WHERE i.discipline = 'batting' AND i.position > 0) AS position,
      (SELECT min(start_date)::text FROM last) AS "from", (SELECT max(end_date)::text FROM last) AS "to", (SELECT count(*)::int FROM last) AS matches
    FROM innings i JOIN last l ON l.id = i.match_id AND l.opp = i.opponent
    WHERE i.format_key = ${fk} GROUP BY i.player_id`);
  if (!seen.length) return null;
  const [{ from, to, matches }] = seen;
  // The most regular players; in a side with few matches, everyone in them.
  const need = Math.min(MIN_PLAYED, Math.ceil(matches / 2));
  const kept = seen.filter((p) => p.played >= need).sort((a, b) => b.played - a.played || a.last_seen - b.last_seen || a.id - b.id).slice(0, MAX_PLAYERS);
  const ids = kept.map((p) => p.id);
  const [who, batting, bowling, recent] = await Promise.all([
    db.select().from(players).where(inArray(players.id, ids)),
    battingOf(ids, fk),
    bowlingOf(ids, fk),
    db.execute<Recent>(sql`
      WITH g AS (${games})
      SELECT i.player_id AS id,
        coalesce(sum(i.balls_faced) FILTER (WHERE i.discipline = 'batting'), 0)::int AS bat_balls, coalesce(sum(i.runs) FILTER (WHERE i.discipline = 'batting'), 0)::int AS bat_runs, count(*) FILTER (WHERE i.discipline = 'batting' AND i.out)::int AS bat_outs,
        coalesce(sum(i.balls_bowled), 0)::int AS bowl_balls, coalesce(sum(i.runs_conceded), 0)::int AS bowl_runs, coalesce(sum(i.wickets), 0)::int AS bowl_wickets
      FROM innings i JOIN g ON g.id = i.match_id AND g.opp = i.opponent
      WHERE i.format_key = ${fk} AND i.player_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) AND i.played_on > (${to}::date - interval '2 years')
      GROUP BY i.player_id`),
  ]);
  const typical: SideRecord["typical"] = { batting: {}, bowling: {} };
  const list = kept.flatMap(({ id, played, last_seen, position }): SidePlayer[] => {
    const p = who.find((x) => x.id === id);
    if (!p) return [];
    const r = recent.rows.find((x) => x.id === id);
    const [bat, bowl] = [batting.get(id), bowling.get(id)];
    // The figures of similar players are the same for each, so they are stored once.
    if (bat) typical.batting[bat.group] = bat.typical;
    if (bowl) typical.bowling[bowl.family] = bowl.typical;
    return [
      {
        slug: p.slug,
        sourceId: p.sourceId,
        name: p.name,
        scorecardName: p.scorecardName ?? p.name,
        photo: toPlayerPhoto(p),
        battingHand: p.battingHand || null,
        bowlingType: p.bowlingType || null,
        played,
        lastSeen: last_seen,
        position: position === null ? null : Number(position),
        recent: { bat: { balls: r?.bat_balls ?? 0, runs: r?.bat_runs ?? 0, outs: r?.bat_outs ?? 0 }, bowl: { balls: r?.bowl_balls ?? 0, runs: r?.bowl_runs ?? 0, outs: r?.bowl_wickets ?? 0 } },
        batting: bat ? { usual: bat.usual, every: bat.every, parts: bat.parts, how: bat.how, familyHow: bat.familyHow, group: bat.group } : null,
        bowling: bowl ? { usual: bowl.usual, parts: bowl.parts, how: bowl.how, handHow: bowl.handHow, family: bowl.family, bowlingType: bowl.bowlingType } : null,
      },
    ];
  });
  return { team: { id: team.id, name: team.name, label: team.label }, formatKey: fk, from, to, matches, players: list, typical };
}
export const getSide = cached("getSide", loadSide);

const list = (xs: readonly string[]) => sql.join(xs.map((x) => sql`${x}`), sql`, `);

/** Every meeting of these batters with these bowlers, added up. Both by Cricsheet's person id. */
async function loadSideMeetings(batters: readonly PersonId[], bowlers: readonly PersonId[], fk: FormatKey): Promise<SideMeetings> {
  const everyone = (await getFormatTotals())[fk] ?? { runs: 0, balls: 0, outs: 0 };
  if (!batters.length || !bowlers.length) return { everyone, batters: {}, bowlers: {}, met: {} };
  // From the bowlers' rows: they hold totals, and exist for every player with a record.
  const { rows } = await db.execute<{ bowler: PersonId; usual: { runs: number; balls: number; outs: number }; met: Record<PersonId, BowledTo> | null }>(sql`
    SELECT p.source_id AS bowler,
      (SELECT json_build_object('runs', sum((e.value->>1)::int), 'balls', sum((e.value->>2)::int), 'outs', sum((e.value->>6)::int)) FROM json_each(d.bowled_to) e) AS usual,
      (SELECT json_object_agg(e.key, e.value) FROM json_each(d.bowled_to) e WHERE e.key IN (${list(batters)})) AS met
    FROM duels d JOIN players p ON p.id = d.player_id WHERE d.format_key = ${fk} AND p.source_id IN (${list(bowlers)})`);
  const faced = await db.execute<{ batter: PersonId; runs: number; balls: number; outs: number }>(sql`
    SELECT p.source_id AS batter, sum((m->>2)::int)::int AS runs, sum((m->>3)::int)::int AS balls, count(*) FILTER (WHERE m->>7 <> '')::int AS outs
    FROM duels d JOIN players p ON p.id = d.player_id, json_each(d.faced) e, json_array_elements(e.value) m
    WHERE d.format_key = ${fk} AND p.source_id IN (${list(batters)}) GROUP BY 1`);
  const met: SideMeetings["met"] = {};
  for (const r of rows) for (const [batter, t] of Object.entries(r.met ?? {})) (met[batter] ??= {})[r.bowler] = t;
  return {
    everyone,
    batters: Object.fromEntries(faced.rows.map(({ batter, ...t }) => [batter, t])),
    bowlers: Object.fromEntries(rows.map((r) => [r.bowler, { runs: Number(r.usual?.runs ?? 0), balls: Number(r.usual?.balls ?? 0), outs: Number(r.usual?.outs ?? 0) }])),
    met,
  };
}
export const getSideMeetings = cached("getSideMeetings", loadSideMeetings);
