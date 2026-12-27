/**
 * "How to get this batter out": every kind of ground, bowling and moment put
 * in order, from the hardest for the batter to the easiest, and a short plan
 * made from the clearest of them.
 *
 * Each part is set against the batter's own figure counted the same way: a
 * kind of bowling or a moment counts only dismissals while facing, a ground, a
 * country or an opponent every dismissal. A part with few dismissals is pulled
 * towards that figure before it is ranked, and a gap is called clear only when
 * luck alone would seldom open it. The longer a list, the more often luck puts
 * something far from the usual at one end of it, so a longer list asks for more.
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
/** Luck alone would call something clear in fewer than this share of lists. */
const RARE = 0.1;

export const average = (t: Tally): number | null => (t.outs ? t.runs / t.outs : null);
export const ballsPerOut = (t: Tally): number | null => (t.outs ? t.balls / t.outs : null);

export const sum = (parts: readonly Tally[]): Tally => parts.reduce((s, p) => ({ balls: s.balls + p.balls, runs: s.runs + p.runs, outs: s.outs + p.outs }), { balls: 0, runs: 0, outs: 0 });

export type Rung = Part & {
  average: number | null;
  ballsPerOut: number | null;
  /** The batter's usual average, which this part is set against. */
  usual: number;
  /** Percent from the batter's usual, after steadying: -20 is a fifth worse for the batter. */
  change: number;
  level: "hard" | "even" | "easy";
  /** How often luck alone would open a gap this wide in this part, from 0 to 1. */
  luck: number;
  /** The gap is unlikely to be luck, even for the furthest from the usual in a list this long. */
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
  const isFew = (p: Part) => p.balls < RANK_BALLS || p.outs < RANK_OUTS;
  const rare = RARE / Math.max(1, parts.filter((p) => !isFew(p)).length);
  return parts
    .filter((p) => p.balls > 0)
    .map((p) => {
      const steadied = (p.runs + STEADY * own) / (p.outs + STEADY);
      const change = 100 * (steadied / own - 1);
      const few = isFew(p);
      const luck = byChance(p.runs / own, p.outs);
      return { ...p, average: average(p), ballsPerOut: ballsPerOut(p), usual: own, change, level: few ? "even" : level(change), luck, clear: !few && luck < rare, few, typical: typical?.[p.key] ?? null } satisfies Rung;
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
  /** More often than usual, and unlikely to be luck in a list this long. */
  clear: boolean;
};

/** Parts of an innings in their own order, by how often a ball brings a wicket. */
export function moments(parts: readonly Part[], usual: Tally, typical?: Readonly<Record<string, Tally>>): Moment[] {
  const per = (t: Tally) => (t.balls ? (100 * t.outs) / t.balls : 0);
  const own = per(usual);
  const shown = parts.filter((p) => p.balls > 0);
  return shown
    .map((p) => {
      const t = typical?.[p.key];
      return { ...p, chance: per(p), typical: t && t.balls ? per(t) : null, change: own ? 100 * (per(p) / own - 1) : 0, clear: per(p) > own && byChance((p.balls * own) / 100, p.outs) < RARE / shown.length };
    });
}

/**
 * The first two bands of balls faced as one, because "the first 20 balls" is
 * one claim: how many dismissals the usual rate would give in them, and how
 * much more often than usual they came, in percent.
 */
export function firstTwenty(faced: readonly Part[], usual: Tally): Tally & { expected: number; rise: number } {
  const both = sum(faced.filter((f) => f.key === "1-10" || f.key === "11-20"));
  const expected = usual.balls ? (both.balls * usual.outs) / usual.balls : 0;
  return { ...both, expected, rise: expected ? 100 * (both.outs / expected - 1) : 0 };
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

type Share = { count: number; share: number; typical: number | null };
function together(rows: readonly HowOut[], keys: readonly string[]): Share {
  const at = rows.filter((r) => keys.includes(r.key));
  return { count: at.reduce((n, r) => n + r.count, 0), share: at.reduce((n, r) => n + r.share, 0), typical: rows.some((r) => r.typical !== null) ? at.reduce((n, r) => n + (r.typical ?? 0), 0) : null };
}
/** Bowled and lbw: the ball hit the stumps or was going to, so these are the wickets of a straight ball. */
export const straight = (rows: readonly HowOut[]) => together(rows, ["bowled", "lbw"]);
export const caught = (rows: readonly HowOut[]) => together(rows, ["caught", "caught and bowled"]);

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
  /** The part of a ladder it comes from. */
  rung?: Rung;
};

const one = (n: number) => n.toFixed(1);
const wickets = (n: number) => `${n} ${n === 1 ? "dismissal" : "dismissals"}`;

export type PlanInput = {
  name: string;
  usual: Tally;
  grounds: Rung[];
  scoring: Rung[];
  /** Types of bowling, and pace and spin as a whole. */
  bowling: Rung[];
  /** Bands of balls faced, in order. */
  faced: Moment[];
  /** How much more often than usual similar batters get out in their first 20 balls, in percent. */
  typicalRise?: number | null;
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
  const against = (r: Rung) => `Average ${one(r.average!)} there from ${wickets(r.outs)}, against ${one(r.usual)} overall.`;
  // The one with most behind it, not the furthest out: 44 a wicket from 40 dismissals says more than 38 from 9.
  // A clear gap comes first, because lists of different lengths are judged differently.
  const surest = (rungs: Rung[], level: Rung["level"]) => rungs.filter((r) => !r.few && r.level === level).sort((a, b) => Number(b.clear) - Number(a.clear) || a.luck - b.luck)[0];

  // The clearer of the two ways grounds are rated.
  const ground = [surest(p.grounds, "hard"), surest(p.scoring, "hard")].filter((r) => r !== undefined).sort((a, b) => Number(b.clear) - Number(a.clear) || a.luck - b.luck)[0];
  if (ground) steps.push({ id: "ground", text: `Pick ${p.lower(ground.label)}`, why: against(ground), clear: ground.clear, rung: ground });

  const bowling = surest(p.bowling, "hard");
  if (bowling) steps.push({ id: "bowling", text: `Bowl ${p.lower(bowling.label)}`, why: `Average ${one(bowling.average!)} from ${wickets(bowling.outs)}, against ${one(bowling.usual)} overall. A wicket every ${Math.round(bowling.ballsPerOut!)} balls.`, clear: bowling.clear, rung: bowling });

  const early = firstTwenty(p.faced, p.usual);
  if (early.outs >= RANK_OUTS && early.rise >= LEVEL) {
    const share = (n: number, of: number) => `${Math.round((100 * n) / of)}%`;
    steps.push({
      id: "when",
      text: "Attack in the first 20 balls",
      why: `${early.outs} of ${p.usual.outs} dismissals (${share(early.outs, p.usual.outs)}) came in the first 20 balls of an innings, which are ${share(early.balls, p.usual.balls)} of the balls ${p.name} faced.${(p.typicalRise ?? 0) >= LEVEL ? " Similar batters get out more often early on too, so this holds for most batters." : ""}`,
      clear: byChance(early.expected, early.outs) < RARE,
    });
  }

  const all = p.how.reduce((n, h) => n + h.count, 0);
  // Tested both ways, so luck gets two chances.
  const beyondLuck = (s: Share) => byChance((all * (s.typical ?? 0)) / 100, s.count) < RARE / 2;
  const more = (s: Share) => s.typical !== null && s.count >= RANK_OUTS && s.share - s.typical >= 4;
  const [at, held] = [straight(p.how), caught(p.how)];
  if (more(at)) steps.push({ id: "straight", text: "Bowl at the stumps", why: `${Math.round(at.share)}% of dismissals were bowled or lbw, against ${Math.round(at.typical!)}% for similar batters.`, clear: beyondLuck(at) });
  else if (more(held)) steps.push({ id: "straight", text: "Look for the catch", why: `${Math.round(held.share)}% of dismissals were caught, against ${Math.round(held.typical!)}% for similar batters.`, clear: beyondLuck(held) });

  // Only a bowler who has done better than usual has something to teach, and the
  // best of many bowlers over a few balls is never called clear.
  const steadied = (h: Hunter) => (h.runs + STEADY * own) / (h.outs + STEADY);
  const [best] = p.hunters.filter((h) => h.outs >= 3 && steadied(h) <= own * (1 - LEVEL / 100)).sort((a, b) => steadied(a) - steadied(b));
  if (best) steps.push({ id: "bowler", text: `Learn from ${best.name}`, why: `${best.name} got ${p.name} out ${best.outs} times in ${best.balls} balls, at an average of ${one(best.runs / best.outs)} against ${one(own)} overall.`, clear: false });

  const easiest = surest(p.bowling, "easy");
  if (easiest) steps.push({ id: "avoid", text: `Do not rely on ${p.lower(easiest.label)}`, why: `Average ${one(easiest.average!)} against it from ${wickets(easiest.outs)}.`, clear: easiest.clear, rung: easiest });
  return steps;
}
