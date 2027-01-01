import { and, asc, countDistinct, desc, eq, inArray, max, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { careerStats, dismissalCounts, innings, matches, players, profileDimensions, splits, traits, yearlyStats } from "@/db/schema";
import type {
  CareerRow,
  CareerYearRow,
  InningsRow,
  LeaderRow,
  PlayerBreakdown,
  PlayerHeader,
  PlayerHit,
  PlayerListRow,
  PlayerMatchRow,
  PlayerProfile,
  PlayerSort,
  PlayerSummary,
  ProfileAxisRow,
  RoleFilter,
  TraitRow,
  YearRow,
} from "@/lib/contract/db";
import { FORMAT_KEYS, formatKey as toFormatKey, type Fmt, type FormatKey, type Gender, type PlayerPhoto } from "@/lib/contract/pipeline";
import { batRates, bowlRates, toSplitRow } from "@/lib/metrics";
import { photoUrl } from "@/lib/photo";
import { orderTeams, type SideCount } from "@/lib/teams/order";
import { allowed, nearness, wordsOf } from "@/lib/fuzzy";
import { byAxis } from "@/lib/terms";
import { cached } from "./cache";
import { getDatasetMeta } from "./meta";
import { hasFielding } from "./ready";
import { fmtOfKey, formatKeysFor, toTraitRow } from "./rows";

type PlayerDbRow = typeof players.$inferSelect;
type CareerDbRow = typeof careerStats.$inferSelect;

type PhotoColumns = {
  slug: string;
  photoThumbUrl: string | null;
  photoPageUrl: string | null;
  photoAuthor: string | null;
  photoLicense: string | null;
  photoLicenseUrl: string | null;
  photoRatio: number | null;
};

/** The photo_* columns as a PlayerPhoto, or null unless the image, its page and the credit are all there. */
export function toPlayerPhoto(p: PhotoColumns): PlayerPhoto | null {
  const thumbUrl = p.photoThumbUrl && photoUrl(p.slug, p.photoThumbUrl);
  if (!thumbUrl || !p.photoPageUrl || !p.photoLicense) return null;
  return {
    thumbUrl,
    pageUrl: p.photoPageUrl,
    author: p.photoAuthor || "Unknown author",
    license: p.photoLicense,
    licenseUrl: p.photoLicenseUrl,
    ratio: p.photoRatio,
  };
}

export function toPlayerHeader(p: PlayerDbRow): PlayerHeader {
  return {
    slug: p.slug,
    sourceId: p.sourceId,
    name: p.name,
    scorecardName: p.scorecardName ?? p.name,
    fullName: p.fullName,
    gender: p.gender,
    country: p.country,
    teams: p.teams,
    teamIds: p.teamIds,
    role: p.role,
    battingHand: p.battingHand,
    bowlingType: p.bowlingType,
    born: p.born,
    debut: p.debut,
    lastPlayed: p.lastPlayed,
    sampleBalls: p.sampleBalls,
    photo: toPlayerPhoto(p),
    record: p.record ?? null,
    bio: p.bio ?? null,
  };
}

export function toCareerRow(c: CareerDbRow): CareerRow {
  return {
    formatKey: c.formatKey,
    format: fmtOfKey(c.formatKey),
    matches: c.matches,
    batInnings: c.batInnings,
    notOuts: c.notOuts,
    runs: c.runs,
    balls: c.balls,
    outs: c.outs,
    highest: c.highest,
    highestNotOut: c.highestNotOut,
    hundreds: c.hundreds,
    fifties: c.fifties,
    fours: c.fours,
    sixes: c.sixes,
    batAvg: c.batAvg,
    batSr: c.batSr,
    bowlInnings: c.bowlInnings,
    bowlBalls: c.bowlBalls,
    runsConceded: c.runsConceded,
    wickets: c.wickets,
    maidens: c.maidens,
    bowlAvg: c.bowlAvg,
    bowlEcon: c.bowlEcon,
    bowlSr: c.bowlSr,
    best: c.bestWickets !== null && c.bestRuns !== null ? { wickets: c.bestWickets, runs: c.bestRuns } : null,
    fourWkts: c.fourWkts,
    fiveWkts: c.fiveWkts,
    strengths: c.strengths,
    weaknesses: c.weaknesses,
  };
}

/**
 * The rows with each player's main side first in `teams` (orderTeams), and
 * `teamIds` kept in step. The pipeline lists sides alphabetically, which puts
 * "Asia XI" before "Sri Lanka". A side's count is the matches in these formats
 * with a stored batting or bowling innings by the player: an innings names the
 * opponent, so the player's side is the other one in that match. Only players
 * with several sides cost a query.
 */
export async function withMainTeamFirst<T extends { id: number; teams: string[]; teamIds?: string[] }>(rows: T[], fks: readonly FormatKey[]): Promise<T[]> {
  const several = rows.filter((r) => r.teams.length > 1).map((r) => r.id);
  if (!several.length) return rows;
  const side = sql<string | null>`CASE ${innings.opponent} WHEN ${matches.team1} THEN ${matches.team2} WHEN ${matches.team2} THEN ${matches.team1} END`;
  const found = await db
    .select({ playerId: innings.playerId, side, matches: countDistinct(innings.matchId), lastPlayed: max(innings.playedOn) })
    .from(innings)
    .innerJoin(matches, eq(matches.id, innings.matchId))
    .where(and(inArray(innings.playerId, several), inArray(innings.formatKey, [...fks])))
    .groupBy(innings.playerId, side);
  return rows.map((r) => {
    if (r.teams.length < 2) return r;
    const counts = found.filter((c): c is typeof c & SideCount => c.playerId === r.id && c.side !== null);
    const teams = orderTeams(r.teams, counts);
    return { ...r, teams, ...(r.teamIds ? { teamIds: teams.map((t) => r.teamIds![r.teams.indexOf(t)]) } : {}) };
  });
}

const FMT_ORDER: Record<Fmt, number> = { test: 0, odi: 1, t20i: 2 };

/** The player's row and every career_stats row, in Test, ODI, T20I order. */
async function playerWithCareers(slug: string): Promise<{ player: PlayerDbRow; careers: CareerRow[] } | null> {
  const [player] = await db.select().from(players).where(eq(players.slug, slug)).limit(1);
  if (!player) return null;
  const rows = await db.select().from(careerStats).where(eq(careerStats.playerId, player.id));
  const careers = rows.map(toCareerRow).sort((a, b) => FMT_ORDER[a.format] - FMT_ORDER[b.format]);
  return { player, careers };
}

/** The requested format if the player has it, otherwise the one with the most balls faced and bowled. */
function pickFormatKey(gender: Gender, careers: CareerRow[], fmt?: Fmt): FormatKey | null {
  if (fmt) {
    const fk = toFormatKey(fmt, gender);
    if (careers.some((c) => c.formatKey === fk)) return fk;
  }
  const best = [...careers].sort((a, b) => (b.balls ?? 0) + (b.bowlBalls ?? 0) - ((a.balls ?? 0) + (a.bowlBalls ?? 0)))[0];
  return best?.formatKey ?? null;
}

function toProfileAxis(r: typeof profileDimensions.$inferSelect): ProfileAxisRow {
  return { axis: r.axis, label: r.label, discipline: r.discipline, value: r.value, percentile: r.percentile, balls: r.balls };
}

function toYearRow(y: typeof yearlyStats.$inferSelect): YearRow {
  const bat = y.balls !== null ? batRates({ balls: y.balls, runs: y.runs ?? 0, outs: y.outs ?? 0, dots: 0, fours: y.fours ?? 0, sixes: y.sixes ?? 0 }) : null;
  const bowl = y.bowlBalls !== null ? bowlRates({ balls: y.bowlBalls, runs: y.runsConceded ?? 0, wickets: y.wickets ?? 0, dots: 0, fours: 0, sixes: 0 }) : null;
  return {
    year: y.year,
    batInnings: y.batInnings,
    runs: y.runs,
    balls: y.balls,
    outs: y.outs,
    average: bat?.average ?? null,
    strikeRate: bat?.strikeRate ?? null,
    bowlInnings: y.bowlInnings,
    bowlBalls: y.bowlBalls,
    runsConceded: y.runsConceded,
    wickets: y.wickets,
    bowlAverage: bowl?.average ?? null,
    economy: bowl?.economy ?? null,
  };
}

async function recentInnings(playerId: number, fk: FormatKey, discipline: "batting" | "bowling", limit: number): Promise<InningsRow[]> {
  const rows = await db
    .select({ i: innings, venue: matches.venue })
    .from(innings)
    .leftJoin(matches, eq(matches.id, innings.matchId))
    .where(and(eq(innings.playerId, playerId), eq(innings.formatKey, fk), eq(innings.discipline, discipline)))
    .orderBy(desc(innings.playedOn), desc(innings.matchId), desc(innings.inningsNo))
    .limit(limit);
  return rows.map(({ i, venue }) => ({
    discipline: i.discipline,
    matchId: i.matchId,
    playedOn: i.playedOn,
    opponent: i.opponent,
    venue,
    inningsNo: i.inningsNo,
    runs: i.runs,
    ballsFaced: i.ballsFaced,
    fours: i.fours,
    sixes: i.sixes,
    position: i.position,
    out: i.out,
    dismissal: i.dismissal,
    ballsBowled: i.ballsBowled,
    runsConceded: i.runsConceded,
    wickets: i.wickets,
    maidens: i.maidens,
  }));
}

const FORM_INNINGS = 10;

function splitTraits(rows: (typeof traits.$inferSelect)[]): { strengths: TraitRow[]; weaknesses: TraitRow[] } {
  const all = rows.map(toTraitRow).sort((a, b) => a.rank - b.rank);
  return { strengths: all.filter((t) => t.kind === "strength"), weaknesses: all.filter((t) => t.kind === "weakness") };
}

async function loadPlayerProfile(slug: string, fmt?: Fmt): Promise<PlayerProfile | null> {
  const base = await playerWithCareers(slug);
  if (!base) return null;
  const { player, careers } = base;
  const fk = pickFormatKey(player.gender, careers, fmt);
  const [main] = await withMainTeamFirst([player], fk ? [fk] : []);
  const header = toPlayerHeader(main);
  if (!fk) {
    return {
      player: header, careers, formatKey: null, strengths: [], weaknesses: [], profile: [], splits: [], yearly: [],
      recentBatting: [], recentBowling: [], form: { batting: null, bowling: null }, dismissals: [],
    };
  }
  const pf = (t: { playerId: AnyPgColumn; formatKey: AnyPgColumn }) => and(eq(t.playerId, player.id), eq(t.formatKey, fk));
  const [traitRows, axes, splitRows, years, batInns, bowlInns, dismissals] = await Promise.all([
    db.select().from(traits).where(pf(traits)),
    db.select().from(profileDimensions).where(pf(profileDimensions)),
    db.select().from(splits).where(pf(splits)),
    db.select().from(yearlyStats).where(pf(yearlyStats)).orderBy(asc(yearlyStats.year)),
    recentInnings(player.id, fk, "batting", 25),
    recentInnings(player.id, fk, "bowling", 25),
    db.select().from(dismissalCounts).where(pf(dismissalCounts)).orderBy(desc(dismissalCounts.count)),
  ]);

  const lastBat = batInns.slice(0, FORM_INNINGS);
  const lastBowl = bowlInns.slice(0, FORM_INNINGS);
  const sum = (xs: InningsRow[], f: (i: InningsRow) => number | null) => xs.reduce((s, i) => s + (f(i) ?? 0), 0);
  const batForm = lastBat.length
    ? (() => {
        const runs = sum(lastBat, (i) => i.runs);
        const outs = lastBat.filter((i) => i.out).length;
        const balls = sum(lastBat, (i) => i.ballsFaced);
        const r = batRates({ runs, outs, balls, dots: 0, fours: 0, sixes: 0 });
        return { innings: lastBat.length, runs, outs, balls, average: r.average, strikeRate: r.strikeRate, from: lastBat[lastBat.length - 1].playedOn, to: lastBat[0].playedOn };
      })()
    : null;
  const bowlForm = lastBowl.length
    ? {
        innings: lastBowl.length,
        wickets: sum(lastBowl, (i) => i.wickets),
        runsConceded: sum(lastBowl, (i) => i.runsConceded),
        balls: sum(lastBowl, (i) => i.ballsBowled),
        from: lastBowl[lastBowl.length - 1].playedOn,
        to: lastBowl[0].playedOn,
      }
    : null;

  return {
    player: header,
    careers,
    formatKey: fk,
    ...splitTraits(traitRows),
    profile: axes.map(toProfileAxis).sort(byAxis),
    splits: splitRows.map(toSplitRow).sort((a, b) => b.balls - a.balls),
    yearly: years.map(toYearRow),
    recentBatting: batInns,
    recentBowling: bowlInns,
    form: { batting: batForm, bowling: bowlForm },
    dismissals: dismissals.map((d) => ({ discipline: d.discipline, kind: d.kind, subject: d.subject, count: d.count })),
  };
}

/**
 * The player's header and career rows only (two indexed queries, three for a
 * player with several sides): the cheap existence check a profile page runs
 * before it streams the full profile. Its main side is over every format.
 */
async function loadPlayerHeader(slug: string): Promise<{ player: PlayerHeader; careers: CareerRow[] } | null> {
  const base = await playerWithCareers(slug);
  if (!base) return null;
  const [main] = await withMainTeamFirst([base.player], base.careers.map((c) => c.formatKey));
  return { player: toPlayerHeader(main), careers: base.careers };
}

/** Runs and wickets per year in every format (one indexed query), for the overall-career charts. */
async function loadCareerYears(slug: string): Promise<CareerYearRow[]> {
  const rows = await db
    .select({ formatKey: yearlyStats.formatKey, year: yearlyStats.year, batInnings: yearlyStats.batInnings, runs: yearlyStats.runs, bowlInnings: yearlyStats.bowlInnings, wickets: yearlyStats.wickets })
    .from(yearlyStats)
    .innerJoin(players, eq(players.id, yearlyStats.playerId))
    .where(eq(players.slug, slug))
    .orderBy(asc(yearlyStats.year));
  return rows.map(({ formatKey, ...r }) => ({ format: fmtOfKey(formatKey), ...r }));
}

async function loadPlayerSummary(slug: string, fmt?: Fmt): Promise<PlayerSummary | null> {
  const base = await playerWithCareers(slug);
  if (!base) return null;
  const { player, careers } = base;
  const fk = pickFormatKey(player.gender, careers, fmt);
  const [[main], axes, traitRows] = await Promise.all([
    withMainTeamFirst([player], fk ? [fk] : []),
    fk ? db.select().from(profileDimensions).where(and(eq(profileDimensions.playerId, player.id), eq(profileDimensions.formatKey, fk))) : [],
    fk ? db.select().from(traits).where(and(eq(traits.playerId, player.id), eq(traits.formatKey, fk))) : [],
  ]);
  return { player: toPlayerHeader(main), careers, formatKey: fk, profile: axes.map(toProfileAxis).sort(byAxis), ...splitTraits(traitRows) };
}

/** The latest matches the player batted or bowled in, whatever the format, newest first. */
async function loadLatestMatches(slug: string, limit = 6): Promise<PlayerMatchRow[]> {
  const rows = await db
    .select({ i: innings, team1: matches.team1, team2: matches.team2, venue: matches.venue, result: matches.resultText })
    .from(innings)
    .innerJoin(players, eq(players.id, innings.playerId))
    .leftJoin(matches, eq(matches.id, innings.matchId))
    .where(eq(players.slug, slug))
    .orderBy(desc(innings.playedOn), desc(innings.matchId), asc(innings.inningsNo))
    // A match is at most two innings with the bat and two with the ball.
    .limit(4 * limit);
  const out = new Map<string, PlayerMatchRow>();
  for (const { i, team1, team2, venue, result } of rows) {
    // An innings names the opponent, so the player's side that day is the other one.
    const side = i.opponent === team1 ? team2 : i.opponent === team2 ? team1 : null;
    const m = out.get(i.matchId) ?? { matchId: i.matchId, format: fmtOfKey(i.formatKey), playedOn: i.playedOn, side, opponent: i.opponent, venue, result: result || null, batting: [], bowling: [] };
    if (i.discipline === "batting") m.batting.push({ runs: i.runs, balls: i.ballsFaced, out: i.out });
    else m.bowling.push({ wickets: i.wickets, runs: i.runsConceded, balls: i.ballsBowled });
    out.set(i.matchId, m);
  }
  return [...out.values()].slice(0, limit);
}

/** The splits, dismissals and player-of-the-match awards the Compare page adds up, in every format. */
async function loadPlayerBreakdown(slug: string): Promise<PlayerBreakdown | null> {
  const [player] = await db.select({ id: players.id, sourceId: players.sourceId }).from(players).where(eq(players.slug, slug)).limit(1);
  if (!player) return null;
  const [splitRows, outs, awards] = await Promise.all([
    db.select().from(splits).where(and(eq(splits.playerId, player.id), inArray(splits.dimension, ["opposition", "home", "family", "chase", "hand"]))),
    db.select().from(dismissalCounts).where(eq(dismissalCounts.playerId, player.id)),
    db
      .select({ fk: matches.formatKey, n: sql<number>`count(*)::int` })
      .from(matches)
      .where(sql`${matches.playerOfMatch} @> ${JSON.stringify([{ id: player.sourceId }])}::jsonb`)
      .groupBy(matches.formatKey),
  ]);
  return {
    splits: splitRows.map((s) => ({ ...toSplitRow(s), format: fmtOfKey(s.formatKey) })),
    dismissals: outs.map((d) => ({ discipline: d.discipline, kind: d.kind, subject: d.subject, count: d.count, format: fmtOfKey(d.formatKey) })),
    playerOfMatch: Object.fromEntries(awards.map((a) => [fmtOfKey(a.fk), a.n])),
  };
}

// ----------------------------------------------------------------- search

const like = (word: string) => word.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Ways to read what someone typed, strictest first: every word somewhere in a
 * name the player goes by; then the surname with the first letter of the first
 * name, which finds "JE Root" for "Joe Root" (or a misheard "Joy Root"); then
 * the surname alone.
 */
export function searchSteps(q: string): SQL[] {
  const words = q.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0, 6);
  if (!words.length) return [];
  const names = sql`concat_ws(' ', p.name, p.full_name, p.scorecard_name, p.record->>'title')`;
  const every = sql.join(words.map((w) => sql`${names} ILIKE ${`%${like(w)}%`}`), sql` AND `);
  if (words.length < 2) return [every];
  const last = like(words[words.length - 1]);
  const surname = sql`(p.name ILIKE ${`% ${last}`} OR p.scorecard_name ILIKE ${`% ${last}`})`;
  const initial = sql`(p.name ILIKE ${`${like(words[0][0])}%`} OR p.scorecard_name ILIKE ${`${like(words[0][0])}%`})`;
  return [every, sql`${surname} AND ${initial}`, surname];
}

