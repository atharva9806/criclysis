/**
 * "How to face this bowler": every stage, kind of batter and ground, by the
 * runs the bowler goes for and the wickets it brings, and a short plan for the
 * batting side made from the clearest of them.
 *
 * Every bowler goes for more at the death and takes more wickets against new
 * batters, so a part is not set against the bowler's plain average but against
 * what to expect of this bowler there: what similar bowlers do in it, scaled
 * to this bowler's own record. What is left over is the bowler's own.
 */
import { byChance } from "@/lib/duel";
import type { Tally } from "@/lib/getout";

/** `outs` are the bowler's wickets, `runs` what the bowler conceded, `balls` the legal ones. */
export type Spell = Tally & { dots: number; fours: number; sixes: number };
export type SpellPart = Spell & { key: string; label: string };

/** A part needs this much before it is judged. */
export const FACE_BALLS = 120;
export const FACE_WICKETS = 5;
/** So many wickets, or balls, at the expected rate steady a small sample. */
const STEADY_WICKETS = 5;
const STEADY_BALLS = 120;
/** Percent away from the expected before a part counts. */
const LEVEL_WICKETS = 10;
const LEVEL_RUNS = 5;
/** Luck alone would call something clear in fewer than this share of lists. */
const RARE = 0.1;
/**
 * From one innings to the next a bowler's runs swing about twice as much as
 * the kinds of ball alone would make them (1.6 to 2.1 times by format, over
 * 28,000 innings): the pitch, the batters and the day decide together.
 * Wickets do not (0.9 to 1.0 times in one-day cricket, 1.4 in Tests).
 */
export const SWING = 2;

export const economy = (t: Tally): number | null => (t.balls ? (6 * t.runs) / t.balls : null);
export const ballsPerWicket = (t: Tally): number | null => (t.outs ? t.balls / t.outs : null);
export const bowlingAverage = (t: Tally): number | null => (t.outs ? t.runs / t.outs : null);

export const addUp = (parts: readonly Spell[]): Spell =>
  parts.reduce((s, p) => ({ balls: s.balls + p.balls, runs: s.runs + p.runs, outs: s.outs + p.outs, dots: s.dots + p.dots, fours: s.fours + p.fours, sixes: s.sixes + p.sixes }), { balls: 0, runs: 0, outs: 0, dots: 0, fours: 0, sixes: 0 });

/** The chance of a value at least so far above 0 in a normal distribution. */
export function tail(z: number): number {
  const x = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * x);
  const p = Math.exp((-x * x) / 2) * 0.3989422804 * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? p : 1 - p;
}

/** How far one ball strays from the mean: from its fours and sixes, the other runs being mostly singles. */
export function spread(t: Spell): number {
  if (!t.balls) return 0;
  const rest = Math.max(0, t.runs - 4 * t.fours - 6 * t.sixes);
  const mean = t.runs / t.balls;
  return (16 * t.fours + 36 * t.sixes + 1.25 * rest) / t.balls - mean * mean;
}

export type Side = "more" | "even" | "less";
export type FaceRow = SpellPart & {
  economy: number;
  ballsPerWicket: number | null;
  /** What to expect of this bowler in this part. */
  expected: { economy: number; ballsPerWicket: number | null; runs: number; outs: number };
  /** Percent from the expected, after steadying. More runs are good for the batting side, more wickets bad. */
  runsChange: number;
  wicketsChange: number;
  scoring: Side;
  danger: Side;
  /** How often luck alone would open a gap this wide, from 0 to 1. */
  luck: { runs: number; wickets: number };
  /** The gap is unlikely to be luck, also for the furthest out in a list this long. */
  clear: { runs: boolean; wickets: boolean };
  few: boolean;
  typical: Tally | null;
};

const side = (change: number, level: number): Side => (change >= level ? "more" : change <= -level ? "less" : "even");

