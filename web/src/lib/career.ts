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
 *
 * Cricsheet does not have every match, so withFullRecord lays the career
 * record on Wikipedia over a format's row where that record covers more
 * matches and contradicts nothing (pipeline/records.py). Where each source has
 * matches the other lacks, the figures laid over are only those higher than
 * ours. The infobox gives no
 * innings, balls faced, strike rate or boundaries, so those stay ours and are
 * named in `partial`: they cover only the matches we have ball by ball. So is
 * a whole discipline that an infobox leaves out.
 */
import type { CareerRow, CareerYearRow } from "./contract/db";
import { formatKey, type CareerRecord, type Fmt, type Gender, type RecordFigures } from "./contract/pipeline";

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

export type CareerField = keyof CareerRow;

/** A career_stats row, with the fuller record from Wikipedia laid over it where there is one. */
export type FullCareerRow = CareerRow & {
  /** Our own row as it was; null when we keep no record of the format. Undefined when nothing was laid over it. */
  own?: CareerRow | null;
  /** Figures that cover only the matches we have ball by ball, not the whole career. */
  partial?: ReadonlySet<CareerField>;
  /** Runs conceded over the whole career, as near as Wikipedia's rounded average gives them; null when it has none. */
  conceded?: number | null;
};

/** The formats' statuses whose Wikipedia figures are shown as the career record. */
export const isShown = (r: RecordFigures | undefined): r is RecordFigures & { status: "fuller" | "only" | "mixed" } =>
  r?.status === "fuller" || r?.status === "only" || r?.status === "mixed";

const BAT: CareerField[] = ["runs", "hundreds", "fifties", "highest", "batAvg", "outs"];
const BOWL: CareerField[] = ["wickets", "bowlBalls", "bowlAvg", "bowlSr", "bowlEcon", "best", "fiveWkts"];
const BAT_OWN: CareerField[] = ["batInnings", "notOuts", "balls", "batSr", "fours", "sixes"];
const BOWL_OWN: CareerField[] = ["bowlInnings", "maidens", "runsConceded", "fourWkts"];

const EMPTY = (fk: CareerRow["formatKey"], format: Fmt): CareerRow => ({
  formatKey: fk, format, matches: null, batInnings: null, notOuts: null, runs: null, balls: null, outs: null, highest: null, highestNotOut: null,
  hundreds: null, fifties: null, fours: null, sixes: null, batAvg: null, batSr: null, bowlInnings: null, bowlBalls: null, runsConceded: null,
  wickets: null, maidens: null, bowlAvg: null, bowlEcon: null, bowlSr: null, best: null, fourWkts: null, fiveWkts: null, strengths: 0, weaknesses: 0,
});

const round2 = (v: number) => Math.round(100 * v) / 100;

/**
 * The runs conceded behind a bowling average with two decimals. Articles
 * round it or cut it off, so it stands for anything from 0.005 below to 0.01
 * above: often one whole number, and otherwise close enough for a rate with
 * two decimals, whose last digit can then be one out.
 */
function concededFrom(wickets: number, average: number): { runs: number; exact: boolean } {
  const low = Math.ceil((average - 0.005) * wickets - 1e-6);
  const high = Math.ceil((average + 0.01) * wickets - 1e-6) - 1;
  return low === high ? { runs: low, exact: true } : { runs: average * wickets, exact: false };
}

