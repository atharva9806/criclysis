/**
 * Plain-language sentences for strengths and weaknesses.
 *
 * The pipeline stores a precise sentence with every claim (TraitRow.text),
 * written for readers who know the method. This module writes the same claim
 * in everyday words from the claim's own fields, so nothing new is computed:
 * the situation, what the player does differently there, their figure there
 * against their overall figure, and how unusual that change is among
 * comparable players.
 */
import type { TraitRow } from "@/lib/contract/db";
import { num } from "@/lib/format";

type Phrase = {
  /** The figure with its unit, e.g. "149.1 runs per 100 balls". */
  unit: (v: string) => string;
  better: string;
  worse: string;
  digits: number;
};

// Decimals follow the pipeline's sentence (analyze._format_value), except balls
// per dismissal, which gets one decimal so a gap such as 12.8 against 14.2 shows.
const BATTING: Record<string, Phrase> = {
  strike_rate: { unit: (v) => `${v} runs per 100 balls`, better: "score faster", worse: "score more slowly", digits: 1 },
  average: { unit: (v) => `${v} runs per dismissal`, better: "make more runs before getting out", worse: "get out more cheaply", digits: 1 },
  balls_per_dismissal: { unit: (v) => `${v} balls per dismissal`, better: "last longer before getting out", worse: "get out sooner", digits: 1 },
};

const BOWLING: Record<string, Phrase> = {
  economy: { unit: (v) => `${v} runs per over`, better: "give away fewer runs", worse: "give away more runs", digits: 2 },
  average: { unit: (v) => `${v} runs per wicket`, better: "take wickets more cheaply", worse: "pay more for each wicket", digits: 1 },
  strike_rate: { unit: (v) => `a wicket every ${v} balls`, better: "take wickets more often", worse: "take wickets less often", digits: 1 },
};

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
    case "vs_hand":
    case "vs_hand_econ":
      return `To ${lowerFirst(t.subject)}`;
    default:
      return t.subject;
  }
}

/**
 * "At the death (overs 41-50), they score faster: 149.1 runs per 100 balls,
 * against 94.7 overall. That gain is bigger than 96% of comparable batters
 * make here."
 *
 * The share is rounded down, so the sentence never claims more than the
 * percentile does. A metric this module doesn't know keeps the stored text.
 */
export function plainClaim(t: TraitRow): string {
  const phrase = (t.discipline === "batting" ? BATTING : BOWLING)[t.metric];
  if (!phrase) return t.text;
  const strength = t.kind === "strength";
  const here = phrase.unit(num(t.value, phrase.digits));
  const overall = t.baseline !== null && Number.isFinite(t.baseline) ? `, against ${num(t.baseline, phrase.digits)} overall` : "";
  const who = t.discipline === "batting" ? "batters" : "bowlers";
  const share = Math.max(0, Math.min(99, Math.floor(strength ? t.percentile : 100 - t.percentile)));
  const rank = strength
    ? `That gain is bigger than ${share}% of comparable ${who} make here.`
    : `That drop is bigger than ${share}% of comparable ${who} show here.`;
  return `${claimSituation(t)}, they ${strength ? phrase.better : phrase.worse}: ${here}${overall}. ${rank}`;
}