/** Every word typed as a whole word of the player's name. Letters and digits only, so nothing in it is a pattern. */
function wholeWords(q: string): SQL[] {
  const words = q.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0, 6);
  return words.length ? [sql.join(words.map((w) => sql`concat_ws(' ', p.name, p.record->>'title') ~* ${`\\m${w}\\M`}`), sql` AND `)] : [];
}

/** Every player's names, for spellings that no part of a name contains. */
async function loadNameIndex(): Promise<[id: number, names: string, balls: number][]> {
  const rows = await db.select({ id: players.id, name: players.name, card: players.scorecardName, balls: players.sampleBalls }).from(players);
  return rows.map((r) => [r.id, r.card && r.card !== r.name ? `${r.name} ${r.card}` : r.name, r.balls ?? 0]);
}
const getNameIndex = cached("getNameIndex", loadNameIndex);

/** The players whose names are nearest to a misspelt one ("kholi"), the fewest slips first, then the most cricket. */
async function nearNames(q: string, limit: number): Promise<number[]> {
  const typed = wordsOf(q).slice(0, 4);
  if (!typed.some((w) => allowed(w) > 0)) return [];
  const near = (await getNameIndex()).flatMap(([id, names, balls]) => {
    const n = nearness(typed, wordsOf(names));
    return n === null ? [] : [{ id, n, balls }];
  });
  return near.sort((a, b) => a.n - b.n || b.balls - a.balls).slice(0, limit).map((x) => x.id);
}

