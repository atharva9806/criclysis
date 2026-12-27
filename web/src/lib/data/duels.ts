import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { careerStats, matches, players } from "@/db/schema";
import type { BowledTo, Fmt, FormatKey, Gender, Meeting, PersonId, PlayerPhoto } from "@/lib/contract/pipeline";
import { add, tallyOf, EMPTY, type Duel, type DuelMeeting, type Tally, type Usual } from "@/lib/duel";
import { cached } from "./cache";
import { toPlayerPhoto } from "./players";
import { isCompositeSide } from "@/lib/teams/order";
import { fmtOfKey } from "./rows";

const ORDER: Record<Fmt, number> = { test: 0, odi: 1, t20i: 2 };

/** Null when the database has no duels table yet: the site can be newer than the last refresh. */
async function orNotReady<T>(run: Promise<T>): Promise<T | null> {
  try {
    return await run;
  } catch (e) {
    const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
    if (code === "42P01") return null;
    throw e;
  }
}

const usual = (u: Partial<Record<keyof Usual, number | null>> | null): Usual => ({ runs: Number(u?.runs ?? 0), balls: Number(u?.balls ?? 0), outs: Number(u?.outs ?? 0) });

/** Runs off the bat, balls and bowlers' wickets of everyone, per format. */
async function loadFormatTotals(): Promise<Partial<Record<FormatKey, Usual>>> {
  const rows = await db
    .select({ fk: careerStats.formatKey, runs: sql<number>`sum(${careerStats.runs})::float8`, balls: sql<number>`sum(${careerStats.balls})::float8`, outs: sql<number>`sum(${careerStats.wickets})::float8` })
    .from(careerStats)
    .groupBy(careerStats.formatKey);
  return Object.fromEntries(rows.map(({ fk, ...u }) => [fk, usual(u)]));
}
const getFormatTotals = cached("getFormatTotals", loadFormatTotals);

type Person = { id: number; sourceId: string };

const tallyFrom = (t: BowledTo): Tally => {
  const [innings, runs, balls, dots, fours, sixes, outs] = t.map(Number);
  return { innings, runs, balls, dots, fours, sixes, outs };
};

/**
 * Every innings of the batter against the bowler. Null when they never met.
 * A player has a row only in a format they have a record in, so where the
 * batter has none the bowler's row gives the totals, without the innings.
 */
async function duel(batter: Person, bowler: Person, everyone: Partial<Record<FormatKey, Usual>>): Promise<Duel | null> {
  const [bat, bowl] = await Promise.all([
    db.execute<{ fk: FormatKey; met: Meeting[] | null; usual: Usual }>(sql`
      SELECT d.format_key AS fk, d.faced->${bowler.sourceId}::text AS met, (
        SELECT json_build_object('runs', sum((m->>2)::int), 'balls', sum((m->>3)::int), 'outs', count(*) FILTER (WHERE m->>7 <> ''))
        FROM json_each(d.faced) e, json_array_elements(e.value) m) AS usual
      FROM duels d WHERE d.player_id = ${batter.id} AND d.faced->${bowler.sourceId}::text IS NOT NULL`),
    db.execute<{ fk: FormatKey; met: BowledTo | null; usual: Usual }>(sql`
      SELECT d.format_key AS fk, d.bowled_to->${batter.sourceId}::text AS met, (
        SELECT json_build_object('runs', sum((e.value->>1)::int), 'balls', sum((e.value->>2)::int), 'outs', sum((e.value->>6)::int))
        FROM json_each(d.bowled_to) e) AS usual
      FROM duels d WHERE d.player_id = ${bowler.id}`),
  ]);
  const rows = bat.rows.filter((r) => r.met?.length);
  const totalsOnly = bowl.rows.filter((b) => b.met && !rows.some((r) => r.fk === b.fk));
  if (!rows.length && !totalsOnly.length) return null;
  const ids = [...new Set(rows.flatMap((r) => r.met!.map((m) => m[0])))];
  const played = ids.length
    ? await db.select({ id: matches.id, date: matches.startDate, venue: matches.venue, event: matches.eventName }).from(matches).where(inArray(matches.id, ids))
    : [];
  const match = new Map(played.map((m) => [m.id, m]));
  const meetings: DuelMeeting[] = rows
    .flatMap((r) =>
      r.met!.map(([matchId, inningsNo, runs, balls, dots, fours, sixes, out]) => {
        const m = match.get(matchId);
        return { matchId, format: fmtOfKey(r.fk), inningsNo, date: m?.date ?? null, venue: m?.venue ?? null, event: m?.event ?? null, runs, balls, dots, fours, sixes, out };
      }),
    )
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.matchId.localeCompare(b.matchId) || a.inningsNo - b.inningsNo);
  const formats = [
    ...rows.map((r) => ({ fk: r.fk, tally: tallyOf(meetings.filter((m) => m.format === fmtOfKey(r.fk))), batter: usual(r.usual) })),
    ...totalsOnly.map((b) => ({ fk: b.fk, tally: b.met ? tallyFrom(b.met) : EMPTY, batter: usual(null) })),
  ]
    .map(({ fk, ...f }) => ({ format: fmtOfKey(fk), ...f, bowler: usual(bowl.rows.find((b) => b.fk === fk)?.usual ?? null), everyone: usual(everyone[fk] ?? null) }))
    .sort((a, b) => ORDER[a.format] - ORDER[b.format]);
  return { formats, meetings };
}

