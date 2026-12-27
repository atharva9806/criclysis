/** Two players set against each other: which figures to compare, who leads on each, and the same situations side by side. */
import { battingTotal, bowlingTotal, matchesTotal, type Discipline, type FullCareerRow } from "./career";
import type { PlayerBreakdown } from "./contract/db";
import type { Fmt } from "./contract/pipeline";
import { DASH, int, num } from "./format";
import { batRates, bowlRates } from "./metrics";
import type { TermKey } from "./glossary";

/** "a" or "b", whoever is ahead; null when level, unknown, or a figure that is not a contest. */
export type Lead = "a" | "b" | null;
export type Figure = { value: number | null; text: string };
/** `few`: too small a sample on one side to say who leads. */
export type Measure = { key: string; label: string; term?: TermKey; a: Figure; b: Figure; lead: Lead; few: boolean };

/** Marks a figure that covers only the matches with ball-by-ball data, as on the profiles. */
export const DAGGER = "\u2020";
const NONE: Figure = { value: null, text: DASH };

type Better = "more" | "less" | null;

function leader(a: number | null, b: number | null, better: Better, digits = 0): Lead {
  if (a === null || b === null || !better) return null;
  // Level at the figures shown is level.
  const [x, y] = [Number(a.toFixed(digits)), Number(b.toFixed(digits))];
  if (x === y) return null;
  return x > y === (better === "more") ? "a" : "b";
}

/** `enough` is the sample a rate needs before it can lead: an average from one wicket is not a better average. */
type Spec<T> = { key: string; label: string; term?: TermKey; better: Better; digits?: number; of: (t: T) => number | null; text?: (t: T) => string; enough?: (t: T) => boolean };

/** Dismissals or wickets behind an average, and balls behind a strike or economy rate. */
export const MIN_OUTS = 10;
export const MIN_RATE_BALLS = 300;
const enoughOf = (n: number | null, min: number) => n === null || n >= min;

function compare<T extends { partial: ReadonlySet<string> }>(specs: Spec<T>[], a: T | null, b: T | null): Measure[] {
  const figure = (t: T | null, s: Spec<T>): Figure => {
    const value = t && s.of(t);
    if (value === null || value === undefined) return NONE;
    return { value, text: `${s.text ? s.text(t!) : s.digits ? num(value, s.digits) : int(value)}${t!.partial.has(s.key) ? DAGGER : ""}` };
  };
  return specs
    .map((s) => {
      const [x, y] = [figure(a, s), figure(b, s)];
      const both = x.value !== null && y.value !== null && s.better !== null;
      const few = both && s.enough !== undefined && !(s.enough(a!) && s.enough(b!));
      // A figure from only some of a player's matches is no contest with a whole career.
      const partial = both && (a!.partial.has(s.key) || b!.partial.has(s.key));
      return { key: s.key, label: s.label, term: s.term, a: x, b: y, lead: few || partial ? null : leader(x.value, y.value, s.better, s.digits), few: few && !partial };
    })
    .filter((m) => m.a.value !== null || m.b.value !== null);
}

const per = (n: number | null, d: number | null) => (n !== null && d ? n / d : null);
/** `matches` are all of them, so there is no such figure when the hundreds or wickets cover only some. */
const covers = (t: { partial: ReadonlySet<string> }, field: string) => !t.partial.has(field);

const BATTING: Spec<NonNullable<ReturnType<typeof battingTotal>>>[] = [
  { key: "matches", label: "Matches", better: null, of: (t) => t.matches },
  { key: "runs", label: "Runs", better: "more", of: (t) => t.runs },
  { key: "average", label: "Batting average", term: "battingAverage", better: "more", digits: 2, of: (t) => t.average, enough: (t) => enoughOf(t.outs, MIN_OUTS) },
  { key: "strikeRate", label: "Strike rate", term: "strikeRate", better: "more", digits: 2, of: (t) => t.strikeRate, enough: (t) => enoughOf(t.balls, MIN_RATE_BALLS) },
  { key: "hundreds", label: "Hundreds", better: "more", of: (t) => t.hundreds },
  { key: "fifties", label: "Fifties", better: "more", of: (t) => t.fifties },
  { key: "perHundred", label: "Matches per hundred", better: "less", digits: 1, of: (t) => (covers(t, "hundreds") ? per(t.matches, t.hundreds) : null) },
  // 100* beats 100.
  { key: "highest", label: "Highest score", better: "more", digits: 1, of: (t) => (t.highest === null ? null : t.highest + (t.highestNotOut ? 0.5 : 0)), text: (t) => `${t.highest}${t.highestNotOut ? "*" : ""}` },
  { key: "fours", label: "Fours", better: "more", of: (t) => t.fours },
  { key: "sixes", label: "Sixes", better: "more", of: (t) => t.sixes },
];

const BOWLING: Spec<NonNullable<ReturnType<typeof bowlingTotal>>>[] = [
  { key: "matches", label: "Matches", better: null, of: (t) => t.matches },
  { key: "wickets", label: "Wickets", better: "more", of: (t) => t.wickets },
  { key: "average", label: "Bowling average", term: "bowlingAverage", better: "less", digits: 2, of: (t) => t.average, enough: (t) => enoughOf(t.wickets, MIN_OUTS) },
  { key: "economy", label: "Economy rate", term: "economy", better: "less", digits: 2, of: (t) => t.economy, enough: (t) => enoughOf(t.balls, MIN_RATE_BALLS) },
  { key: "strikeRate", label: "Bowling strike rate", term: "bowlingStrikeRate", better: "less", digits: 1, of: (t) => t.strikeRate, enough: (t) => enoughOf(t.wickets, MIN_OUTS) },
  { key: "perMatch", label: "Wickets per match", better: "more", digits: 2, of: (t) => (covers(t, "wickets") ? per(t.wickets, t.matches) : null) },
  { key: "fiveWkts", label: "Five-wicket hauls", term: "fiveWickets", better: "more", of: (t) => t.fiveWkts },
  // More wickets first, then fewer runs.
  { key: "best", label: "Best figures", term: "bestFigures", better: "more", digits: 3, of: (t) => (t.best ? t.best.wickets - t.best.runs / 1000 : null), text: (t) => `${t.best!.wickets}/${t.best!.runs}` },
];

