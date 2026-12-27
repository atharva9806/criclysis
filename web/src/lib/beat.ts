/**
 * "How to beat this team": the records of a side's present players added up,
 * so that what holds for the whole side stands out from what holds for one.
 *
 * Players are never thrown into one pot: a side that sends its best batters
 * against spin would look good against spin. Each player is set against their
 * own record first, and only the differences are added up.
 */
import { byChance } from "@/lib/duel";
import { SWING, averageRows, faceRows, spread, addUp, tail, type SpellPart } from "@/lib/face";
import type { Tally } from "@/lib/getout";
import { decided } from "@/lib/format";
import type { Record5 } from "@/lib/contract/pipeline";

/** Luck alone would call something clear in fewer than this share of lists. */
const RARE = 0.1;
const MIN_BALLS = 300;
const MIN_OUTS = 15;
/** Percent away from the expected before the side counts as weak or strong; a whole side has more behind it than one player. */
const LEVEL = 7;
const LEVEL_RUNS = 4;

export type SideRow = Tally & {
  key: string;
  label: string;
  /** Dismissals (or wickets) to expect for the runs, going by each player's own record. */
  expected: number;
  average: number | null;
  expectedAverage: number | null;
  /** Percent: how far the average is from the expected. */
  change: number;
  luck: number;
  clear: boolean;
  few: boolean;
};

type Parts = Readonly<Record<string, Tally>>;

function toRows(sums: Map<string, Tally & { expected: number }>, label: (key: string) => string): SideRow[] {
  const isFew = (t: Tally & { expected: number }) => t.balls < MIN_BALLS || Math.max(t.outs, t.expected) < MIN_OUTS;
  const judged = Math.max(1, [...sums.values()].filter((t) => !isFew(t)).length);
  return [...sums]
    .map(([key, t]) => {
      const few = isFew(t);
      const luck = chance(t.expected, t.outs);
      return {
        key,
        label: label(key),
        ...t,
        average: t.outs ? t.runs / t.outs : null,
        expectedAverage: t.expected ? t.runs / t.expected : null,
        change: t.outs ? 100 * (t.expected / t.outs - 1) : 0,
        luck,
        clear: !few && luck < RARE / judged,
        few,
      };
    })
    .sort((a, b) => Number(a.few) - Number(b.few) || a.change - b.change);
}

/** A Poisson tail; for the large counts of a whole side its normal form. */
export const chance = (expected: number, outs: number): number => (expected <= 0 ? 1 : expected < 300 ? byChance(expected, outs) : tail((Math.abs(outs - expected) - 0.5) / Math.sqrt(expected)));

/** The side's batters against each kind of bowling or ground, the hardest for them first. */
export function battersAgainst(players: readonly (Parts | undefined)[], label: (key: string) => string): SideRow[] {
  const sums = new Map<string, Tally & { expected: number }>();
  for (const parts of players) {
    const mine = Object.entries(parts ?? {});
    const [runs, outs] = [mine.reduce((n, [, t]) => n + t.runs, 0), mine.reduce((n, [, t]) => n + t.outs, 0)];
    if (!runs || !outs) continue;
    for (const [key, t] of mine) add(sums, key, t, (t.runs * outs) / runs);
  }
  return toRows(sums, label);
}

function add(sums: Map<string, Tally & { expected: number }>, key: string, t: Tally, expected: number) {
  const s = sums.get(key) ?? { balls: 0, runs: 0, outs: 0, expected: 0 };
  sums.set(key, { balls: s.balls + t.balls, runs: s.runs + t.runs, outs: s.outs + t.outs, expected: s.expected + expected });
}

export type Bowler = { parts: readonly SpellPart[]; typical: Readonly<Record<string, Tally>> | undefined };

/** The side's bowlers against each hand or on each kind of ground, by what a wicket costs; the best for the batting side last. */
export function bowlersAgainst(bowlers: readonly Bowler[], label: (key: string) => string): SideRow[] {
  const sums = new Map<string, Tally & { expected: number }>();
  for (const b of bowlers) for (const r of averageRows(b.parts, b.typical)) add(sums, r.key, r, r.expected ? r.runs / r.expected : 0);
  return toRows(sums, label);
}

