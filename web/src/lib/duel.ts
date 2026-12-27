/**
 * One batter against one bowler: the arithmetic behind "face to face".
 *
 * Runs are off the bat and wickets are the bowler's (never a run-out), on both
 * sides of every comparison, so the pair is measured the same way as the
 * averages it is compared with.
 */
import type { Fmt } from "./contract/pipeline";

export type Tally = { innings: number; runs: number; balls: number; dots: number; fours: number; sixes: number; outs: number };
/** Runs, balls and wickets of everything a player did in a format, or of the whole format. */
export type Usual = Pick<Tally, "runs" | "balls" | "outs">;

export type DuelMeeting = {
  matchId: string;
  format: Fmt;
  inningsNo: number;
  date: string | null;
  venue: string | null;
  event: string | null;
  runs: number;
  balls: number;
  dots: number;
  fours: number;
  sixes: number;
  /** How the bowler got the batter out; "" when they did not. */
  out: string;
};

export type DuelFormat = {
  format: Fmt;
  tally: Tally;
  /** The batter against every bowler, the bowler against every batter, and everyone in the format. */
  batter: Usual;
  bowler: Usual;
  everyone: Usual;
};

/**
 * One batter against one bowler, formats in Test, ODI, T20I order and meetings
 * oldest first. A format can have totals and no meetings (lib/data/duels.ts).
 */
export type Duel = { formats: DuelFormat[]; meetings: DuelMeeting[] };

export const EMPTY: Tally = { innings: 0, runs: 0, balls: 0, dots: 0, fours: 0, sixes: 0, outs: 0 };

export function add(a: Tally, b: Tally): Tally {
  return {
    innings: a.innings + b.innings,
    runs: a.runs + b.runs,
    balls: a.balls + b.balls,
    dots: a.dots + b.dots,
    fours: a.fours + b.fours,
    sixes: a.sixes + b.sixes,
    outs: a.outs + b.outs,
  };
}

export function tallyOf(meetings: readonly Pick<DuelMeeting, "runs" | "balls" | "dots" | "fours" | "sixes" | "out">[]): Tally {
  return meetings.reduce<Tally>((t, m) => add(t, { innings: 1, runs: m.runs, balls: m.balls, dots: m.dots, fours: m.fours, sixes: m.sixes, outs: m.out ? 1 : 0 }), EMPTY);
}

export const total = (d: Duel): Tally => d.formats.reduce((t, f) => add(t, f.tally), EMPTY);

export const average = (t: Usual): number | null => (t.outs ? t.runs / t.outs : null);
export const strikeRate = (t: Usual): number | null => (t.balls ? (100 * t.runs) / t.balls : null);
export const dotPct = (t: Tally): number | null => (t.balls ? (100 * t.dots) / t.balls : null);

/** Below this many balls a pair has not met enough to say who is on top. */
export const MIN_BALLS = 60;
/** A player's own average counts fully only over many wickets; ten at the format's average steady a short career. */
const STEADY = 10;
/** Dismissals this far from what their records suggest give one side the edge... */
const EDGE = 1.25;
/** ...and it is on top when chance alone would open a gap that big less often than this. */
const RARE = 0.1;

const perWicket = (u: Usual, everyone: number) => (u.runs + STEADY * everyone) / (u.outs + STEADY);

/**
 * How many times the bowler should have got the batter out for the runs scored,
 * going by both records: a batter who averages well above the format, against a
 * bowler who averages well below it, meet somewhere in the middle.
 */
export function expectedOuts(d: Duel): number {
  let outs = 0;
  for (const f of d.formats) {
    const everyone = average(f.everyone);
    if (!everyone) continue;
    outs += (f.tally.runs * everyone) / (perWicket(f.batter, everyone) * perWicket(f.bowler, everyone));
  }
  return outs;
}

/**
 * How often chance alone would put the dismissals this far from the expected
 * number, or further, on the same side: the tail of a Poisson count.
 */
export function byChance(expected: number, outs: number): number {
  const upTo = outs < expected ? outs : outs - 1;
  let term = Math.exp(-expected);
  let sum = 0;
  for (let n = 0; n <= upTo; n++) {
    sum += term;
    term *= expected / (n + 1);
  }
  return outs < expected ? sum : 1 - sum;
}

/** `clear` when the gap is unlikely to be luck; without it, the side only has the edge so far. */
export type Verdict = { kind: "batter" | "bowler" | "even" | "few"; clear: boolean; expected: number };

/** What has happened between the two, not a forecast: whoever was ahead in a pair's first meetings has done no better in the later ones. */
export function verdict(d: Duel): Verdict {
  const t = total(d);
  const expected = expectedOuts(d);
  if (t.balls < MIN_BALLS) return { kind: "few", clear: false, expected };
  const ahead = t.outs < expected ? "batter" : "bowler";
  if (byChance(expected, t.outs) < RARE) return { kind: ahead, clear: true, expected };
  // Half a wicket on both sides keeps a pair without a dismissal from an infinite lead.
  const lead = (expected + 0.5) / (t.outs + 0.5);
  return { kind: lead >= EDGE || lead <= 1 / EDGE ? ahead : "even", clear: false, expected };
}

/** The meeting with the most runs, the fewer balls first on a tie. */
export function best(meetings: readonly DuelMeeting[]): DuelMeeting | null {
  return meetings.reduce<DuelMeeting | null>((b, m) => (!b || m.runs > b.runs || (m.runs === b.runs && m.balls < b.balls) ? m : b), null);
}

/** "bowled 2, caught 3", the commonest first. */
export function howOut(meetings: readonly DuelMeeting[]): { how: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const m of meetings) if (m.out) counts.set(m.out, (counts.get(m.out) ?? 0) + 1);
  return [...counts].map(([how, count]) => ({ how, count })).sort((a, b) => b.count - a.count || a.how.localeCompare(b.how));
}