/**
 * Players for a search box, the ones with the most cricket first. `loose` when
 * only a near name was found. With `whole`, only players who have every word
 * typed as a whole word of their name: "Sam" finds Sam Curran, not Samson.
 */
async function loadPlayerSearch(typed: string, limit = 8, whole = false): Promise<{ hits: PlayerHit[]; loose: boolean }> {
  const q = typed.replace(/\p{Cc}+/gu, " "); // Postgres refuses a null byte
  const steps = whole ? wholeWords(q) : searchSteps(q);
  for (let step = 0; step < steps.length + (whole ? 0 : 1); step++) {
    let where = steps[step];
    let order = sql`(lower(p.name) = lower(${q.trim()})) DESC, p.sample_balls DESC, p.id ASC`;
    if (!where) {
      const ids = await nearNames(q, Math.min(Math.max(limit, 1), 20));
      if (!ids.length) break;
      const list = sql.join(ids.map((id) => sql`${id}`), sql`, `);
      where = sql`p.id IN (${list})`;
      order = sql`array_position(ARRAY[${list}]::int[], p.id)`;
    }
    const res = await db.execute<Record<string, unknown>>(sql`
      SELECT p.id, p.slug, p.name, p.gender, p.country, p.teams, p.role, p.photo_thumb_url, p.photo_page_url, p.photo_author, p.photo_license, p.photo_license_url, p.photo_ratio
      FROM players p WHERE ${where}
      ORDER BY ${order} LIMIT ${Math.min(Math.max(limit, 1), 20)}`);
    if (!res.rows.length) continue;
    const found = await withMainTeamFirst(res.rows.map((r) => ({ ...r, id: r.id as number, teams: (r.teams as string[] | null) ?? [] })), FORMAT_KEYS);
    return {
      loose: step > 0,
      hits: found.map((r: Record<string, unknown> & { teams: string[] }) => ({
        slug: r.slug as string,
        name: r.name as string,
        gender: r.gender as Gender,
        team: r.teams[0] ?? (r.country as string | null) ?? null,
        role: (r.role as string | null) ?? null,
        photo: photoOf(r),
      })),
    };
  }
  return { hits: [], loose: false };
}