export type SidePhase = { key: string; label: string; balls: number; economy: number; expected: number; change: number; luck: number; clear: boolean; few: boolean };
/** Runs an over off the side's bowlers in each phase, beside what each bowler's own record would give. */
export function runsByPhase(bowlers: readonly Bowler[], order: readonly { key: string; label: string }[]): SidePhase[] {
  const sums = new Map<string, { balls: number; runs: number; expected: number; variance: number }>();
  for (const b of bowlers) {
    const perBall = spread(addUp(b.parts));
    for (const r of faceRows(b.parts, b.typical)) {
      const s = sums.get(r.key) ?? { balls: 0, runs: 0, expected: 0, variance: 0 };
      sums.set(r.key, { balls: s.balls + r.balls, runs: s.runs + r.runs, expected: s.expected + r.expected.runs, variance: s.variance + r.balls * perBall * SWING });
    }
  }
  const judged = Math.max(1, [...sums.values()].filter((s) => s.balls >= MIN_BALLS).length);
  return order.flatMap(({ key, label }) => {
    const s = sums.get(key);
    if (!s?.balls || !s.expected) return [];
    const few = s.balls < MIN_BALLS;
    const luck = s.variance > 0 ? tail(Math.abs(s.runs - s.expected) / Math.sqrt(s.variance)) : 1;
    return [{ key, label, balls: s.balls, economy: (6 * s.runs) / s.balls, expected: (6 * s.expected) / s.balls, change: 100 * (s.runs / s.expected - 1), luck, clear: !few && luck < RARE / judged, few }];
  });
}

export type Share = { count: number; all: number; expected: number };
/** How many of the wickets came one way, and how many similar players would have had that way, player by player. */
export function shareOf(players: readonly { how: Readonly<Record<string, number>>; typical: Readonly<Record<string, number>> | undefined }[], ways: readonly string[]): Share {
  const of = (how: Readonly<Record<string, number>>, keys?: readonly string[]) => Object.entries(how).reduce((n, [k, c]) => (!keys || keys.includes(k) ? n + c : n), 0);
  return players.reduce(
    (s, p) => {
      const [all, theirs] = [of(p.how), p.typical ? of(p.typical) : 0];
      return theirs ? { count: s.count + of(p.how, ways), all: s.all + all, expected: s.expected + (all * of(p.typical!, ways)) / theirs } : s;
    },
    { count: 0, all: 0, expected: 0 },
  );
}

export type Contrast = { good: { label: string; r: Record5 }; bad: { label: string; r: Record5 }; clear: boolean };
/**
 * Where the side wins least, against everywhere else in the same list: batting
 * first or second, one kind of ground or another. Null without a gap of 10
 * points, or 8 matches with a result on both sides.
 */
export function worstOf(rows: readonly { label: string; r: Record5 | null | undefined }[]): Contrast | null {
  const known = rows.flatMap(({ label, r }) => (r && decided(r) >= 8 && r.winPct !== null ? [{ label, r, p: r.won / decided(r), n: decided(r) }] : []));
  if (known.length < 2) return null;
  const [bad, good] = [[...known].sort((a, b) => a.p - b.p)[0], [...known].sort((a, b) => b.p - a.p)[0]];
  if (good.p - bad.p < 0.0999) return null;
  const pooled = (good.r.won + bad.r.won) / (good.n + bad.n);
  const z = (good.p - bad.p) / Math.sqrt(pooled * (1 - pooled) * (1 / good.n + 1 / bad.n) || 1);
  // The widest gap of a list: with two rows there is one pair, with three there are three.
  const pairs = (known.length * (known.length - 1)) / 2;
  return { good: { label: good.label, r: good.r }, bad: { label: bad.label, r: bad.r }, clear: 2 * tail(z) < RARE / pairs };
}

export const pickHard = (rows: readonly SideRow[]): SideRow | undefined => surest(rows.filter((r) => !r.few && r.average !== null && r.change <= -LEVEL));
export const pickEasy = (rows: readonly SideRow[]): SideRow | undefined => surest(rows.filter((r) => !r.few && r.average !== null && r.change >= LEVEL));
export const pickPhase = (rows: readonly SidePhase[], more: boolean): SidePhase | undefined => surest(rows.filter((r) => !r.few && (more ? r.change >= LEVEL_RUNS : r.change <= -LEVEL_RUNS)));
function surest<T extends { clear: boolean; luck: number }>(rows: T[]): T | undefined {
  return [...rows].sort((a, b) => Number(b.clear) - Number(a.clear) || a.luck - b.luck)[0];
}
