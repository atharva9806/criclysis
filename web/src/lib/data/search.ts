import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { date, FORMAT_LABEL } from "@/lib/format";
import { matchList, matchPages, matchTeams, namesPage, readQuery, teamsNamed, type Query, type SearchAnswer, type SearchHit, type TeamName } from "@/lib/search";
import { teamIdentity } from "@/lib/teams/colors";
import { cached } from "./cache";
import { fmtOfKey } from "./rows";
import { searchPlayers } from "./players";
import { listTeams } from "./teams";
import type { FormatKey } from "@/lib/contract/pipeline";

const like = (word: string) => `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

type Row = { id: string; format_key: FormatKey; team1: string; team2: string; end_date: string; event_name: string | null; event_stage: string | null; venue: string };

/** Matches of the teams named that have every other word somewhere in the event, the stage or the ground; the newest first. */
async function matchHits(q: Query, names: readonly string[], rest: readonly string[], limit: number): Promise<SearchHit[]> {
  // Without apostrophes, so that "lords" finds Lord's.
  const text = sql`translate(concat_ws(' ', m.team1, m.team2, m.event_name, m.event_stage, m.venue, m.city, m.country), ${"'\u2019"}, '')`;
  const where: SQL[] = [...names.slice(0, 2).map((n) => sql`${n} IN (m.team1, m.team2)`), ...rest.map((w) => sql`${text} ILIKE ${like(w)}`)];
  if (q.gender) where.push(sql`m.gender = ${q.gender}`);
  if (q.format) where.push(sql`m.format = ${q.format}`);
  if (q.year) where.push(sql`extract(year from m.end_date) = ${q.year}`);
  if (!where.length) return [];
  // "world cup final" means the final, before the semi-finals and before any qualifier.
  const final = rest.includes("final") ? sql`(lower(m.event_stage) = 'final') DESC NULLS LAST,` : sql``;
  const main = rest.length ? sql`(m.event_name ~* 'qualif|region|challenge|play-off') ASC NULLS LAST,` : sql``;
  const { rows } = await db.execute<Row>(sql`
    SELECT m.id, m.format_key, m.team1, m.team2, m.end_date::text, m.event_name, m.event_stage, m.venue
    FROM matches m WHERE ${sql.join(where, sql` AND `)} ORDER BY ${final} ${main} m.end_date DESC, m.id LIMIT ${limit}`);
  return rows.map((m) => ({
    kind: "match",
    key: `match-${m.id}`,
    title: `${m.team1} v ${m.team2}`,
    sub: [`${m.format_key.endsWith("-w") ? "Women's " : ""}${FORMAT_LABEL[fmtOfKey(m.format_key)]}`, date(m.end_date), [m.event_name, m.event_stage].filter(Boolean).join(", ") || m.venue].join(" · "),
    href: `/matches/${m.id}`,
    marks: [teamIdentity(m.team1), teamIdentity(m.team2)],
  }));
}

/**
 * Everything the search box finds: a pair of teams first, then teams and
 * players, then matches and pages. `more` is for the results page.
 */
async function loadSearch(typed: string, more = false): Promise<SearchAnswer> {
  const text = typed.replace(/\p{Cc}+/gu, " ").trim();
  const q = readQuery(text);
  const teams: TeamName[] = (await listTeams()).map((t) => ({ id: t.id, name: t.name, label: t.label, gender: t.gender, matches: t.matches, code: teamIdentity(t.name).code }));
  const { names, rest } = teamsNamed(q.words, teams);
  const found = names.length < 2 && !rest.length || names.length === 0 ? matchTeams(q, teams, more ? 12 : 4) : { teams: [], loose: false };

  const pairs: SearchHit[] = [];
  if (names.length >= 2) {
    const [a, b] = names;
    for (const gender of ["male", "female"] as const) {
      if (q.gender && q.gender !== gender) continue;
      const [x, y] = [a, b].map((n) => teams.find((t) => t.name === n && t.gender === gender));
      if (x && y) pairs.push({ kind: "pair", key: `pair-${x.id}-${y.id}`, title: `${x.label} v ${y.label}`, sub: "Every match between the two", href: `/teams/${x.id}/vs/${y.id}`, marks: [teamIdentity(x.name), teamIdentity(y.name)] });
    }
  }

  // "Kohli" is no name of a match. A team can be part of a player's name, though (Chris Jordan, and Sam Curran, whose
  // first name is Samoa's code), so with a team named a player needs every word as a whole word of their name.
  const wantsPlayers = q.words.length > 0 && !q.year;
  const most = more ? 20 : 6;
  let people = wantsPlayers ? await searchPlayers(q.words.join(" "), most, names.length > 0) : { hits: [], loose: false };
  // "Sam Curran" with a slip, or "India Kohli".
  const unknown = wantsPlayers && names.length > 0 && rest.length > 0 && !people.hits.length && !(await matchHits(q, names, rest, 1)).length;
  if (unknown) people = await searchPlayers(q.words.join(" "), most);
  const exact = people.hits.length > 0 && !people.loose;
  // A slip in a team's name should not bring players with a similar surname, nor the other way round.
  const showTeams = !(found.loose && exact);
  const showPeople = !(people.loose && found.teams.length > 0 && !found.loose);
  const wantsMatches = names.length > 0 || q.year !== undefined || (!exact && !found.teams.length && q.words.some((w) => w.length > 2));
  const matches = wantsMatches ? await matchHits(q, names, rest, more ? 20 : 4) : [];

  // Where a search leads next: a player's plans, or the whole list behind the few matches shown.
  const only = exact && people.hits.length === 1 ? people.hits[0] : null;
  const team = names.length === 1 && !rest.length ? (teams.find((t) => t.name === names[0] && t.gender === (q.gender ?? "male")) ?? null) : null;
  const list = !rest.length && names.length < 2 ? matchList(q, team) : null;
  const next: Pick<SearchHit, "title" | "sub" | "href">[] = [
    ...(only ? [{ title: `Get ${only.name} out`, sub: "Strategy: a plan against this batter", href: `/strategy?mode=out&p=${only.slug}` }, { title: `Face ${only.name}`, sub: "Strategy: a plan against this bowler", href: `/strategy?mode=face&p=${only.slug}` }] : []),
    ...(team ? [{ title: `Beat ${team.label}`, sub: "Strategy: a plan for the whole side", href: `/strategy?mode=beat&opp=${team.id}` }] : []),
    ...(list ? [list] : []),
    ...matchPages(text, 5),
  ];

  const pages = next.map((p): SearchHit => ({ kind: "page", key: `page-${p.href}`, title: p.title, sub: p.sub, href: p.href }));
  const pagesFirst = namesPage(text);

  const hits: SearchHit[] = [
    ...(pagesFirst ? pages : []),
    ...pairs,
    ...(showTeams ? found.teams.map((t): SearchHit => ({ kind: "team", key: `team-${t.id}`, title: t.label, sub: `${t.matches.toLocaleString("en-GB")} matches`, href: `/teams/${t.id}`, marks: [teamIdentity(t.name)] })) : []),
    ...(showPeople ? people.hits.map((p): SearchHit => ({ kind: "player", key: `player-${p.slug}`, title: p.name, sub: [p.team, p.gender === "female" ? "Women" : null, p.role].filter(Boolean).join(" · "), href: `/players/${p.slug}`, photo: p.photo, team: p.team })) : []),
    ...matches,
    ...(pagesFirst ? [] : pages),
  ];
  const strict = hits.some((h) => h.kind === "pair" || h.kind === "match") || next.length > 0 || (found.teams.length > 0 && !found.loose) || exact;
  return { hits, loose: hits.length > 0 && !strict };
}
export const searchSite = cached("searchSite", loadSearch);
