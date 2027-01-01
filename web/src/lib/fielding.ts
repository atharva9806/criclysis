/**
 * What the scorecards say about a player in the field (pipeline/fielding.py).
 * Cricsheet names who took each catch, stumping and run-out, and nothing else:
 * no drops, no runs saved, no positions, and not who kept wicket.
 */
import { isShown } from "./career";
import type { FieldingRow } from "./contract/db";
import type { CareerRecord, Fmt } from "./contract/pipeline";

/** Innings in the field before a player is ranked; min_innings_fielded in pipeline/config.py. */
export const MIN_INNINGS_FIELDED = 50;
/** As for batting and bowling traits: the top and bottom three in ten. */
const HIGH = 70;
const LOW = 30;

const FORMATS: Fmt[] = ["test", "odi", "t20i"];
const listedKeeper = (role: string | null) => /^wicketkeeper/i.test(role ?? "");

/** "both" for someone listed as something else who has also made a stumping: nobody can say which catches were taken with the gloves on. */
export type Job = "keeper" | "fielder" | "both";

export function jobOf(role: string | null, rows: FieldingRow[]): Job {
  if (listedKeeper(role) || rows.some((r) => r.keeper)) return "keeper";
  return rows.some((r) => r.stumpings > 0) ? "both" : "fielder";
}

/** What the ranking counts: catches, with stumpings for a keeper. */
export const counted = (r: FieldingRow) => r.catches + (r.keeper ? r.stumpings : 0);

export const perInnings = (r: FieldingRow) => (r.innings ? counted(r) / r.innings : null);

export function verdict(r: FieldingRow): "more" | "usual" | "fewer" | null {
  if (!r.rank) return null;
  return r.rank.percentile >= HIGH ? "more" : r.rank.percentile <= LOW ? "fewer" : "usual";
}

export type FieldingTotal = Pick<FieldingRow, "matches" | "innings" | "catches" | "caughtBowled" | "stumpings" | "runOuts" | "most">;

export function fieldingTotal(rows: FieldingRow[]): FieldingTotal {
  const sum = (k: keyof FieldingTotal) => rows.reduce((s, r) => s + r[k], 0);
  return {
    matches: sum("matches"), innings: sum("innings"), catches: sum("catches"), caughtBowled: sum("caughtBowled"),
    stumpings: sum("stumpings"), runOuts: sum("runOuts"), most: Math.max(0, ...rows.map((r) => r.most)),
  };
}

export type WholeCareer = { format: Fmt; matches: number | null; catches: number; stumpings: number | null };

/** The formats where the career record on Wikipedia is shown and has more catches or stumpings than our matches do. */
export function wholeCareer(record: CareerRecord | null, rows: FieldingRow[]): WholeCareer[] {
  return FORMATS.flatMap((format) => {
    const r = record?.formats[format];
    if (!isShown(r) || r.catches === null) return [];
    const own = rows.find((x) => x.format === format);
    if (r.catches <= (own?.catches ?? -1) && (r.stumpings ?? 0) <= (own?.stumpings ?? 0)) return [];
    return [{ format, matches: r.theirs?.matches ?? r.matches, catches: r.catches, stumpings: r.stumpings }];
  });
}
