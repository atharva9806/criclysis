/**
 * The search box in the header: what was typed, read as teams, a pair of teams,
 * matches and pages of the site. Players are looked up by lib/data/players.ts.
 */
import type { PlayerPhoto } from "@/lib/contract/pipeline";
import type { Fmt, Gender } from "@/lib/contract/pipeline";
import { FORMAT_LABEL } from "@/lib/format";
import type { TeamIdentity } from "@/lib/teams/colors";
import { distance, allowed, wordsOf } from "@/lib/fuzzy";

export type HitKind = "player" | "team" | "pair" | "match" | "page";
export type SearchHit = {
  kind: HitKind;
  /** Unique among the hits. */
  key: string;
  title: string;
  sub: string;
  href: string;
  /** Whose flag to show; two for a match or a pair. Without the flag's address: whoever draws it asks for that (HitRow). */
  marks?: TeamIdentity[];
  /** A player's team, for the initials shown without a photo. */
  team?: string | null;
  photo?: PlayerPhoto | null;
};
export type SearchAnswer = { hits: SearchHit[]; /** Only near spellings were found. */ loose: boolean };

export const HIT_LABEL: Record<HitKind, string> = { player: "Players", team: "Teams", pair: "Head to head", match: "Matches", page: "Pages" };

const STOP = new Set(["v", "vs", "versus", "against", "and", "the", "in", "at", "of", "match", "matches", "cricket", "team", "teams", "player", "players", "between"]);
const FORMATS: Record<string, Fmt> = { test: "test", tests: "test", odi: "odi", odis: "odi", t20: "t20i", t20s: "t20i", t20i: "t20i", t20is: "t20i" };
const WOMEN = new Set(["women", "womens", "woman", "ladies", "female"]);
const MEN = new Set(["men", "mens", "male"]);

/** Grounds people know by their letters. */
const ALIAS: Record<string, string[]> = { mcg: ["melbourne", "cricket", "ground"], scg: ["sydney", "cricket", "ground"], waca: ["perth", "association"], gabba: ["woolloongabba"] };

export type Query = { words: string[]; gender?: Gender; format?: Fmt; year?: number };

/** The words that name something, with the format, the year and men or women taken out. */
export function readQuery(q: string): Query {
  const out: Query = { words: [] };
  for (const w of wordsOf(q).slice(0, 10)) {
    if (WOMEN.has(w)) out.gender = "female";
    else if (MEN.has(w)) out.gender = "male";
    else if (FORMATS[w]) out.format = FORMATS[w];
    else if (/^(19|20)\d\d$/.test(w)) out.year = Number(w);
    else if (!STOP.has(w)) out.words.push(...(ALIAS[w] ?? [w]));
  }
  return out;
}

export type TeamName = { id: string; name: string; label: string; gender: Gender; matches: number; code: string };

/** Teams named in full or by their code ("ind", "nz"), and the words left over. */
export function teamsNamed(words: readonly string[], teams: readonly TeamName[]): { names: string[]; rest: string[] } {
  const known = new Map<string, string>();
  for (const t of [...teams].sort((a, b) => a.matches - b.matches)) {
    known.set(t.code.toLowerCase(), t.name);
    known.set(wordsOf(t.name).join(" "), t.name);
  }
  const names: string[] = [];
  const rest: string[] = [];
  for (let i = 0; i < words.length; ) {
    let n = Math.min(4, words.length - i);
    while (n > 0 && !known.has(words.slice(i, i + n).join(" "))) n--;
    if (n) {
      const name = known.get(words.slice(i, i + n).join(" "))!;
      if (!names.includes(name)) names.push(name);
      i += n;
    } else rest.push(words[i++]);
  }
  return { names, rest };
}