/** The parts of one dimension, in the order given, each beside what to expect of this bowler there. */
export function faceRows(parts: readonly SpellPart[], typical: Readonly<Record<string, Tally>> | undefined): FaceRow[] {
  const shown = parts.filter((p) => p.balls > 0);
  if (!shown.length) return [];
  const all = addUp(shown);
  // Without similar bowlers for every part, the bowler's own overall rate is all there is to expect.
  const theirs = typical && shown.every((p) => typical[p.key]?.balls) ? typical : null;
  const shape = (p: SpellPart, what: "runs" | "outs") => (theirs ? (p.balls * theirs[p.key][what]) / theirs[p.key].balls : p.balls);
  const sumOf = (what: "runs" | "outs") => shown.reduce((n, p) => n + shape(p, what), 0);
  const [runShape, outShape] = [sumOf("runs"), sumOf("outs")];
  const isFew = (p: SpellPart) => p.balls < FACE_BALLS;
  const judged = Math.max(1, shown.filter((p) => !isFew(p)).length);
  const perBall = spread(all);
  return shown.map((p) => {
    const runs = runShape ? (all.runs * shape(p, "runs")) / runShape : 0;
    const outs = outShape ? (all.outs * shape(p, "outs")) / outShape : 0;
    const few = isFew(p);
    const runsChange = runs ? 100 * ((p.runs + (STEADY_BALLS * runs) / p.balls) / (runs + (STEADY_BALLS * runs) / p.balls) - 1) : 0;
    const wicketsChange = outs ? 100 * ((p.outs + STEADY_WICKETS) / (outs + STEADY_WICKETS) - 1) : 0;
    const luck = {
      runs: perBall > 0 ? tail(Math.abs(p.runs - runs) / Math.sqrt(p.balls * perBall * SWING)) : 1,
      wickets: outs ? byChance(outs, p.outs) : 1,
    };
    return {
      ...p,
      economy: economy(p)!,
      ballsPerWicket: ballsPerWicket(p),
      expected: { runs, outs, economy: (6 * runs) / p.balls, ballsPerWicket: outs ? p.balls / outs : null },
      runsChange,
      wicketsChange,
      scoring: few ? "even" : side(runsChange, LEVEL_RUNS),
      danger: few || Math.max(p.outs, outs) < FACE_WICKETS ? "even" : side(wicketsChange, LEVEL_WICKETS),
      luck,
      clear: { runs: !few && luck.runs < RARE / judged, wickets: !few && luck.wickets < RARE / judged },
      few,
      typical: typical?.[p.key] ?? null,
    } satisfies FaceRow;
  });
}

/** Runs per wicket: more is better for the batting side. `clear` from the wickets, for the runs scored. */
export type AverageRow = SpellPart & { average: number | null; expected: number | null; change: number; level: "good" | "even" | "bad"; luck: number; clear: boolean; few: boolean; typical: Tally | null };

/**
 * The parts by the runs each wicket cost, from the best for the batting side
 * to the worst: for a hand, a ground or a country, where a side chooses
 * between whole innings rather than between balls.
 */
export function averageRows(parts: readonly SpellPart[], typical: Readonly<Record<string, Tally>> | undefined): AverageRow[] {
  const shown = parts.filter((p) => p.balls > 0);
  const all = addUp(shown);
  if (!all.outs || !all.runs) return [];
  const theirs = typical && shown.every((p) => typical[p.key]?.outs && typical[p.key]?.runs) ? typical : null;
  // Wickets to expect for the runs conceded there.
  const shape = (p: SpellPart) => (theirs ? (p.runs * theirs[p.key].outs) / theirs[p.key].runs : p.runs);
  const total = shown.reduce((n, p) => n + shape(p), 0);
  const isFew = (p: SpellPart, expected: number) => p.balls < FACE_BALLS || Math.max(p.outs, expected) < FACE_WICKETS;
  const withExpected = shown.map((p) => ({ p, outs: total ? (all.outs * shape(p)) / total : 0 }));
  const judged = Math.max(1, withExpected.filter(({ p, outs }) => !isFew(p, outs)).length);
  return withExpected
    .map(({ p, outs }) => {
      const few = isFew(p, outs);
      // Fewer wickets than expected for the runs is a higher average.
      const change = 100 * ((outs + STEADY_WICKETS) / (p.outs + STEADY_WICKETS) - 1);
      const luck = outs ? byChance(outs, p.outs) : 1;
      return {
        ...p,
        average: bowlingAverage(p),
        expected: outs ? p.runs / outs : null,
        change,
        level: few ? "even" : change >= LEVEL_WICKETS ? "good" : change <= -LEVEL_WICKETS ? "bad" : "even",
        luck,
        clear: !few && luck < RARE / judged,
        few,
        typical: typical?.[p.key] ?? null,
      } satisfies AverageRow;
    })
    .sort((a, b) => Number(a.few) - Number(b.few) || b.change - a.change || b.balls - a.balls);
}

