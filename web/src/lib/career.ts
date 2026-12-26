/**
 * A player's overall career: career_stats rows (one per format) added up.
 *
 * Combined rates come from the summed counts, never from averaging the
 * formats' averages. For a single format the pipeline's own rounded rate is
 * used, so it reads the same as everywhere else on the site. A field that is unknown (null) in any summed format is
 * unknown in the total too, so a total is never quietly too low.
 *
 * The pipeline keeps a batting or bowling record for a format only above a
 * minimum (pipeline/metrics/player.py, has_batting and has_bowling), so a
 * format without one is "too few balls to keep", not zero. Such a format is
 * left out of the total, and `formats` names the ones that are in it.
 */
import type { CareerRow, CareerYearRow } from "./contract/db";
import type { Fmt } from "./contract/pipeline";

export type Discipline = "batting" | "bowling";

/** has_batting: balls faced in a format. */
export const MIN_BALLS_FACED = 60;
/** has_bowling: balls bowled in a format, or this many wickets however few balls they took. */
export const MIN_BALLS_BOWLED = 240;
export const MIN_WICKETS = 5;

export const FORMATS: readonly Fmt[] = ["test", "odi", "t20i"];
const FORMAT_PLURAL: Record<Fmt, string> = { test: "Tests", odi: "ODIs", t20i: "T20Is" };