/** Teams whose name starts with what was typed, the busiest first; with a slip of the finger forgiven when nothing else fits. */
export function matchTeams(q: Query, teams: readonly TeamName[], limit: number): { teams: TeamName[]; loose: boolean } {
  if (!q.words.length) return { teams: [], loose: false };
  const mine = teams.filter((t) => !q.gender || t.gender === q.gender);
  const byMatches = (rows: TeamName[]) => rows.sort((a, b) => b.matches - a.matches).slice(0, limit);
  const starts = mine.filter((t) => {
    const name = wordsOf(t.name);
    return (q.words.length === 1 && t.code.toLowerCase() === q.words[0]) || q.words.every((w) => name.some((n) => n.startsWith(w)));
  });
  if (starts.length) return { teams: byMatches(starts), loose: false };
  const near = mine.filter((t) => {
    const name = wordsOf(t.name);
    return q.words.length === name.length && q.words.every((w, i) => allowed(w) > 0 && distance(w, name[i], allowed(w)) <= allowed(w));
  });
  return { teams: byMatches(near), loose: near.length > 0 };
}

/** The match list, filtered as the search asked: "Every India match in 2024". */
export function matchList(q: Query, team: TeamName | null): Page | null {
  if (!team && !q.year && !q.format) return null;
  const women = (team?.gender ?? q.gender) === "female";
  const word = q.format ? FORMAT_LABEL[q.format] : "match";
  const params = new URLSearchParams({ ...(women ? { gender: "women" } : {}), ...(q.format ? { format: q.format } : {}), ...(team ? { team: team.id } : {}), ...(q.year ? { year: String(q.year) } : {}) });
  return { title: `Every ${women && !team ? "women's " : ""}${team ? `${team.label} ` : ""}${word}${q.year ? ` in ${q.year}` : ""}`, sub: "The full list, newest first", href: `/matches?${params}`, words: "" };
}

type Page = { title: string; sub: string; href: string; words: string };
const PAGES: Page[] = [
  { title: "Get a player out", sub: "Strategy: a plan against one batter", href: "/strategy?mode=out", words: "get out dismiss wicket plan strategy batter weakness bowl" },
  { title: "Face a bowler", sub: "Strategy: a plan for the batting side", href: "/strategy?mode=face", words: "face bowler plan strategy tackle score batting" },
  { title: "Beat a team", sub: "Strategy: a dossier on a whole side", href: "/strategy?mode=beat", words: "beat dossier plan strategy tackle side opponent" },
  { title: "Plan for a match", sub: "Strategy: two sides against each other", href: "/strategy?mode=team", words: "plan strategy fixture phase battle" },
  { title: "Plan for a player", sub: "Strategy: where a player is strong and weak", href: "/strategy?mode=player", words: "plan strategy strengths weaknesses scouting" },
  { title: "Compare two players", sub: "Careers side by side, and face to face", href: "/compare", words: "compare comparison head to face side" },
  { title: "Replays", sub: "Real matches, ball by ball", href: "/live", words: "live replays replay score win probability ball" },
  { title: "Every match", sub: "All results, by team, format and year", href: "/matches", words: "every results result fixtures scorecards" },
  { title: "All players", sub: "Career records and rankings", href: "/players", words: "all list ranking rankings most runs wickets average records" },
  { title: "All teams", sub: "Records, head to head and honours", href: "/teams", words: "all list ranking countries nations" },
  { title: "Method", sub: "Where the data comes from and how it is worked out", href: "/method", words: "method data source sources how licence percentiles" },
  { title: "Fact check", sub: "What the last check of the figures found", href: "/fact-check", words: "fact check errors accuracy quality wrong" },
];

/** "beat a team": the text is the name of a page, or the start of one, so the page goes before players and matches. */
export const namesPage = (q: string): boolean => {
  const typed = wordsOf(q).join(" ");
  return typed.length > 3 && PAGES.some((p) => wordsOf(p.title).join(" ").startsWith(typed));
};

/** Pages of the site whose title or subject has every typed word. */
export function matchPages(q: string, limit: number): Page[] {
  const words = wordsOf(q).filter((w) => w.length > 1);
  if (!words.length) return [];
  return PAGES.filter((p) => {
    const all = [...wordsOf(p.title), ...p.words.split(" ")];
    return words.every((w) => all.some((x) => x.startsWith(w)));
  }).slice(0, limit);
}