export type Batter = Tally & { slug: string; name: string; team: string | null };
/** Batters who faced the bowler for long enough, by the runs each dismissal cost, steadied at the bowler's own average. */
export function masters<T extends Tally>(rows: readonly T[], usual: Tally, limit = 6): T[] {
  const own = bowlingAverage(usual) ?? 30;
  const steadied = (r: Tally) => (r.runs + STEADY_WICKETS * own) / (r.outs + STEADY_WICKETS);
  return rows.filter((r) => r.balls >= 60).sort((a, b) => steadied(b) - steadied(a) || b.runs - a.runs).slice(0, limit);
}

export type FaceStep = {
  id: "seeoff" | "score" | "hand" | "ground" | "guard" | "learn" | "avoid";
  /** What to do: "See off the new ball". */
  text: string;
  why: string;
  clear: boolean;
  /** The figures behind it, on one scale: here, what to expect, similar bowlers. */
  figures: { label: string; value: number; digits: number; suffix?: string; kind: "here" | "overall" | "similar" }[];
  measure: string;
  /** Good for the batting side, or a warning. */
  tone: "good" | "bad";
};

const one = (n: number) => n.toFixed(1);
const whole = (n: number) => String(Math.round(n));

/** A part of an innings as something to see off or to score in. */
export type Stage = { rows: FaceRow[]; /** "with the new ball" for a part. */ at: (r: FaceRow) => string };

export type FacePlanInput = {
  name: string;
  usual: Spell;
  /** Phases, overs of a spell and how long the batter has been in. */
  stages: Stage[];
  hands: AverageRow[];
  grounds: AverageRow[];
  groundText: (r: AverageRow) => string;
  /** Shares of the wickets, in percent, beside similar bowlers. */
  straight: { count: number; share: number; typical: number | null } | null;
  caught: { count: number; share: number; typical: number | null } | null;
  wickets: number;
  masters: Batter[];
};

