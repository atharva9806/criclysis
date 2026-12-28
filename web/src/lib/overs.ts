/**
 * Where in an innings a player bats, scores and gets out, or bowls, concedes
 * and takes wickets: every ball by its over. A map of when, not of where: our
 * data does not say where a ball pitched or where it was hit.
 */
import type { SplitRow } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";

const range = (from: number, to: number, size: number) => Array.from({ length: Math.ceil((to - from + 1) / size) }, (_, i) => `${from + i * size}-${from + (i + 1) * size - 1}`);
/** The columns, in order, as the pipeline names them (pipeline/metrics/player.py, over_band). */
export const OVER_BANDS: Record<Fmt, string[]> = {
  test: [...range(1, 80, 10), "81+"],
  odi: range(1, 50, 5),
  t20i: Array.from({ length: 20 }, (_, i) => String(i + 1)),
};

/** A rate from fewer balls than this says little, so it is not coloured. */
export const FEW_BALLS = 30;

export type OverCell = {
  band: string;
  balls: number;
  runs: number;
  /** Dismissals while facing, or the bowler's wickets. */
  outs: number;
  /** Shares of the player's own totals, in percent. */
  share: { balls: number; runs: number; outs: number };
  /** Runs per 100 balls for a batter, runs an over for a bowler; null without a ball. */
  rate: number | null;
  few: boolean;
};

export type OverMap = { discipline: "batting" | "bowling"; fmt: Fmt; cells: OverCell[]; balls: number; runs: number; outs: number };

/** Every column, also those without a ball. Null when nothing is stored: a player who never batted or bowled, or a build from before the count. */
export function overMap(rows: readonly SplitRow[], discipline: "batting" | "bowling", fmt: Fmt): OverMap | null {
  const mine = rows.filter((r) => r.discipline === discipline && r.dimension === "over");
  const total = mine.reduce((s, r) => ({ balls: s.balls + r.balls, runs: s.runs + r.runs, outs: s.outs + ((discipline === "batting" ? r.outs : r.wickets) ?? 0) }), { balls: 0, runs: 0, outs: 0 });
  if (!total.balls) return null;
  const pct = (n: number, of: number) => (of ? (100 * n) / of : 0);
  const cells = OVER_BANDS[fmt].map((band): OverCell => {
    const r = mine.find((x) => x.subject === band);
    const [balls, runs, outs] = [r?.balls ?? 0, r?.runs ?? 0, (discipline === "batting" ? r?.outs : r?.wickets) ?? 0];
    return { band, balls, runs, outs, share: { balls: pct(balls, total.balls), runs: pct(runs, total.runs), outs: pct(outs, total.outs) }, rate: balls ? (runs / balls) * (discipline === "batting" ? 100 : 6) : null, few: balls < FEW_BALLS };
  });
  return { discipline, fmt, cells, ...total };
}

export type HeatRow = { key: "runs" | "balls" | "rate" | "outs"; label: string; short: string; /** 0 to 1, how dark; null when there is nothing or too little to colour. */ heat: (number | null)[]; text: string[] };

const whole = (n: number) => String(Math.round(n));
/** The three rows of the map. Shares are coloured from nothing to the most; a rate from the lowest to the highest. */
export function heatRows(m: OverMap): HeatRow[] {
  const bat = m.discipline === "batting";
  const share = (key: "runs" | "balls" | "outs"): Pick<HeatRow, "heat" | "text"> => {
    const most = Math.max(...m.cells.map((c) => c.share[key]));
    return { heat: m.cells.map((c) => (c[key] && most ? c.share[key] / most : null)), text: m.cells.map((c) => (c[key] ? `${c.share[key] < 0.5 ? "<1" : whole(c.share[key])}%` : "–")) };
  };
  const rates = m.cells.flatMap((c) => (c.rate !== null && !c.few ? [c.rate] : []));
  const [low, high] = [Math.min(...rates), Math.max(...rates)];
  const rate = {
    heat: m.cells.map((c) => (c.rate === null || c.few ? null : high > low ? 0.12 + (0.88 * (c.rate - low)) / (high - low) : 0.5)),
    text: m.cells.map((c) => (c.rate === null ? "–" : bat ? whole(c.rate) : c.rate.toFixed(1))),
  };
  return [
    bat ? { key: "runs", label: "Share of runs", short: "Runs", ...share("runs") } : { key: "balls", label: "Share of balls bowled", short: "Balls", ...share("balls") },
    { key: "rate", label: bat ? "Strike rate" : "Runs an over", short: bat ? "SR" : "Econ", ...rate },
    { key: "outs", label: bat ? "Share of dismissals" : "Share of wickets", short: bat ? "Out" : "Wkts", ...share("outs") },
  ];
}

/** "in overs 31-35", "in over 19", "after over 80" */
export const inOvers = (band: string): string => (band.endsWith("+") ? `after over ${Number(band.slice(0, -1)) - 1}` : `in ${band.includes("-") ? "overs" : "over"} ${band}`);

const most = <T,>(xs: readonly T[], by: (x: T) => number): T | undefined => [...xs].sort((a, b) => by(b) - by(a))[0];

/** The map in one or two sentences, only from what is counted. */
export function overHeadline(m: OverMap, name: string): string {
  const bat = m.discipline === "batting";
  const judged = m.cells.filter((c) => !c.few && c.rate !== null);
  const volume = most(m.cells, (c) => (bat ? c.runs : c.balls))!;
  const first = bat
    ? m.runs ? `${name} has made the most runs ${inOvers(volume.band)}: ${whole(volume.share.runs)}% of them all` : `${name} has not scored a run here`
    : `${name} has bowled the most ${inOvers(volume.band)}: ${whole(volume.share.balls)}% of all balls`;
  const outs = most(m.cells, (c) => c.outs)!;
  const second = m.outs >= 5 ? `${bat ? "Most dismissals came" : "Most wickets came"} ${inOvers(outs.band)} (${outs.outs} of ${m.outs})` : null;
  const pick = judged.length > 1 ? most(judged, (c) => (bat ? c.rate! : -c.rate!))! : null;
  const third = pick ? (bat ? `the scoring was fastest ${inOvers(pick.band)} (${whole(pick.rate!)} runs per 100 balls)` : `runs were hardest to get ${inOvers(pick.band)} (${pick.rate!.toFixed(1)} an over)`) : null;
  const rest = [second, third].filter((x) => x !== null).join(", and ");
  return `${first}.${rest ? ` ${rest[0].toUpperCase()}${rest.slice(1)}.` : ""}`;
}