function overlay(own: CareerRow | null, r: RecordFigures, base: CareerRow, lay: Record<Discipline, boolean> = { batting: true, bowling: true }): FullCareerRow {
  const row: FullCareerRow = { ...base, own, matches: r.matches };
  const partial = new Set<CareerField>();
  /** Wikipedia's figure, or ours marked as partial where the infobox has none. */
  const put = <K extends CareerField>(key: K, value: CareerRow[K] | null) => {
    if (value === null) partial.add(key);
    else (row as CareerRow)[key] = value;
  };
  if (!lay.batting) {
    // Ours stands.
  } else if (r.runs !== null) {
    put("runs", r.runs);
    put("hundreds", r.hundreds);
    put("fifties", r.fifties);
    if (r.highest === null) partial.add("highest");
    else [row.highest, row.highestNotOut] = [r.highest, r.highestNotOut];
    // Average and dismissals go together: both the career's, or neither. Rounded here, because some articles cut the average off.
    // An average of 0 can be a dismissal for 0 or an article's way to write none, so it is not shown.
    row.batAvg = r.outs ? round2(r.runs / r.outs) : r.runs > 0 ? r.batAvg : null;
    row.outs = r.batAvg === null && r.runs === 0 ? base.outs : r.outs;
    for (const k of BAT_OWN) partial.add(k);
  } else if (hasRecord(base, "batting")) {
    for (const k of [...BAT, ...BAT_OWN]) partial.add(k);
    // Runs are ours, but Wikipedia knows of a hundred or a higher score in a match we lack.
    const raise = <K extends "hundreds" | "fifties">(key: K) => {
      if (r[key] === null) return;
      row[key] = r[key];
      partial.delete(key);
    };
    raise("hundreds");
    raise("fifties");
    if (r.highest !== null) {
      [row.highest, row.highestNotOut] = [r.highest, r.highestNotOut];
      partial.delete("highest");
    }
  }
  if (!lay.bowling) {
    // Ours stands.
  } else if (r.wickets !== null && r.balls !== null) {
    row.wickets = r.wickets;
    row.bowlBalls = r.balls;
    put("fiveWkts", r.fiveWickets);
    if (r.bestWickets !== null && r.bestRuns !== null) row.best = { wickets: r.bestWickets, runs: r.bestRuns };
    else if (r.wickets > 0) partial.add("best");
    row.bowlAvg = r.wickets > 0 ? r.bowlAvg : null;
    row.bowlSr = r.wickets > 0 ? Math.round((10 * r.balls) / r.wickets) / 10 : null;
    for (const k of BOWL_OWN) partial.add(k);
    const conceded = r.bowlAvg !== null && r.wickets > 0 ? concededFrom(r.wickets, r.bowlAvg) : null;
    row.conceded = r.balls === 0 ? 0 : (conceded?.runs ?? null);
    if (conceded?.exact) {
      row.runsConceded = conceded.runs;
      partial.delete("runsConceded");
    }
    if (conceded && r.balls > 0) row.bowlEcon = round2((6 * conceded.runs) / r.balls);
    else partial.add("bowlEcon");
  } else if (hasRecord(base, "bowling")) {
    for (const k of [...BOWL, ...BOWL_OWN]) partial.add(k);
    if (r.fiveWickets !== null) {
      row.fiveWkts = r.fiveWickets;
      partial.delete("fiveWkts");
    }
    if (r.bestWickets !== null && r.bestRuns !== null) {
      row.best = { wickets: r.bestWickets, runs: r.bestRuns };
      partial.delete("best");
    }
  }
  row.partial = partial;
  return row;
}

/**
 * An article that agrees with ours can still know more: we keep no batting or
 * bowling record of a format with only a few balls, so a career added up would
 * lose those runs and wickets. Its figures fill that gap.
 */
function filled(own: CareerRow, r: RecordFigures): FullCareerRow {
  const lay = { batting: !hasRecord(own, "batting") && r.runs !== null, bowling: !hasRecord(own, "bowling") && r.wickets !== null && Boolean(r.balls) };
  return lay.batting || lay.bowling ? overlay(own, r, own, lay) : own;
}

/**
 * The career rows with the fuller record laid over them. A format we keep no
 * record of is added when Wikipedia has one, so a career is complete even
 * where the ball-by-ball data starts late.
 */
export function withFullRecord(careers: CareerRow[], record: CareerRecord | null | undefined, gender: Gender): FullCareerRow[] {
  if (!record) return careers;
  const out: FullCareerRow[] = [];
  for (const format of FORMATS) {
    const own = careers.find((c) => c.format === format) ?? null;
    const r = record.formats[format];
    if (isShown(r)) out.push(overlay(own, r, own ?? EMPTY(formatKey(format, gender), format)));
    else if (own) out.push(r?.status === "agrees" ? filled(own, r) : own);
  }
  return out;
}

/** Where a career's figures come from, for the note under them. */
export type CareerCover = {
  /** Formats shown from the fuller record, with the matches we have ball by ball. */
  full: { format: Fmt; matches: number; held: number }[];
  /** Formats where each source has matches the other lacks, so the higher figures are shown. */
  mixed: { format: Fmt; matches: number; held: number; theirs: number }[];
  /** Formats where the two sources disagree, so ours is shown. */
  disagree: { format: Fmt; matches: [ours: number, theirs: number]; figures: string[] }[];
  /** Formats where both give the same figures. */
  agree: Fmt[];
  /** Formats whose article is not up to date yet. */
  behind: Fmt[];
};