/** The plan for the batting side, only from parts with enough balls. A step is left out when nothing stands out. */
export function facePlan(p: FacePlanInput): FaceStep[] {
  const steps: FaceStep[] = [];
  const all = p.stages.flatMap((s) => s.rows.map((r) => ({ r, at: s.at(r) })));
  const surest = <T,>(rows: T[], clear: (x: T) => boolean, luck: (x: T) => number): T | undefined => [...rows].sort((a, b) => Number(clear(b)) - Number(clear(a)) || luck(a) - luck(b))[0];
  const rate = (r: FaceRow, what: "economy" | "balls"): FaceStep["figures"] =>
    what === "economy"
      ? [
          { label: "Then", value: r.economy, digits: 1, kind: "here" },
          { label: "To be expected", value: r.expected.economy, digits: 1, kind: "overall" },
          ...(r.typical ? [{ label: "Similar bowlers", value: economy(r.typical)!, digits: 1, kind: "similar" as const }] : []),
        ]
      : [
          ...(r.ballsPerWicket === null ? [] : [{ label: "Then", value: r.ballsPerWicket, digits: 0, kind: "here" as const }]),
          ...(r.expected.ballsPerWicket === null ? [] : [{ label: "To be expected", value: r.expected.ballsPerWicket, digits: 0, kind: "overall" as const }]),
          ...(r.typical && r.typical.outs ? [{ label: "Similar bowlers", value: r.typical.balls / r.typical.outs, digits: 0, kind: "similar" as const }] : []),
        ];

  const danger = surest(all.filter((x) => x.r.danger === "more"), (x) => x.r.clear.wickets, (x) => x.r.luck.wickets);
  if (danger) {
    const { r, at } = danger;
    steps.push({ id: "seeoff", tone: "bad", text: `See off ${p.name} ${at}`, why: `${r.outs} wickets in ${r.balls.toLocaleString("en-GB")} balls then, one every ${whole(r.ballsPerWicket!)}. From the rest of the record you would expect about ${whole(r.expected.outs)}.`, clear: r.clear.wickets, figures: rate(r, "balls"), measure: "Balls per wicket" });
  }

  const chance = surest(all.filter((x) => x.r.scoring === "more"), (x) => x.r.clear.runs, (x) => x.r.luck.runs);
  if (chance) {
    const { r, at } = chance;
    steps.push({ id: "score", tone: "good", text: `Score ${at}`, why: `${p.name} goes for ${one(r.economy)} an over then, against ${one(r.expected.economy)} to be expected.`, clear: r.clear.runs, figures: rate(r, "economy"), measure: "Runs an over" });
  }

  const averages = (r: AverageRow, here: string): FaceStep["figures"] => [
    ...(r.average === null ? [] : [{ label: here, value: r.average, digits: 1, kind: "here" as const }]),
    { label: `${p.name} overall`, value: bowlingAverage(p.usual) ?? 0, digits: 1, kind: "overall" },
    ...(r.typical && r.typical.outs ? [{ label: "Similar bowlers", value: r.typical.runs / r.typical.outs, digits: 1, kind: "similar" as const }] : []),
  ];
  const best = (rows: AverageRow[]) => surest(rows.filter((r) => r.level === "good" && r.average !== null), (r) => r.clear, (r) => r.luck);
  const hand = best(p.hands);
  const other = hand && p.hands.find((r) => r.key !== hand.key);
  if (hand) {
    const them = `${hand.key}-handers`;
    steps.push({ id: "hand", tone: "good", text: `Send in ${them}`, why: `${them[0].toUpperCase()}${them.slice(1)} average ${one(hand.average!)} against ${p.name}${other?.average ? `, ${other.key}-handers ${one(other.average)}` : ""}.`, clear: hand.clear, figures: averages(hand, `Against ${them}`), measure: "Runs per wicket" });
  }
  const ground = best(p.grounds);
  if (ground) steps.push({ id: "ground", tone: "good", text: `Play ${p.name} on ${p.groundText(ground)}`, why: `Each wicket costs ${one(ground.average!)} runs there, against ${one(bowlingAverage(p.usual)!)} overall.`, clear: ground.clear, figures: averages(ground, "On these grounds"), measure: "Runs per wicket" });

  // Tested both ways, so luck gets two chances.
  const beyondLuck = (s: { count: number; typical: number | null }) => byChance((p.wickets * (s.typical ?? 0)) / 100, s.count) < RARE / 2;
  const more = (s: FacePlanInput["straight"]) => s !== null && s.typical !== null && s.count >= FACE_WICKETS && s.share - s.typical >= 4;
  const shares = (s: { share: number; typical: number | null }): FaceStep["figures"] => [
    { label: p.name, value: s.share, digits: 0, suffix: "%", kind: "here" },
    { label: "Similar bowlers", value: s.typical!, digits: 0, suffix: "%", kind: "similar" },
  ];
  if (more(p.straight)) steps.push({ id: "guard", tone: "bad", text: "Guard the stumps", why: `${whole(p.straight!.share)}% of ${p.name}'s wickets were bowled or lbw, against ${whole(p.straight!.typical!)}% for similar bowlers.`, clear: beyondLuck(p.straight!), figures: shares(p.straight!), measure: "Share bowled or lbw" });
  else if (more(p.caught)) steps.push({ id: "guard", tone: "bad", text: "Beware the catch", why: `${whole(p.caught!.share)}% of ${p.name}'s wickets were caught, against ${whole(p.caught!.typical!)}% for similar bowlers.`, clear: beyondLuck(p.caught!), figures: shares(p.caught!), measure: "Share caught" });

  const own = bowlingAverage(p.usual);
  const [model] = p.masters;
  if (model && own !== null && (model.runs + STEADY_WICKETS * own) / (model.outs + STEADY_WICKETS) >= 1.1 * own) {
    steps.push({
      id: "learn",
      tone: "good",
      text: `Learn from ${model.name}`,
      why: `${model.name} made ${model.runs} runs off ${model.balls} balls from ${p.name} and was out ${model.outs === 0 ? "not once" : model.outs === 1 ? "once" : `${model.outs} times`}.`,
      // The best of many batters over a few balls: never called clear.
      clear: false,
      figures: model.outs ? [{ label: model.name, value: model.runs / model.outs, digits: 1, kind: "here" }, { label: "Every batter", value: own, digits: 1, kind: "overall" }] : [],
      measure: "Runs per wicket",
    });
  }

  const tight = surest(all.filter((x) => x.r.scoring === "less" && x !== danger), (x) => x.r.clear.runs, (x) => x.r.luck.runs);
  if (tight) {
    const { r, at } = tight;
    steps.push({ id: "avoid", tone: "bad", text: `Do not chase runs ${at}`, why: `${p.name} goes for only ${one(r.economy)} an over then, against ${one(r.expected.economy)} to be expected.`, clear: r.clear.runs, figures: rate(r, "economy"), measure: "Runs an over" });
  }
  return steps;
}
