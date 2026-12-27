/**
 * What the "get a player out" page shows, put together from the record
 * (lib/data/getout.ts) with the rules of lib/getout.ts. Plain data, so the
 * charts that need the browser get it as props.
 */
import type { GetOutRecord } from "@/lib/contract/db";
import { formatKeyLabel, dismissalLabel, splitLabel, type LabelContext } from "@/lib/format";
import { RANK_BALLS, RANK_OUTS, average, ballsPerOut, caught, firstTwenty, howOut, ladder, moments, planSteps, straight, sum, type HowOut, type Moment, type Part, type Rung, type Step, type Tally } from "@/lib/getout";
import { shortName } from "@/lib/names";
import { fmtOfKey as formatOf } from "@/lib/data/rows";

export type Metric = "average" | "balls";
export const valueOf = (t: Tally, m: Metric): number | null => (m === "average" ? average(t) : ballsPerOut(t));
export const showValue = (v: number | null, m: Metric): string => (v === null ? "–" : m === "average" ? v.toFixed(1) : String(Math.round(v)));

/** One part of a ladder: how it is ranked depends on the measure. */
export type Row = Part & Pick<Rung, "level" | "clear" | "few"> & { typical: Tally | null };

export type LadderView = {
  id: string;
  title: string;
  /** The batter's own total, counted the way these rows are. */
  usual: Tally;
  /** The same total for similar batters. */
  typicalUsual: Tally | null;
  /** Hardest first, by each measure. */
  rows: Record<Metric, Row[]>;
};

export type MomentView = {
  id: string;
  title: string;
  /** What the columns stand for: "Balls faced so far". */
  axis: string;
  /** Said under the chart. */
  note?: string;
  /** Batters differ from each other here only as much as luck would make them, so nothing is marked. */
  luckOnly: boolean;
  items: (Moment & { short: string })[];
  usual: Tally;
  /** The same for similar batters. */
  typicalUsual: Tally | null;
};

export type StepView = Step & {
  /** The figures behind the step, on one scale. */
  figures: { label: string; value: number; text: string; kind: "here" | "overall" | "similar" }[];
  measure: string;
  /** How similar batters do there, against their own usual. */
  others: "hard" | "even" | "easy" | null;
};

export type FamilyShare = { family: "pace" | "spin"; all: number; groups: { key: string; label: string; count: number; share: number }[] };

export type GetOutView = {
  name: string;
  /** "in men's Tests" */
  inFormat: string;
  usual: Tally;
  enough: boolean;
  steps: StepView[];
  grounds: LadderView[];
  bowling: LadderView[];
  places: LadderView[];
  moments: MomentView[];
  how: HowOut[];
  straight: ReturnType<typeof straight> | null;
  families: FamilyShare[];
  group: "top" | "lower";
  /** Percent: how much more often than usual similar batters get out in their first 20 balls. */
  typicalRise: number | null;
  hunters: GetOutRecord["hunters"];
};

/** Similar batters are many, so a small gap is real; below this it still says little. */
const OTHERS = 5;
export function othersThere(typical: Tally | null, all: Tally | null, m: Metric): "hard" | "even" | "easy" | null {
  const [here, usual] = [typical && valueOf(typical, m), all && valueOf(all, m)];
  if (!here || !usual) return null;
  const change = 100 * (here / usual - 1);
  return change <= -OTHERS ? "hard" : change >= OTHERS ? "easy" : "even";
}

/** Balls in place of runs, so that the same rules rank by balls per wicket. */
const byBalls = <T extends Tally>(t: T): T => ({ ...t, runs: t.balls });

/** The same ladder by both measures. The rules, and so what counts as hard, are the same for each. */
export function rowsBy(parts: readonly Part[], usual: Tally, typical: Readonly<Record<string, Tally>> | undefined): Record<Metric, Row[]> {
  const slim = (r: Rung): Row => {
    const { runs } = parts.find((p) => p.key === r.key)!;
    return { key: r.key, label: r.label, balls: r.balls, runs, outs: r.outs, level: r.level, clear: r.clear, few: r.few, typical: typical?.[r.key] ?? null };
  };
  return { average: ladder(parts, usual).map(slim), balls: ladder(parts.map(byBalls), byBalls(usual)).map(slim) };
}

/** Dimensions about the match count every dismissal; those about the ball only dismissals while facing. */
const ABOUT_MATCH = ["groundAssist", "groundScoring", "country", "opposition", "home"];