/** Each of two players batting against the other. `ready` is false until a refresh has stored the match-ups. */
export type FaceToFace = { ready: boolean; aBatting: Duel | null; bBatting: Duel | null };

async function loadFaceToFace(slugA: string, slugB: string): Promise<FaceToFace> {
  const people = await db.select({ id: players.id, sourceId: players.sourceId, slug: players.slug }).from(players).where(inArray(players.slug, [slugA, slugB]));
  const a = people.find((p) => p.slug === slugA);
  const b = people.find((p) => p.slug === slugB);
  if (!a || !b || a.id === b.id) return { ready: true, aBatting: null, bBatting: null };
  const found = await orNotReady(
    (async () => {
      const everyone = await getFormatTotals();
      const [aBatting, bBatting, any] = await Promise.all([
        duel(a, b, everyone),
        duel(b, a, everyone),
        db.execute(sql`SELECT 1 FROM duels WHERE player_id IN (${a.id}, ${b.id}) LIMIT 1`),
      ]);
      return { ready: any.rows.length > 0, aBatting, bBatting };
    })(),
  );
  return found ?? { ready: false, aBatting: null, bBatting: null };
}

export type Rival = { slug: string; name: string; team: string | null; photo: PlayerPhoto | null; bowlingType: string | null; tally: Tally; formats: Fmt[] };
/** The opponents a player met most, by balls: the bowlers they faced and the batters they bowled to, in one format or ("all") in every one. */
export type Rivals = { bowlers: Rival[]; batters: Rival[] };

const TOP = 12;

async function loadRivals(slug: string, fmt?: Fmt): Promise<Rivals | null> {
  const [me] = await db.select({ id: players.id, gender: players.gender }).from(players).where(eq(players.slug, slug)).limit(1);
  if (!me) return null;
  const only = fmt ? sql`AND d.format_key = ${`${fmt}-${(me.gender as Gender) === "female" ? "w" : "m"}`}` : sql``;
  const rows = await orNotReady(
    Promise.all([
      db.execute<{ fk: FormatKey; id: PersonId; t: BowledTo }>(sql`
        SELECT d.format_key AS fk, e.key AS id, json_build_array(count(*), sum((m->>2)::int), sum((m->>3)::int), sum((m->>4)::int), sum((m->>5)::int), sum((m->>6)::int), count(*) FILTER (WHERE m->>7 <> '')) AS t
        FROM duels d, json_each(d.faced) e, json_array_elements(e.value) m WHERE d.player_id = ${me.id} ${only} GROUP BY 1, 2`),
      db.execute<{ fk: FormatKey; id: PersonId; t: BowledTo }>(sql`
        SELECT d.format_key AS fk, e.key AS id, e.value AS t FROM duels d, json_each(d.bowled_to) e WHERE d.player_id = ${me.id} ${only}`),
    ]),
  );
  if (!rows) return null;
  const sum = (found: { fk: FormatKey; id: PersonId; t: BowledTo }[]) => {
    const by = new Map<PersonId, { tally: Tally; formats: Fmt[] }>();
    for (const { fk, id, t } of found) {
      const old = by.get(id);
      const tally = tallyFrom(t);
      by.set(id, { tally: old ? add(old.tally, tally) : tally, formats: [...(old?.formats ?? []), fmtOfKey(fk)].sort((a, b) => ORDER[a] - ORDER[b]) });
    }
    return [...by].sort(([, a], [, b]) => b.tally.balls - a.tally.balls || b.tally.runs - a.tally.runs).slice(0, TOP);
  };
  const [bowlers, batters] = [sum(rows[0].rows), sum(rows[1].rows)];
  const ids = [...new Set([...bowlers, ...batters].map(([id]) => id))];
  const known = ids.length ? await db.select().from(players).where(inArray(players.sourceId, ids)) : [];
  const person = new Map(known.map((p) => [p.sourceId, p]));
  const side = (teams: string[], country: string | null) => teams.find((t) => !isCompositeSide(t)) ?? country;
  const rivals = (list: [PersonId, { tally: Tally; formats: Fmt[] }][]): Rival[] =>
    list.flatMap(([id, r]) => {
      const p = person.get(id);
      return p ? [{ slug: p.slug, name: p.name, team: side(p.teams, p.country), photo: toPlayerPhoto(p), bowlingType: p.bowlingType || null, ...r }] : [];
    });
  return { bowlers: rivals(bowlers), batters: rivals(batters) };
}

export const getFaceToFace = cached("getFaceToFace", loadFaceToFace);
export const getRivals = cached("getRivals", loadRivals);