export function careerCover(careers: CareerRow[], record: CareerRecord | null | undefined): CareerCover {
  const out: CareerCover = { full: [], mixed: [], disagree: [], agree: [], behind: [] };
  for (const format of FORMATS) {
    const r = record?.formats[format];
    if (!r) continue;
    const held = careers.find((c) => c.format === format)?.matches ?? 0;
    if (r.status === "mixed") out.mixed.push({ format, matches: r.matches ?? 0, held, theirs: r.theirs?.matches ?? 0 });
    else if (isShown(r)) out.full.push({ format, matches: r.matches ?? 0, held });
    else if (r.status === "agrees") out.agree.push(format);
    else if (r.status === "behind") out.behind.push(format);
    else if (r.status === "differs" || r.status === "conflict") out.disagree.push({ format, matches: [held, r.matches ?? 0], figures: r.differs ?? [] });
  }
  return out;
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

/**
 * One figure added up over formats. A format whose figure is partial counts
 * with what we have; the field is then added to `partial`.
 */
function adder<T extends string>(rows: FullCareerRow[], partial: Set<T>) {
  return (field: T, of: CareerField, ownOf?: CareerField): number | null => {
    const covers = (c: FullCareerRow) => !c.partial?.has(of);
    const known = rows.filter((c) => covers(c) || c[ownOf ?? of] !== null);
    if (rows.some((c) => !covers(c))) partial.add(field);
    return sum(known.map((c) => c[ownOf ?? of] as number | null));
  };
}

export type BattingTotal = {
  /** Figures that cover only the matches we have ball by ball. */
  partial: ReadonlySet<string>;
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
export function battingTotal(careers: FullCareerRow[]): BattingTotal | null {
  const rows = careers.filter((c) => hasRecord(c, "batting"));
  if (!rows.length) return null;
  const partial = new Set<string>();
  const add = adder(rows, partial);
  const runs = add("runs", "runs");
  const outs = add("outs", "outs");
  const only = rows.length === 1 ? rows[0] : null;
  const scores = rows.filter((c) => c.batInnings !== 0 && !(c.highest === null && c.partial?.has("highest")));
  if (rows.some((c) => c.partial?.has("highest"))) partial.add("highest");
  const highest = scores.length && scores.every((c) => c.highest !== null) ? Math.max(...scores.map((c) => c.highest!)) : null;
  // Strike rate needs balls faced, so it is runs and balls from the same matches: ours.
  const own = rows.flatMap((c) => (c.own === undefined ? [c] : c.own && c.own.balls !== null ? [c.own] : []));
  if (rows.some((c) => c.partial?.has("batSr"))) partial.add("strikeRate");
  if (rows.some((c) => c.partial?.has("batAvg"))) partial.add("average");
  return {
    partial,
    formats: rows.map((c) => c.format),
    matches: add("matches", "matches"),
    innings: add("innings", "batInnings"),
    notOuts: add("notOuts", "notOuts"),
    runs,
    balls: add("balls", "balls"),
    outs,
    highest,
    // The same score made both out and not out counts as not out, as the pipeline does within a format.
    highestNotOut: highest !== null && scores.some((c) => c.highest === highest && c.highestNotOut === true),
    average: only?.batAvg ?? rate(runs, outs),
    strikeRate: only?.batSr ?? rate(sum(own.map((c) => c.runs)), sum(own.map((c) => c.balls)), 100),
    hundreds: add("hundreds", "hundreds"),
    fifties: add("fifties", "fifties"),
    fours: add("fours", "fours"),
    sixes: add("sixes", "sixes"),
  };
}

export type BowlingTotal = {
  /** Figures that cover only the matches we have ball by ball. */
  partial: ReadonlySet<string>;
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
function bestFigures(rows: FullCareerRow[]): BowlingTotal["best"] {
  const took = rows.filter((c) => c.wickets !== 0 && !(c.best === null && c.partial?.has("best")));
  if (!took.length || took.some((c) => c.best === null)) return null;
  return took.map((c) => c.best!).reduce((a, b) => (b.wickets > a.wickets || (b.wickets === a.wickets && b.runs < a.runs) ? b : a));
}

/** Every format with a bowling record, added up; null when there is none. */
export function bowlingTotal(careers: FullCareerRow[]): BowlingTotal | null {
  const rows = careers.filter((c) => hasRecord(c, "bowling"));
  if (!rows.length) return null;
  const partial = new Set<string>();
  const add = adder(rows, partial);
  const balls = add("balls", "bowlBalls");
  const conceded = add("conceded", "runsConceded");
  const wickets = add("wickets", "wickets");
  const only = rows.length === 1 ? rows[0] : null;
  if (rows.some((c) => c.partial?.has("best"))) partial.add("best");
  if (only?.partial?.has("bowlEcon")) partial.add("economy");
  if (rows.some((c) => c.partial?.has("wickets"))) for (const f of ["average", "economy", "strikeRate"]) partial.add(f);
  // The whole career's runs conceded; an article does not give them for a format without a wicket.
  const whole = sum(rows.map((c) => (c.conceded !== undefined ? c.conceded : c.runsConceded)));
  let average = only?.bowlAvg ?? rate(whole, wickets);
  let economy = only?.bowlEcon ?? rate(whole, balls, 6);
  if (!only && whole === null) {
    // Then both rates come from our own matches, as the strike rate of a batter does.
    const own = rows.flatMap((c) => (c.own === undefined ? [c] : c.own && c.own.runsConceded !== null ? [c.own] : []));
    const runs = sum(own.map((c) => c.runsConceded));
    average = rate(runs, sum(own.map((c) => c.wickets)));
    economy = rate(runs, sum(own.map((c) => c.bowlBalls)), 6);
    partial.add("average").add("economy");
  }
  return {
    partial,
    formats: rows.map((c) => c.format),
    matches: add("matches", "matches"),
    innings: add("innings", "bowlInnings"),
    balls,
    maidens: add("maidens", "maidens"),
    conceded,
    wickets,
    best: bestFigures(rows),
    average,
    economy,
    strikeRate: only?.bowlSr ?? rate(balls, wickets),
    fourWkts: add("fourWkts", "fourWkts"),
    fiveWkts: add("fiveWkts", "fiveWkts"),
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
