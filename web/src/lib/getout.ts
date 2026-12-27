/**
 * "How to get this batter out": every kind of ground, bowling and moment put
 * in order, from the hardest for the batter to the easiest, and a short plan
 * made from the clearest of them.
 *
 * Averages count only dismissals while facing, so each part can be set against
 * the batter's own average worked out the same way. A part with few
 * dismissals is pulled towards that average before it is ranked, and a gap is
 * called clear only when luck alone would seldom open it.
 */
import { byChance } from "@/lib/duel";

/** Balls, runs and dismissals of one part of a record. */
export type Tally = { balls: number; runs: number; outs: number };
export type Part = Tally & { key: string; label: string };

/** This many dismissals at the batter's own average steady a small sample. */
const STEADY = 5;
/** A part needs this much before it is ranked with the others. */
export const RANK_BALLS = 60;
export const RANK_OUTS = 5;
/** Percent away from the batter's usual before a part counts as hard or easy. */
const LEVEL = 10;
const RARE = 0.1;

export const average = (t: Tally): number | null => (t.outs ? t.runs / t.outs : null);
export const ballsPerOut = (t: Tally): number | null => (t.outs ? t.balls / t.outs : null);

export const sum = (parts: readonly Tally[]): Tally => parts.reduce((s, p) => ({ balls: s.balls + p.balls, runs: s.runs + p.runs, outs: s.outs + p.outs }), { balls: 0, runs: 0, outs: 0 });

export type Rung = Part & {
  average: number | null;
  ballsPerOut: number | null;
  /** Percent from the batter's usual, after steadying: -20 is a fifth worse for the batter. */
  change: number;
  level: "hard" | "even" | "easy";
  /** The gap is unlikely to be luck. */
  clear: boolean;
  /** Too small a sample to rank. */
  few: boolean;
  /** What batters of the same kind do here. */
  typical: Tally | null;
};

function level(change: number): Rung["level"] {
  return change <= -LEVEL ? "hard" : change >= LEVEL ? "easy" : "even";
}

/** The parts from the lowest average to the highest; those with too few balls or dismissals come last. */
export function ladder(parts: readonly Part[], usual: Tally, typical?: Readonly<Record<string, Tally>>): Rung[] {
  const own = average(usual);
  if (own === null) return [];
  return parts
    .filter((p) => p.balls > 0)
    .map((p) => {
      const steadied = (p.runs + STEADY * own) / (p.outs + STEADY);
      const change = 100 * (steadied / own - 1);
      const few = p.balls < RANK_BALLS || p.outs < RANK_OUTS;
      return { ...p, average: average(p), ballsPerOut: ballsPerOut(p), change, level: few ? "even" : level(change), clear: !few && byChance(p.runs / own, p.outs) < RARE, few, typical: typical?.[p.key] ?? null } satisfies Rung;
    })
    .sort((a, b) => Number(a.few) - Number(b.few) || a.change - b.change || b.balls - a.balls);
}

export type Moment = Part & {
  /** Dismissals per 100 balls: the chance of a wicket with each ball. */
  chance: number;
  /** The same for batters of the same kind. */
  typical: number | null;
  /** Percent more (or less) often than this batter's usual ball. */
  change: number;
  /** More often than usual, and unlikely to be luck. */
  clear: boolean;
};

/** Parts of an innings in their own order, by how often a ball brings a wicket. */
export function moments(parts: readonly Part[], usual: Tally, typical?: Readonly<Record<string, Tally>>): Moment[] {
  const per = (t: Tally) => (t.balls ? (100 * t.outs) / t.balls : 0);
  const own = per(usual);
  return parts
    .filter((p) => p.balls > 0)
    .map((p) => {
      const t = typical?.[p.key];
      return { ...p, chance: per(p), typical: t && t.balls ? per(t) : null, change: own ? 100 * (per(p) / own - 1) : 0, clear: per(p) > own && byChance((p.balls * own) / 100, p.outs) < RARE };
    });
}

export type HowOut = { key: string; label: string; count: number; share: number; typical: number | null };