const BANDS = ["1-10", "11-20", "21-30", "31-50", "51-100", "101+"];
const ORDER: Record<string, readonly string[]> = { ballInOver: ["1", "2", "3", "4", "5", "6"], ballsFaced: BANDS, ballBefore: ["first", "dot", "dots", "run", "boundary"] };
/**
 * Tested on 401 records of 1,000 balls or more: against what every batter does,
 * batters differ by how long they have been in 1.31 times as much as luck would
 * make them, by ball of the over 1.01 times and by the ball before 1.04 times
 * (chi-squared over degrees of freedom; luck alone gives 1, give or take 0.04).
 * So a high column in the last two says nothing about the batter.
 */
const LUCK_ONLY = ["ballInOver", "ballBefore"];
const SHORT: Record<string, string> = { first: "First ball", dot: "1 or 2 dots", dots: "3+ dots", run: "Runs, no boundary", boundary: "Boundary" };

const firstLower = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
/** "Right-arm fast" -> "right-arm fast", "Off break" -> "off breaks": as something to bowl or a ground to pick. */
export function inSentence(label: string): string {
  if (label === "Grounds that favour neither") return "grounds that favour neither pace nor spin";
  return firstLower(label).replace(/^(off|leg) break$/, "$1 breaks");
}

const WAYS: { key: string; label: string; of: readonly string[] }[] = [
  { key: "caught", label: "Caught", of: ["caught", "caught and bowled"] },
  { key: "straight", label: "Bowled or lbw", of: ["bowled", "lbw"] },
];

/** Dismissals while facing pace and spin, in three groups that add up to all of them. */
export function familyShares(familyHow: Readonly<Record<string, number>>): FamilyShare[] {
  return (["pace", "spin"] as const).flatMap((family) => {
    const mine = Object.entries(familyHow).flatMap(([k, n]) => (k.startsWith(`${family}|`) ? [[k.slice(family.length + 1), n] as const] : []));
    const all = mine.reduce((n, [, c]) => n + c, 0);
    if (!all) return [];
    const groups = WAYS.map((w) => ({ key: w.key, label: w.label, count: mine.reduce((n, [k, c]) => n + (w.of.includes(k) ? c : 0), 0) }));
    const rest = all - groups.reduce((n, g) => n + g.count, 0);
    return [{ family, all, groups: [...groups, { key: "other", label: "Other", count: rest }].map((g) => ({ ...g, share: (100 * g.count) / all })) }];
  });
}