/**
 * The career figures of both players in these rows (one format, or several
 * added up), with who leads on each. Empty when neither has a record; a player
 * without one has dashes, so their side is never read as a zero.
 */
export function careerMeasures(a: FullCareerRow[], b: FullCareerRow[], d: Discipline): Measure[] {
  // Every match played, also those of a format without a record in this discipline.
  const all = <T extends { matches: number | null }>(t: T | null, rows: FullCareerRow[]) => t && { ...t, matches: matchesTotal(rows) };
  if (d === "batting") return compare(BATTING, all(battingTotal(a), a), all(battingTotal(b), b));
  return compare(BOWLING, all(bowlingTotal(a), a), all(bowlingTotal(b), b));
}

export function tally(measures: readonly Pick<Measure, "lead">[]): { a: number; b: number } {
  return { a: measures.filter((m) => m.lead === "a").length, b: measures.filter((m) => m.lead === "b").length };
}

export type SplitSide = { balls: number; runs: number; outs: number; average: number | null; rate: number | null };
/** `formats`: the ones both have enough balls in for this situation, which are the ones added up. */
export type SplitPair = { key: string; formats: Fmt[]; a: SplitSide; b: SplitSide };

type Split = PlayerBreakdown["splits"][number];

/** The formats both players have splits in, or just the one asked for. */
export function sharedFormats(a: PlayerBreakdown, b: PlayerBreakdown, d: Discipline, fmt?: Fmt): Fmt[] {
  if (fmt) return [fmt];
  const has = (p: PlayerBreakdown, f: Fmt) => p.splits.some((s) => s.discipline === d && s.format === f);
  return (["test", "odi", "t20i"] as const).filter((f) => has(a, f) && has(b, f));
}

/**
 * Both players in the same situations (`dimension`), for every situation both
 * have a record in; most balls between them first. A situation adds up only
 * the formats (of these) in which both have it, so that one player's Tests are
 * never set against the other's T20Is. The rate is the batting strike rate, or
 * the economy rate of a bowler.
 */
export function splitPairs(a: PlayerBreakdown, b: PlayerBreakdown, d: Discipline, dimension: string, formats: readonly Fmt[]): SplitPair[] {
  const sides = (p: PlayerBreakdown) => {
    const out = new Map<string, Split[]>();
    for (const s of p.splits) if (s.discipline === d && s.dimension === dimension && formats.includes(s.format)) out.set(s.subject, [...(out.get(s.subject) ?? []), s]);
    return out;
  };
  const side = (rows: Split[]): SplitSide => {
    const sum = (f: (s: Split) => number | null) => rows.reduce((n, s) => n + (f(s) ?? 0), 0);
    const counts = { balls: sum((s) => s.balls), runs: sum((s) => s.runs), dots: 0, fours: 0, sixes: 0 };
    const outs = sum((s) => (d === "batting" ? s.outs : s.wickets));
    const rates = d === "batting" ? batRates({ ...counts, outs }) : bowlRates({ ...counts, wickets: outs });
    return { balls: counts.balls, runs: counts.runs, outs, average: rates.average, rate: "economy" in rates ? rates.economy : rates.strikeRate };
  };
  const [x, y] = [sides(a), sides(b)];
  return [...x]
    .flatMap(([key, mine]) => {
      const theirs = y.get(key) ?? [];
      const both = formats.filter((f) => mine.some((s) => s.format === f) && theirs.some((s) => s.format === f));
      const of = (rows: Split[]) => side(rows.filter((s) => both.includes(s.format)));
      return both.length ? [{ key, formats: both, a: of(mine), b: of(theirs) }] : [];
    })
    .sort((p, q) => q.a.balls + q.b.balls - (p.a.balls + p.b.balls));
}

export type SharePair = { key: string; a: { count: number; pct: number }; b: { count: number; pct: number } };

/** How often each way of getting out came up, as a share of each player's dismissals; the commonest between them first. */
export function dismissalShares(a: PlayerBreakdown, b: PlayerBreakdown, formats: readonly Fmt[]): { rows: SharePair[]; totals: { a: number; b: number } } {
  const count = (p: PlayerBreakdown) => {
    const out = new Map<string, number>();
    for (const r of p.dismissals) if (r.kind === "how" && formats.includes(r.format)) out.set(r.subject, (out.get(r.subject) ?? 0) + r.count);
    return out;
  };
  const [x, y] = [count(a), count(b)];
  const total = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0);
  const totals = { a: total(x), b: total(y) };
  const share = (m: Map<string, number>, key: string, all: number) => ({ count: m.get(key) ?? 0, pct: all ? (100 * (m.get(key) ?? 0)) / all : 0 });
  const rows = [...new Set([...x.keys(), ...y.keys()])]
    .map((key) => ({ key, a: share(x, key, totals.a), b: share(y, key, totals.b) }))
    .sort((p, q) => q.a.pct + q.b.pct - (p.a.pct + p.b.pct) || p.key.localeCompare(q.key));
  return { rows, totals };
}

/** Whole years between two ISO dates. */
export function yearsBetween(from: string, to: string): number {
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return to.slice(5) < from.slice(5) ? years - 1 : years;
}
