/**
 * Plain-language sentences for strengths and weaknesses.
 *
 * The pipeline stores a precise sentence with every claim (TraitRow.text),
 * written for readers who know the method. This module writes the same claim
 * from the claim's own fields, so nothing new is computed: the situation, what
 * the player does differently there in everyday words, the figure behind it in
 * the usual cricket term against their overall figure, and how unusual that
 * change is among comparable players.
 */
import type { TraitRow } from "@/lib/contract/db";
import { num } from "@/lib/format";

type Phrase = {
  /** The measure on its own, e.g. "Strike rate". Its meaning is in lib/glossary.ts. */
  name: string;
  /** The figure with its measure, e.g. "strike rate 149.1". */
  unit: (v: string) => string;
  better: string;
  worse: string;
  digits: number;
};

// Decimals follow the pipeline's sentence (analyze._format_value), except balls
// per dismissal, which gets one decimal so a gap such as 12.8 against 14.2 shows.
const BATTING: Record<string, Phrase> = {
  strike_rate: { name: "Strike rate", unit: (v) => `strike rate ${v}`, better: "scores faster", worse: "scores more slowly", digits: 1 },
  average: { name: "Batting average", unit: (v) => `batting average ${v}`, better: "makes more runs before getting out", worse: "gets out more cheaply", digits: 1 },
  balls_per_dismissal: { name: "Balls per dismissal", unit: (v) => `${v} balls per dismissal`, better: "lasts longer before getting out", worse: "gets out sooner", digits: 1 },
};

const BOWLING: Record<string, Phrase> = {
  economy: { name: "Economy rate", unit: (v) => `economy rate ${v}`, better: "gives away fewer runs", worse: "gives away more runs", digits: 2 },
  average: { name: "Bowling average", unit: (v) => `bowling average ${v}`, better: "takes wickets more cheaply", worse: "pays more for each wicket", digits: 1 },
  strike_rate: { name: "Bowling strike rate", unit: (v) => `bowling strike rate ${v}`, better: "takes wickets more often", worse: "takes wickets less often", digits: 1 },
};

/** "gets out more cheaply" and the like: what a better or worse figure means for the player. */
export function doesWords(discipline: "batting" | "bowling", metric: string, better: boolean): string | null {
  const p = (discipline === "batting" ? BATTING : BOWLING)[metric];
  return p ? (better ? p.better : p.worse) : null;
}

const PHASE_WORDS: Record<string, string> = {
  powerplay: "In the powerplay",
  middle: "In the middle overs",
  death: "At the death",
  new_ball: "With the new ball",
  old_ball: "With the old ball",
  second_new: "With the second new ball",
};

const ENTRY_WORDS: Record<string, string> = {
  new: "When new at the crease",
  settling: "While settling in",
  set: "Once set",
};

const GROUND_WORDS: Record<string, string> = {
  pace: "At pace-friendly grounds",
  spin: "At spin-friendly grounds",
  even: "At grounds that favour neither pace nor spin",
  high: "At high-scoring grounds",
  par: "At average-scoring grounds",
  low: "At low-scoring grounds",
};

const ORDER_WORDS: Record<string, string> = {
  top: "To the top order (1-3)",
  middle: "To the middle order (4-7)",
  tail: "To the lower order (8-11)",
};

const CHASE_WORDS: Record<string, string> = { chasing: "When chasing", setting: "When batting first" };

function lowerFirst(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

/** The bracketed part of a label: "Death (41-50)" -> "41-50". */
function bracket(label: string): string | null {
  const m = /\(([^)]+)\)\s*$/.exec(label);
  return m ? m[1] : null;
}

/** Where the claim applies, as the start of a sentence: "At the death (overs 41-50)". */
export function claimSituation(t: Pick<TraitRow, "dimensionKey" | "subject" | "subjectKey">): string {
  switch (t.dimensionKey) {
    case "vs_type":
    case "vs_type_sr":
      return `Against ${lowerFirst(t.subject)} bowling`;
    case "vs_family":
      return `Against ${lowerFirst(t.subject)}`;
    case "phase":
    case "phase_avg":
    case "phase_sr": {
      const words = PHASE_WORDS[t.subjectKey];
      const overs = bracket(t.subject);
      return words ? `${words}${overs ? ` (overs ${overs})` : ""}` : t.subject;
    }
    case "entry": {
      const words = ENTRY_WORDS[t.subjectKey];
      const balls = bracket(t.subject);
      return words ? `${words}${balls ? ` (${balls})` : ""}` : t.subject;
    }
    case "chase":
      return CHASE_WORDS[t.subjectKey] ?? t.subject;
    case "country":
      return `In ${t.subject}`;
    case "opposition":
      return `Against ${t.subject}`;
    case "ground_assist":
      return GROUND_WORDS[t.subjectKey] ?? t.subject;
    case "ground_scoring":
      return GROUND_WORDS[t.subjectKey] ?? t.subject;
    case "bat_order":
      return ORDER_WORDS[t.subjectKey] ?? t.subject;
    case "vs_hand":
    case "vs_hand_econ":
      return `To ${lowerFirst(t.subject)}`;
    default:
      return t.subject;
  }
}

export type ClaimParts = {
  /** "At the death (overs 41-50)" */
  situation: string;
  /** "scores faster" */
  does: string;
  /** "Strike rate" */
  measure: string;
  /** "strike rate 149.1" */
  here: string;
  /** The three figures at the measure's own precision: "149.1", "94.7", "104.0". */
  value: string;
  overall: string | null;
  typical: string | null;
  /** "That gain is bigger than 96% of comparable batters make here." */
  rank: string;
};

/**
 * The pieces of a claim in everyday words, or null for a measure this module
 * doesn't know. The share is rounded down, so the text never claims more than
 * the percentile does.
 */
export function claimParts(t: TraitRow): ClaimParts | null {
  const phrase = (t.discipline === "batting" ? BATTING : BOWLING)[t.metric];
  if (!phrase) return null;
  const strength = t.kind === "strength";
  const figure = (v: number | null) => (v !== null && Number.isFinite(v) ? num(v, phrase.digits) : null);
  const who = t.discipline === "batting" ? "batters" : "bowlers";
  const share = Math.max(0, Math.min(99, Math.floor(strength ? t.percentile : 100 - t.percentile)));
  return {
    situation: claimSituation(t),
    does: strength ? phrase.better : phrase.worse,
    measure: phrase.name,
    here: phrase.unit(num(t.value, phrase.digits)),
    value: num(t.value, phrase.digits),
    overall: figure(t.baseline),
    typical: figure(t.cohortMedian),
    rank: strength ? `That gain is bigger than ${share}% of comparable ${who} make here.` : `That drop is bigger than ${share}% of comparable ${who} show here.`,
  };
}

/**
 * "At the death (overs 41-50), Kohli scores faster: strike rate 149.1 against
 * 94.7 overall. That gain is bigger than 96% of comparable batters make here." `who` is the player's name as running text uses it
 * (lib/names.ts shortName). A measure this module doesn't know keeps the
 * stored text.
 */
export function plainClaim(t: TraitRow, who: string): string {
  const p = claimParts(t);
  if (!p) return t.text;
  return `${p.situation}, ${who} ${p.does}: ${p.here}${p.overall ? ` against ${p.overall} overall` : ""}. ${p.rank}`;
}