export function getOutView(record: GetOutRecord, labels: LabelContext): GetOutView | null {
  const b = record.batting;
  if (!b) return null;
  const name = shortName(record.player.scorecardName);
  const inFormat = `in ${firstLower(formatKeyLabel(record.formatKey))}s`;
  const { career } = record;
  // Every dismissal, a run-out at the other end included: what grounds, countries and opponents are counted by.
  const every: Tally = { balls: career?.balls ?? b.usual.balls, runs: career?.runs ?? b.usual.runs, outs: career?.outs ?? b.usual.outs };
  const usualOf = (dimension: string) => (ABOUT_MATCH.includes(dimension) ? every : b.usual);
  const parts = (dimension: string): Part[] => Object.entries(b.parts[dimension] ?? {}).map(([key, t]) => ({ key, label: splitLabel(dimension, key, null, labels), balls: t.balls, runs: t.runs, outs: t.outs }));
  const typical = (dimension: string) => b.typical.splits[dimension];
  const typicalUsual = (dimension: string) => (typical(dimension) ? sum(Object.values(typical(dimension))) : null);

  const view = (id: string, title: string): LadderView[] => {
    const rows = rowsBy(parts(id), usualOf(id), typical(id));
    return rows.average.length ? [{ id, title, usual: usualOf(id), typicalUsual: typicalUsual(id), rows }] : [];
  };
  const rungs = (dimension: string) => ladder(parts(dimension), usualOf(dimension), typical(dimension));
  const inOrder = (dimension: string, order: readonly string[]) => {
    const all = parts(dimension);
    return moments(order.flatMap((key) => all.find((p) => p.key === key) ?? []), b.usual, typical(dimension));
  };
  // In a Test nobody has to hurry; in the other two, the end of an innings is a rush for runs.
  const rush = formatOf(record.formatKey) !== "test";
  const chart = (id: string, title: string, axis: string, order: readonly string[], note?: string): MomentView[] => {
    const luckOnly = LUCK_ONLY.includes(id);
    const items = inOrder(id, order).map((m) => ({ ...m, clear: m.clear && !luckOnly, short: id === "phase" ? m.label : (SHORT[m.key] ?? m.key) }));
    return items.length > 1 ? [{ id, title, axis, note, luckOnly, items, usual: b.usual, typicalUsual: typicalUsual(id) }] : [];
  };

  const how = howOut(Object.entries(b.how).map(([key, count]) => ({ key, label: dismissalLabel(key), count })), b.typical.how);
  const faced = inOrder("ballsFaced", ORDER.ballsFaced);
  const theirBands = Object.entries(typical("ballsFaced") ?? {}).map(([key, t]) => ({ key, label: key, ...t }));
  const typicalRise = theirBands.length ? firstTwenty(theirBands, sum(theirBands)).rise : null;
  const plan = (bowling: Rung[]) =>
    planSteps({ name, typicalRise, usual: b.usual, grounds: rungs("groundAssist"), scoring: rungs("groundScoring"), bowling, faced, how, hunters: record.hunters, lower: inSentence });
  const types = rungs("type");
  const familyOf = (key: string | undefined) => (key ? (labels.bowlingTypes[key]?.family ?? key) : null);
  let steps = plan([...types, ...rungs("family")]);
  // "Bowl off breaks" beside "do not rely on spin" would contradict itself: then only the types count.
  const of = (id: Step["id"]) => familyOf(steps.find((s) => s.id === id)?.rung?.key);
  if (of("bowling") && of("bowling") === of("avoid") && steps.some((s) => s.rung && (s.rung.key === "pace" || s.rung.key === "spin") && s.id !== "ground")) steps = plan(types);

  const figuresOf = (s: Step): Pick<StepView, "figures" | "measure" | "others"> => {
    const rows = (measure: string, digits: number, suffix: string, here: number | null, overall: number | null, similar: number | null, hereLabel: string, similarLabel = "Similar batters") => ({
      measure,
      others: null,
      figures: [
        { label: hereLabel, value: here, kind: "here" as const },
        { label: `${name} overall`, value: overall, kind: "overall" as const },
        { label: similarLabel, value: similar, kind: "similar" as const },
      ].flatMap((f) => (f.value === null ? [] : [{ ...f, value: f.value, text: `${f.value.toFixed(digits)}${suffix}` }])),
    });
    if (s.rung) {
      const dimension = s.id !== "ground" ? (s.rung.key in (b.parts.type ?? {}) ? "type" : "family") : s.rung.key in (b.parts.groundAssist ?? {}) ? "groundAssist" : "groundScoring";
      const [here, similar] = s.id === "ground" ? ["On these grounds", "Similar batters there"] : ["Against it", "Similar batters, against it"];
      return { ...rows("Batting average", 1, "", s.rung.average, s.rung.usual, s.rung.typical && average(s.rung.typical), here, similar), others: othersThere(s.rung.typical, typicalUsual(dimension), "average") };
    }
    if (s.id === "when") {
      const theirs = theirBands.length ? firstTwenty(theirBands, sum(theirBands)) : null;
      return rows("Balls per wicket", 0, "", ballsPerOut(firstTwenty(faced, b.usual)), ballsPerOut(b.usual), theirs && ballsPerOut(theirs), "First 20 balls", "Similar batters, first 20");
    }
    if (s.id === "straight") {
      const mostly = s.text.includes("catch");
      const at = mostly ? caught(how) : straight(how);
      return rows(mostly ? "Share caught" : "Share bowled or lbw", 0, "%", at.share, null, at.typical, name, "Similar batters");
    }
    const h = record.hunters.find((x) => s.text.endsWith(x.name));
    return rows("Batting average", 1, "", h ? average(h) : null, average(b.usual), null, `Against ${h ? h.name : "this bowler"}`);
  };

  return {
    name,
    inFormat,
    usual: b.usual,
    enough: b.usual.balls >= RANK_BALLS && b.usual.outs >= RANK_OUTS,
    steps: steps.map((s) => ({ ...s, ...figuresOf(s) })),
    grounds: [...view("groundAssist", "What the ground helps"), ...view("groundScoring", "How runs come there")],
    bowling: [...view("family", "Pace or spin"), ...view("type", "Every type of bowling")],
    places: [...view("home", "Home or away"), ...view("country", "By country"), ...view("opposition", "By opponent")],
    moments: [
      ...chart("ballsFaced", "How long the batter has been in", "Balls faced", ORDER.ballsFaced, rush ? "A long innings often runs into the death overs, when batters take more risks." : undefined),
      ...chart("phase", "Phase of the innings", "Overs", labels.phases.map((p) => p.key), rush ? "Batters attack most at the death, so wickets and runs both come faster there." : undefined),
      ...chart("ballInOver", "Ball of the over", "Ball", ORDER.ballInOver, "A wide or no-ball counts as the ball it was meant to be."),
      ...chart("ballBefore", "What happened the ball before", "The batter's last ball", ORDER.ballBefore, "Three or more dots means at least three balls in a row without scoring."),
    ],
    how,
    straight: how.length ? straight(how) : null,
    families: familyShares(b.familyHow),
    group: b.group,
    typicalRise,
    hunters: record.hunters,
  };
}