const photoOf = (r: Record<string, unknown>) =>
  toPlayerPhoto({
    slug: r.slug as string,
    photoThumbUrl: r.photo_thumb_url as string | null,
    photoPageUrl: r.photo_page_url as string | null,
    photoAuthor: r.photo_author as string | null,
    photoLicense: r.photo_license as string | null,
    photoLicenseUrl: r.photo_license_url as string | null,
    photoRatio: r.photo_ratio as number | null,
  });

// ---------------------------------------------------------------- listing

/** The sorts that need the fielding table. */
const FIELDING_SORTS: PlayerSort[] = ["catches", "stumpings", "dismissals"];
const LISTED_KEEPER = sql`p.role ILIKE 'wicketkeeper%'`;
/** A player with no listed role who has made a stumping is a keeper too (pipeline/fielding.py). */
const KEEPER = sql`(${LISTED_KEEPER} OR EXISTS (SELECT 1 FROM fielding k WHERE k.player_id = p.id AND k.keeper))`;

const ROLE_SQL: Record<RoleFilter, SQL> = {
  batter: sql`(p.role ILIKE '%batter' AND p.role NOT ILIKE 'wicketkeeper%')`,
  wicketkeeper: LISTED_KEEPER,
  allrounder: sql`p.role ILIKE '%all%rounder%'`,
  bowler: sql`p.role = 'Bowler'`,
};