/** "Tests, ODIs and T20Is", "ODIs". */
export function formatList(formats: readonly Fmt[]): string {
  const names = formats.map((f) => FORMAT_PLURAL[f]);
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The sum, or null when any value is unknown (or there is nothing to add). */
function sum(values: (number | null)[]): number | null {
  if (!values.length) return null;
  let total = 0;
  for (const v of values) {
    if (v === null) return null;
    total += v;
  }
  return total;
}

/** scale * a / b; null when either count is unknown or the denominator is 0. */
function rate(a: number | null, b: number | null, scale = 1): number | null {
  return a === null || b === null || b <= 0 ? null : (scale * a) / b;
}

export function hasRecord(c: CareerRow, d: Discipline): boolean {
  const counts = d === "batting" ? [c.batInnings, c.runs, c.balls] : [c.bowlInnings, c.bowlBalls, c.wickets];
  return counts.some((v) => v !== null);
}

export type BattingTotal = {
  formats: Fmt[];
  matches: number | null;
  innings: number | null;
  notOuts: number | null;
  runs: number | null;
  balls: number | null;
  outs: number | null;
  highest: number | null;
  highestNotOut: boolean;
  average: number | null;
  strikeRate: number | null;
  hundreds: number | null;
  fifties: number | null;
  fours: number | null;
  sixes: number | null;
};

/** Every format with a batting record, added up; null when there is none. */
export function battingTotal(careers: CareerRow[]): BattingTotal | null {
  const rows = careers.filter((c) => hasRecord(c, "batting"));
  if (!rows.length) return null;
  const add = (f: (c: CareerRow) => number | null) => sum(rows.map(f));
  const runs = add((c) => c.runs);
  const balls = add((c) => c.balls);
  const outs = add((c) => c.outs);
  const only = rows.length === 1 ? rows[0] : null;
  const scores = rows.filter((c) => c.batInnings !== 0);
  const highest = scores.length && scores.every((c) => c.highest !== null) ? Math.max(...scores.map((c) => c.highest!)) : null;
  return {
    formats: rows.map((c) => c.format),
    matches: add((c) => c.matches),
    innings: add((c) => c.batInnings),
    notOuts: add((c) => c.notOuts),
    runs,
    balls,
    outs,
    highest,
    // The same score made both out and not out counts as not out, as the pipeline does within a format.
    highestNotOut: highest !== null && scores.some((c) => c.highest === highest && c.highestNotOut === true),
    average: only?.batAvg ?? rate(runs, outs),
    strikeRate: only?.batSr ?? rate(runs, balls, 100),
    hundreds: add((c) => c.hundreds),
    fifties: add((c) => c.fifties),
    fours: add((c) => c.fours),
    sixes: add((c) => c.sixes),
  };
}

export type BowlingTotal = {
  formats: Fmt[];
  matches: number | null;
  innings: number | null;
  balls: number | null;
  maidens: number | null;
  conceded: number | null;
  wickets: number | null;
  best: { wickets: number; runs: number } | null;
  average: number | null;
  economy: number | null;
  strikeRate: number | null;
  fourWkts: number | null;
  fiveWkts: number | null;
};

/** Most wickets, then fewest runs; null when no wicket was taken or a wicket-taking format has no figures. */
function bestFigures(rows: CareerRow[]): BowlingTotal["best"] {
  const took = rows.filter((c) => c.wickets !== 0);
  if (!took.length || took.some((c) => c.best === null)) return null;
  return took.map((c) => c.best!).reduce((a, b) => (b.wickets > a.wickets || (b.wickets === a.wickets && b.runs < a.runs) ? b : a));
}

/** Every format with a bowling record, added up; null when there is none. */
export function bowlingTotal(careers: CareerRow[]): BowlingTotal | null {
  const rows = careers.filter((c) => hasRecord(c, "bowling"));
  if (!rows.length) return null;
  const add = (f: (c: CareerRow) => number | null) => sum(rows.map(f));
  const balls = add((c) => c.bowlBalls);
  const conceded = add((c) => c.runsConceded);
  const wickets = add((c) => c.wickets);
  const only = rows.length === 1 ? rows[0] : null;
  return {
    formats: rows.map((c) => c.format),
    matches: add((c) => c.matches),
    innings: add((c) => c.bowlInnings),
    balls,
    maidens: add((c) => c.maidens),
    conceded,
    wickets,
    best: bestFigures(rows),
    average: only?.bowlAvg ?? rate(conceded, wickets),
    economy: only?.bowlEcon ?? rate(conceded, balls, 6),
    strikeRate: only?.bowlSr ?? rate(balls, wickets),
    fourWkts: add((c) => c.fourWkts),
    fiveWkts: add((c) => c.fiveWkts),
  };
}

/** Matches played across every format, with or without a batting or bowling record in it. */
export function matchesTotal(careers: CareerRow[]): number | null {
  return sum(careers.map((c) => c.matches));
}

export function isAllRounder(role: string | null): boolean {
  return /all.?rounder/i.test(role ?? "");
}

/**
 * The discipline to lead with: the only one with a record, otherwise the
 * player's role ("Bowler", "Bowling all-rounder"), otherwise the one with
 * more balls. Null when there is no record at all.
 */
export function leadDiscipline(role: string | null, careers: CareerRow[]): Discipline | null {
  const bat = battingTotal(careers);
  const bowl = bowlingTotal(careers);
  if (!bat || !bowl) return bat ? "batting" : bowl ? "bowling" : null;
  if (role) return /^bowl/i.test(role) ? "bowling" : "batting";
  return (bowl.balls ?? 0) > (bat.balls ?? 0) ? "bowling" : "batting";
}

/** One calendar year: runs or wickets per format, with the innings behind them. */
export type CareerYear = { year: number; total: number } & Record<Fmt, number | null> & Record<`${Fmt}Innings`, number | null>;

export type CareerYears = {
  years: CareerYear[];
  /** The formats with anything to draw, in Test, ODI, T20I order. */
  formats: Fmt[];
  /** Runs or wickets over every year, to set against the career total. */
  sum: number;
};

/** Runs (or wickets) per year and format. Years without a record in between are kept, empty, so a gap looks like a gap. */
export function careerYears(rows: CareerYearRow[], d: Discipline): CareerYears {
  const of = (r: CareerYearRow) => (d === "batting" ? { value: r.runs, innings: r.batInnings } : { value: r.wickets, innings: r.bowlInnings });
  const known = rows.filter((r) => of(r).value !== null);
  if (!known.length) return { years: [], formats: [], sum: 0 };
  const first = Math.min(...known.map((r) => r.year));
  const last = Math.max(...known.map((r) => r.year));
  const years: CareerYear[] = Array.from({ length: last - first + 1 }, (_, i) => ({
    year: first + i, total: 0, test: null, odi: null, t20i: null, testInnings: null, odiInnings: null, t20iInnings: null,
  }));
  for (const r of known) {
    const { value, innings } = of(r);
    const y = years[r.year - first];
    y[r.format] = value;
    y[`${r.format}Innings`] = innings;
    y.total += value!;
  }
  return { years, formats: FORMATS.filter((f) => known.some((r) => r.format === f)), sum: years.reduce((s, y) => s + y.total, 0) };
}
