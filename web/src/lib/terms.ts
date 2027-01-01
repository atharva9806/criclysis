/**
 * Standard cricket terms for the measures the pipeline stores under plainer
 * labels (pipeline/analyze.py: BAT_AXES, BOWL_AXES and the dimensions), each
 * with a short explanation for readers who don't know the term.
 */
import type { ProfileAxisRow, TraitRow } from "./contract/db";

type Term = { term: string; help: string };

const AXES: Record<string, Term> = {
  // batting
  runScoring: { term: "Batting average", help: "runs per dismissal" },
  tempo: { term: "Strike rate", help: "runs per 100 balls" },
  vsPace: { term: "Average v pace", help: "runs per dismissal against pace" },
  vsSpin: { term: "Average v spin", help: "runs per dismissal against spin" },
  durability: { term: "Balls per dismissal", help: "how long an innings lasts" },
  boundaries: { term: "Boundary %", help: "share of balls hit for four or six" },
  rotation: { term: "Dot-ball % faced", help: "share of balls not scored from; lower is better" },
  // bowling
  wicketTaking: { term: "Bowling strike rate", help: "balls per wicket; lower is better" },
  control: { term: "Economy rate", help: "runs per over; lower is better" },
  average: { term: "Bowling average", help: "runs per wicket; lower is better" },
  vsRight: { term: "Average v right-handers", help: "runs per wicket; lower is better" },
  vsLeft: { term: "Average v left-handers", help: "runs per wicket; lower is better" },
  dots: { term: "Dot-ball % bowled", help: "share of balls not scored from" },
};

/** The standard term for a profile measure; a measure this module doesn't know keeps its stored label. */
export function axisTerm(a: Pick<ProfileAxisRow, "axis" | "label" | "discipline">): Term {
  return AXES[a.axis] ?? { term: a.label, help: a.discipline };
}

const ORDER = Object.keys(AXES);
const place = (axis: string) => (ORDER.includes(axis) ? ORDER.indexOf(axis) : ORDER.length);
/** Sorts measures as they are listed above, batting first: the database returns them in no set order. */
export const byAxis = (a: Pick<ProfileAxisRow, "axis">, b: Pick<ProfileAxisRow, "axis">): number => place(a.axis) - place(b.axis);

/** Measures about a part of the record, which the pipeline adjusts for the sample before it ranks them (percentile_profile in pipeline/analyze.py). */
const ADJUSTED: Record<ProfileAxisRow["discipline"], { axes: string[]; about: string }> = {
  batting: { axes: ["vsPace", "vsSpin"], about: "against pace and spin" },
  bowling: { axes: ["vsRight", "vsLeft"], about: "to right- and left-handers" },
};

/** Why a good average can rank low: said wherever such a percentile is shown next to its figure. Null when none is. */
export function adjustedNote(d: ProfileAxisRow["discipline"], axes: readonly Pick<ProfileAxisRow, "axis">[]): string | null {
  const { axes: keys, about } = ADJUSTED[d];
  if (!axes.some((a) => keys.includes(a.axis))) return null;
  return `The ranks ${about} allow for the number of balls: the fewer there are, the more the player's overall average counts. So a good average from a few balls can still rank low.`;
}

const METRICS: Record<TraitRow["discipline"], Record<string, string>> = {
  batting: { average: "Batting average", strike_rate: "Strike rate", balls_per_dismissal: "Balls per dismissal" },
  bowling: { average: "Bowling average", strike_rate: "Bowling strike rate", economy: "Economy rate" },
};

/** What was split, where the stored label ("Country", "Innings context") leaves a question open. */
const DIMENSIONS: Record<string, string> = {
  phase: "Phase of the innings",
  phase_avg: "Phase of the innings",
  phase_sr: "Phase of the innings",
  country: "Host country",
  chase: "Batting first or chasing",
  vs_hand: "Batting hand",
  vs_hand_econ: "Batting hand",
};

export function dimensionTerm(t: Pick<TraitRow, "dimension" | "dimensionKey">): string {
  return DIMENSIONS[t.dimensionKey] ?? t.dimension;
}

/** The standard term for the measure behind a strength or weakness. */
export function metricTerm(t: Pick<TraitRow, "discipline" | "metric" | "metricLabel">): string {
  return METRICS[t.discipline][t.metric] ?? t.metricLabel;
}