type ListQuery = {
  search?: string;
  gender?: Gender;
  format?: Fmt;
  teamId?: string;
  role?: RoleFilter;
  sort?: PlayerSort;
  page?: number;
  pageSize?: number;
};

type ListResult = {
  rows: PlayerListRow[];
  total: number;
  page: number;
  pageSize: number;
  /** For rate sorts: the minimum balls (faced or bowled) a player needs to be listed. */
  minBalls: number | null;
  /** The order used: runs instead of a fielding order while there is no fielding data. */
  sort: PlayerSort;
  /** Whether a refresh has stored catches and stumpings. */
  fielding: boolean;
  /** The search found no player of that name, and these have a similar one. */
  loose: boolean;
};

/**
 * One row per player and format for these formatKeys, with the fuller career
 * record from Wikipedia over ours where it is shown: withFullRecord
 * (lib/career.ts) in SQL, so the lists and leaders order players by the same
 * figures their profiles show. bat_innings, balls and own_runs cover only the
 * matches we have ball by ball; own_runs is the runs from those balls. A
 * format we keep no record of is added when Wikipedia has one.
 *
 * With `fielding`, also catches and stumpings. A scorecard does not always name
 * the catcher, so where the fuller record is shown the higher count is taken.
 * field_innings and own_held cover only the matches we have ball by ball.
 */