/** Ways of getting out as shares, the commonest first, beside those of batters of the same kind. */
export function howOut(counts: readonly { key: string; label: string; count: number }[], typical: Readonly<Record<string, number>>): HowOut[] {
  const all = counts.reduce((n, c) => n + c.count, 0);
  const theirs = Object.values(typical).reduce((n, c) => n + c, 0);
  if (!all) return [];
  return counts
    .map((c) => ({ ...c, share: (100 * c.count) / all, typical: theirs ? (100 * (typical[c.key] ?? 0)) / theirs : null }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Bowled and lbw: the ball hit the stumps or was going to, so these are the wickets of a straight ball. */
const STRAIGHT = ["bowled", "lbw"];
export function straight(rows: readonly HowOut[]): { count: number; share: number; typical: number | null } {
  const at = rows.filter((r) => STRAIGHT.includes(r.key));
  return { count: at.reduce((n, r) => n + r.count, 0), share: at.reduce((n, r) => n + r.share, 0), typical: rows.some((r) => r.typical !== null) ? at.reduce((n, r) => n + (r.typical ?? 0), 0) : null };
}

export type Hunter = Tally & { slug: string; name: string; team: string | null; bowlingType: string | null };
/** The bowlers with the most wickets against the batter; of two level, the one who needed fewer balls. */
export function hunters<T extends Tally>(rows: readonly T[], limit = 6): T[] {
  return rows.filter((r) => r.outs >= 2).sort((a, b) => b.outs - a.outs || a.balls - b.balls).slice(0, limit);
}

export type Step = {
  id: "ground" | "bowling" | "when" | "straight" | "bowler" | "avoid";
  /** What to do: "Bowl right-arm fast". */
  text: string;
  /** The figures behind it. */
  why: string;
  /** False when the gap may well be luck; the page says so. */
  clear: boolean;
};

const one = (n: number) => n.toFixed(1);
const wickets = (n: number) => `${n} ${n === 1 ? "dismissal" : "dismissals"}`;

export type PlanInput = {
  name: string;
  usual: Tally;
  grounds: Rung[];
  scoring: Rung[];
  bowling: Rung[];
  /** Bands of balls faced, in order. */
  faced: Moment[];
  how: HowOut[];
  hunters: Hunter[];
  /** "right-arm fast" for a label of `bowling`. */
  lower: (label: string) => string;
};

/** The plan in at most six steps, only from parts with enough balls. A step is left out when nothing stands out. */
export function planSteps(p: PlanInput): Step[] {
  const own = average(p.usual);
  if (own === null) return [];
  const steps: Step[] = [];
  const against = (r: Rung) => `Average ${one(r.average!)} there from ${wickets(r.outs)}, against ${one(own)} overall.`;
  const hardest = (rungs: Rung[]) => rungs.find((r) => !r.few && r.level === "hard");

  // The clearer of the two ways grounds are rated.
  const ground = [hardest(p.grounds), hardest(p.scoring)].filter((r) => r !== undefined).sort((a, b) => Number(b.clear) - Number(a.clear) || a.change - b.change)[0];
  if (ground) steps.push({ id: "ground", text: `Pick ${p.lower(ground.label)}`, why: against(ground), clear: ground.clear });

  const bowling = hardest(p.bowling);
  if (bowling) steps.push({ id: "bowling", text: `Bowl ${p.lower(bowling.label)}`, why: `Average ${one(bowling.average!)} from ${wickets(bowling.outs)}, against ${one(own)} overall. A wicket every ${Math.round(bowling.ballsPerOut!)} balls.`, clear: bowling.clear });

  const [early] = p.faced;
  if (early && early.outs >= RANK_OUTS && early.change >= LEVEL) {
    const first = p.faced.slice(0, 2);
    const outs = first.reduce((n, m) => n + m.outs, 0);
    steps.push({ id: "when", text: "Attack in the first 20 balls", why: `${outs} of ${p.usual.outs} dismissals (${Math.round((100 * outs) / p.usual.outs)}%) came in the first 20 balls ${p.name} faced.`, clear: early.clear });
  }

  const at = straight(p.how);
  if (at.typical !== null && at.count >= RANK_OUTS && Math.abs(at.share - at.typical) >= 4) {
    const more = at.share > at.typical;
    const all = p.how.reduce((n, h) => n + h.count, 0);
    const clear = byChance((all * at.typical) / 100, at.count) < RARE;
    steps.push({ id: "straight", text: more ? "Bowl at the stumps" : "Look for the catch", why: `${Math.round(at.share)}% of dismissals were bowled or lbw, against ${Math.round(at.typical)}% for similar batters.`, clear });
  }

  const [best] = p.hunters;
  if (best && best.outs >= 3) steps.push({ id: "bowler", text: `Learn from ${best.name}`, why: `${best.name} got ${p.name} out ${best.outs} times in ${best.balls} balls.`, clear: true });

  const easiest = [...p.bowling].reverse().find((r) => !r.few && r.level === "easy");
  if (easiest) steps.push({ id: "avoid", text: `Do not rely on ${p.lower(easiest.label)}`, why: `Average ${one(easiest.average!)} against it from ${wickets(easiest.outs)}.`, clear: easiest.clear });
  return steps;
}