function fullCareers(fks: readonly FormatKey[], fielding: boolean): SQL {
  const w = (key: string) => sql`(w->>${sql.raw(`'${key}'`)})::float8`;
  // Where the article agrees with ours (`same`), it only fills a discipline we keep no record of.
  const bat = sql`(w->>'runs' IS NOT NULL AND NOT (same AND (cs.bat_innings IS NOT NULL OR cs.runs IS NOT NULL OR cs.balls IS NOT NULL)))`;
  const bowl = sql`(w->>'wickets' IS NOT NULL AND w->>'balls' IS NOT NULL AND NOT (same AND (w->>'balls' = '0' OR cs.bowl_innings IS NOT NULL OR cs.bowl_balls IS NOT NULL OR cs.wickets IS NOT NULL)))`;
  return sql`
    SELECT p.id AS player_id, k.fk AS format_key, (w IS NOT NULL AND NOT same) AS full_record,
      CASE WHEN w IS NULL THEN cs.matches ELSE ${w("matches")}::int END AS matches,
      cs.bat_innings, cs.balls, cs.runs AS own_runs,
      CASE WHEN ${bat} THEN ${w("runs")}::int ELSE cs.runs END AS runs,
      CASE WHEN ${bat} AND NOT (w->>'batAvg' IS NULL AND ${w("runs")} = 0) THEN ${w("outs")}::int ELSE cs.outs END AS outs,
      coalesce(${w("highest")}::int, cs.highest) AS highest,
      coalesce(${w("hundreds")}::int, cs.hundreds) AS hundreds,
      coalesce(${w("fifties")}::int, cs.fifties) AS fifties,
      cs.bowl_innings,
      CASE WHEN ${bowl} THEN ${w("wickets")}::int ELSE cs.wickets END AS wickets,
      CASE WHEN ${bowl} THEN ${w("balls")}::int ELSE cs.bowl_balls END AS bowl_balls,
      CASE WHEN NOT (${bowl}) OR w IS NULL THEN cs.runs_conceded WHEN ${w("balls")} = 0 THEN 0 ELSE ${w("bowlAvg")} * ${w("wickets")} END AS conceded
      ${
        fielding
          ? sql`, CASE WHEN w IS NULL OR same THEN fl.catches ELSE greatest(fl.catches, ${w("catches")}::int) END AS catches,
      CASE WHEN w IS NULL OR same THEN fl.stumpings ELSE greatest(fl.stumpings, ${w("stumpings")}::int) END AS stumpings,
      fl.innings AS field_innings, fl.catches + fl.stumpings AS own_held, fl.keeper`
          : sql`, NULL::int AS catches, NULL::int AS stumpings, NULL::int AS field_innings, NULL::int AS own_held, NULL::boolean AS keeper`
      }
    FROM players p
    CROSS JOIN (VALUES ${sql.join(fks.map((fk) => sql`(${fk}::text)`), sql`, `)}) AS k(fk)
    LEFT JOIN career_stats cs ON cs.player_id = p.id AND cs.format_key::text = k.fk
    ${fielding ? sql`LEFT JOIN fielding fl ON fl.player_id = p.id AND fl.format_key::text = k.fk` : sql``}
    LEFT JOIN LATERAL (
      SELECT f AS w, f->>'status' = 'agrees' AS same
      FROM (SELECT p.record->'formats'->split_part(k.fk, '-', 1) AS f) x
      WHERE f->>'status' IN ('fuller', 'only', 'mixed') OR (f->>'status' = 'agrees' AND cs.player_id IS NOT NULL)
    ) r ON right(k.fk, 1) = CASE p.gender WHEN 'male' THEN 'm' ELSE 'w' END
    WHERE cs.player_id IS NOT NULL OR w IS NOT NULL`;
}

/**
 * /players: careers in the filtered formatKeys, summed per player (§4.1:
 * "All formats" uses SUM ... GROUP BY). Rates are recomputed from the sums.
 * Rate sorts only list players with a cohort-sized sample.
 */
async function loadPlayers(q: ListQuery = {}): Promise<ListResult> {
  const steps = q.search?.trim() ? searchSteps(q.search) : [];
  for (const [i, search] of steps.entries()) {
    const found = await loadPlayerPage(q, search);
    if (found.total || i === steps.length - 1) return { ...found, loose: i > 0 && found.total > 0 };
  }
  return { ...(await loadPlayerPage(q, q.search?.trim() ? sql`false` : null)), loose: false };
}

async function loadPlayerPage(q: ListQuery, search: SQL | null): Promise<Omit<ListResult, "loose">> {
  const pageSize = Math.min(Math.max(q.pageSize ?? 50, 1), 100);
  const page = Math.max(q.page ?? 1, 1);
  const fielding = await hasFielding();
  const sort = !q.sort || (FIELDING_SORTS.includes(q.sort) && !fielding) ? "runs" : q.sort;
  const fks = formatKeysFor(q.gender, q.format) ?? FORMAT_KEYS;
  const t = (await getDatasetMeta())?.thresholds;
  const batMin = t?.minBallsCohort ?? 600;
  const bowlMin = t?.minBallsBowledCohort ?? 900;

  const where: SQL[] = [];
  if (q.gender) where.push(sql`p.gender = ${q.gender}`);
  if (search) where.push(sql`(${search})`);
  if (q.teamId) where.push(sql`${q.teamId} = ANY(p.team_ids)`);
  if (q.role) where.push(q.role === "wicketkeeper" && fielding ? KEEPER : ROLE_SQL[q.role]);
  let minBalls: number | null = null;
  if (sort === "batAvg" || sort === "batSr") {
    where.push(sql`r.balls >= ${batMin}`);
    minBalls = batMin;
  }
  if (sort === "bowlAvg" || sort === "econ") {
    where.push(sql`r.bowl_balls >= ${bowlMin}`);
    minBalls = bowlMin;
  }
  const order: Record<PlayerSort, SQL> = {
    runs: sql`r.runs DESC NULLS LAST`,
    wickets: sql`r.wickets DESC NULLS LAST`,
    batAvg: sql`r.bat_avg DESC NULLS LAST`,
    batSr: sql`r.bat_sr DESC NULLS LAST`,
    bowlAvg: sql`r.bowl_avg ASC NULLS LAST`,
    econ: sql`r.econ ASC NULLS LAST`,
    catches: sql`r.catches DESC NULLS LAST`,
    stumpings: sql`r.stumpings DESC NULLS LAST`,
    dismissals: sql`r.dismissals DESC NULLS LAST`,
    name: sql`p.name ASC`,
  };

  // The filtered set, shared by the page query and the count. The count is a
  // separate query (as in listMatches): count(*) OVER () next to LIMIT/OFFSET
  // returns no row, and so no total, for a page past the end.
  const filtered = sql`
    WITH full_careers AS (${fullCareers(fks, fielding)}), cs AS (
      SELECT player_id,
        array_agg(format_key ORDER BY format_key) AS fks,
        CASE WHEN bool_and(matches IS NOT NULL) THEN sum(matches)::int END AS matches,
        sum(bat_innings)::int AS bat_innings, sum(runs)::int AS runs, sum(own_runs)::int AS own_runs, sum(balls)::int AS balls,
        CASE WHEN bool_and(outs IS NOT NULL OR runs IS NULL) THEN sum(outs)::int END AS outs,
        max(highest) AS highest, sum(hundreds)::int AS hundreds, sum(fifties)::int AS fifties,
        sum(wickets)::int AS wickets, sum(bowl_balls)::int AS bowl_balls,
        CASE WHEN bool_and(conceded IS NOT NULL OR wickets IS NULL) THEN sum(conceded)::float8 END AS conceded,
        sum(catches)::int AS catches, sum(stumpings)::int AS stumpings, sum(field_innings)::int AS field_innings, sum(own_held)::int AS own_held,
        bool_or(full_record) AS full_record
      FROM full_careers GROUP BY player_id
    ), r AS (
      SELECT cs.*,
        CASE WHEN outs > 0 THEN runs::float8 / outs END AS bat_avg,
        CASE WHEN balls > 0 THEN own_runs * 100::float8 / balls END AS bat_sr,
        CASE WHEN wickets > 0 THEN conceded / wickets END AS bowl_avg,
        CASE WHEN bowl_balls > 0 THEN conceded * 6::float8 / bowl_balls END AS econ,
        catches + coalesce(stumpings, 0) AS dismissals,
        CASE WHEN field_innings > 0 THEN own_held::float8 / field_innings END AS held_per_innings
      FROM cs
    )`;
  const from = sql`FROM r JOIN players p ON p.id = r.player_id ${where.length ? sql`WHERE ${sql.join(where, sql` AND `)}` : sql``}`;
  const [res, countRes] = await Promise.all([
    db.execute<Record<string, unknown>>(sql`
      ${filtered}
      SELECT p.slug, p.name, p.gender, p.country, p.teams, p.role, p.last_played,
        p.photo_thumb_url, p.photo_page_url, p.photo_author, p.photo_license, p.photo_license_url, p.photo_ratio, r.* ${from}
      ORDER BY ${order[sort]}, p.name ASC, p.id ASC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
    db.execute<{ total: number }>(sql`${filtered} SELECT count(*)::int AS total ${from}`),
  ]);

  const ordered = await withMainTeamFirst(
    res.rows.map((r) => ({ id: r.player_id as number, teams: (r.teams as string[]) ?? [] })),
    fks,
  );
  const rows = res.rows.map((r, i) => ({
    slug: r.slug as string,
    name: r.name as string,
    gender: r.gender as Gender,
    country: (r.country as string | null) ?? null,
    teams: ordered[i].teams,
    role: (r.role as string | null) ?? null,
    lastPlayed: (r.last_played as string | null) ?? null,
    photo: photoOf(r),
    formatKeys: r.fks as FormatKey[],
    matches: r.matches as number | null,
    batInnings: r.bat_innings as number | null,
    runs: r.runs as number | null,
    balls: r.balls as number | null,
    highest: r.highest as number | null,
    hundreds: r.hundreds as number | null,
    fifties: r.fifties as number | null,
    batAvg: r.bat_avg as number | null,
    batSr: r.bat_sr as number | null,
    wickets: r.wickets as number | null,
    bowlBalls: r.bowl_balls as number | null,
    bowlAvg: r.bowl_avg as number | null,
    econ: r.econ as number | null,
    catches: r.catches as number | null,
    stumpings: r.stumpings as number | null,
    dismissals: r.dismissals as number | null,
    fieldInnings: r.field_innings as number | null,
    dismissalsPerInnings: r.held_per_innings as number | null,
    fullRecord: r.full_record as boolean,
  }));
  return { rows, total: countRes.rows[0]?.total ?? 0, page, pageSize, minBalls, sort, fielding };
}

/** A leader with what a player card needs: teams (the main one in this format first), role and photo. Presentational; not part of the contract. */
export type LeaderCard = LeaderRow & { teams: string[]; role: string | null; photo: PlayerPhoto | null };

type LeaderMetric = "runs" | "wickets" | "catches" | "dismissals";

/**
 * The leaders for one formatKey, by the career figures their profiles show,
 * with each player's teams, role and photo. Wicketkeepers are left out of
 * `catches` and are the only ones in `dismissals` (catches and stumpings);
 * both are empty until a refresh has stored fielding.
 */
async function loadLeaderCards(fk: FormatKey, metric: LeaderMetric, limit: number): Promise<LeaderCard[]> {
  const bat = metric === "runs";
  const field = metric === "catches" || metric === "dismissals";
  const fielding = field && (await hasFielding());
  if (field && !fielding) return [];
  const keeper = sql`(coalesce(p.role, '') ILIKE 'wicketkeeper%' OR coalesce(c.keeper, false))`;
  const col = { runs: sql`c.runs`, wickets: sql`c.wickets`, catches: sql`c.catches`, dismissals: sql`(c.catches + coalesce(c.stumpings, 0))` }[metric];
  const res = await db.execute<Record<string, unknown>>(sql`
    SELECT p.id, p.slug, p.name, p.country, p.teams, p.role, p.photo_thumb_url, p.photo_page_url, p.photo_author, p.photo_license, p.photo_license_url, p.photo_ratio,
      ${col} AS value, c.matches, c.full_record,
      ${field ? sql`c.field_innings` : bat ? sql`c.bat_innings` : sql`c.bowl_innings`} AS innings, ${field ? sql`NULL::int` : bat ? sql`c.balls` : sql`c.bowl_balls`} AS balls
    FROM (${fullCareers([fk], fielding)}) c JOIN players p ON p.id = c.player_id
    WHERE ${col} IS NOT NULL ${field ? sql`AND ${col} > 0 AND ${metric === "dismissals" ? keeper : sql`NOT ${keeper}`}` : sql``}
    ORDER BY ${col} DESC, p.name ASC
    LIMIT ${Math.min(Math.max(limit, 1), 50)}`);
  const ordered = await withMainTeamFirst(res.rows.map((r) => ({ id: r.id as number, teams: (r.teams as string[]) ?? [] })), [fk]);
  return res.rows.map((r, i) => ({
    slug: r.slug as string,
    name: r.name as string,
    country: (r.country as string | null) ?? null,
    teams: ordered[i].teams,
    role: (r.role as string | null) ?? null,
    photo: photoOf(r),
    value: r.value as number,
    matches: r.matches as number | null,
    // Our innings count covers fewer matches than a total from the full record.
    innings: r.full_record ? null : (r.innings as number | null),
    balls: r.full_record && bat ? null : (r.balls as number | null),
  }));
}

/** As loadLeaderCards, without the presentational fields. */
async function loadLeaders(fk: FormatKey, metric: LeaderMetric, limit: number): Promise<LeaderRow[]> {
  const cards = await loadLeaderCards(fk, metric, limit);
  return cards.map(({ slug, name, country, value, matches, innings, balls }) => ({ slug, name, country, value, matches, innings, balls }));
}

/** Players by slug, for pages that only need names and links. */
async function loadPlayerNames(slugs: string[]): Promise<{ slug: string; name: string }[]> {
  if (!slugs.length) return [];
  return db.select({ slug: players.slug, name: players.name }).from(players).where(inArray(players.slug, slugs));
}

export const getPlayerProfile = cached("getPlayerProfile", loadPlayerProfile);
export const getPlayerSummary = cached("getPlayerSummary", loadPlayerSummary);
export const getPlayerHeader = cached("getPlayerHeader", loadPlayerHeader);
async function loadPhotoFile(slug: string): Promise<string | null> {
  const [row] = await db.select({ url: players.photoThumbUrl }).from(players).where(eq(players.slug, slug)).limit(1);
  return row?.url ?? null;
}

/** The file on Wikimedia Commons behind a player's photo, for /api/photo. */
export const getPhotoFile = cached("getPhotoFile", loadPhotoFile);
export const getCareerYears = cached("getCareerYears", loadCareerYears);
export const getLatestMatches = cached("getLatestMatches", loadLatestMatches);
export const getPlayerBreakdown = cached("getPlayerBreakdown", loadPlayerBreakdown);
export const searchPlayers = cached("searchPlayers", loadPlayerSearch);
export const listPlayers = cached("listPlayers", loadPlayers);
export const getLeaders = cached("getLeaders", loadLeaders);
export const getLeaderCards = cached("getLeaderCards", loadLeaderCards);
export const getPlayerNames = cached("getPlayerNames", loadPlayerNames);
