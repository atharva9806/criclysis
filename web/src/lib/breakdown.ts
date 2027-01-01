/**
 * A player's record cut by ball (or batter), ground, country and opposition,
 * shaped for the diverging bars, the heatmap and the tables of
 * components/strategy/PlayerBreakdown.tsx.
 */
import type { PlanMetric, PlanRow, RowsByDimension } from "@/lib/plan";

export type HeatRow = { key: string; label: string; all: PlanRow | null; cells: (PlanRow | null)[] };
/** Bowling type (or the batter's hand) by phase; `all` holds the whole phase, and each row's `all` the whole type. */
export type Heat = { columns: string[]; all: (PlanRow | null)[]; rows: HeatRow[] };

export type RowGroup = { title: string; rows: PlanRow[] };
export type BreakdownView = {
  key: "kind" | "ground" | "country" | "opposition";
  label: string;
  groups: RowGroup[];
  /** Individual grounds, which are too many to draw one by one. */
  venues: PlanRow[];
  heat: Heat | null;
};

function heatOf(rows: RowsByDimension, by: "type" | "hand", phaseOrder: string[], gate: number): Heat | null {
  const cells = new Map((rows[`${by}Phase`] ?? []).map((r) => [r.key.slice(r.key.indexOf("|") + 1), r]));
  const kinds = rows[by] ?? [];
  const phases = phaseOrder.filter((p) => [...cells.keys()].some((k) => k.endsWith(`|${p}`)));
  if (![...cells.values()].some((r) => r.balls >= gate) || !kinds.length || phases.length < 2) return null;
  const phase = (p: string) => (rows.phase ?? []).find((r) => r.key === `phase|${p}`) ?? null;
  return {
    columns: phases.map((p) => phase(p)?.label ?? p),
    all: phases.map(phase),
    rows: kinds
      .map((k) => ({ key: k.key, label: k.label, all: k, cells: phases.map((p) => cells.get(`${k.key.slice(by.length + 1)}|${p}`) ?? null) }))
      .filter((r) => r.cells.some(Boolean)),
  };
}

/** The views this build has something for. A heatmap needs at least one pairing with `gate` balls. */
export function breakdownViews(rows: RowsByDimension, discipline: "batting" | "bowling", phaseOrder: string[], gate: number): BreakdownView[] {
  const bat = discipline === "batting";
  const group = (title: string, d: string): RowGroup[] => (rows[d]?.length ? [{ title, rows: rows[d] }] : []);
  const views: BreakdownView[] = [
    {
      key: "kind",
      label: bat ? "Ball" : "Batter",
      groups: bat ? [...group("Type of bowling", "type"), ...group("Phase of the innings", "phase"), ...group("Pace or spin", "family")] : [...group("Batting hand", "hand"), ...group("Batting order", "batOrder"), ...group("Phase of the innings", "phase")],
      venues: [],
      heat: heatOf(rows, bat ? "type" : "hand", phaseOrder, gate),
    },
    { key: "ground", label: "Ground", groups: [...group("What the ground helps", "groundAssist"), ...group("How freely runs come", "groundScoring")], venues: rows.venue ?? [], heat: null },
    { key: "country", label: "Country", groups: [...group("Country", "country"), ...group("Home or away", "home")], venues: [], heat: null },
    { key: "opposition", label: "Opposition", groups: group("Opponent", "opposition"), venues: [], heat: null },
  ];
  return views.filter((v) => v.groups.length || v.venues.length);
}

/**
 * The rows big enough to draw, weakest first on this measure, and the ones
 * that are too small. A batter who was never out has no average and goes
 * last; a bowler with no wicket goes first.
 */
export function rankRows(rows: PlanRow[], m: PlanMetric, gate: number): { ranked: PlanRow[]; small: PlanRow[] } {
  const worth = (r: PlanRow) => {
    const v = r.values[m.key];
    if (v === null || v === undefined) return m.higherIsBetter ? Infinity : -Infinity;
    return m.higherIsBetter ? v : -v;
  };
  return { ranked: rows.filter((r) => r.balls >= gate).sort((a, b) => worth(a) - worth(b) || 0), small: rows.filter((r) => r.balls < gate) };
}

/** Balls at which a split and the overall figure weigh the same: SHRINK_K_BAT and SHRINK_K_BOWL in pipeline/analyze.py. */
export const SHRINK_K = { batting: 200, bowling: 300 };

/** A split's figure pulled towards the overall one: with few balls it says little (stats.shrink in the pipeline). */
export function shrink(value: number, overall: number, balls: number, k: number): number {
  const w = balls / (balls + k);
  return w * value + (1 - w) * overall;
}

/** The sample-adjusted change from the overall figure as a share of it; above 0 is better for the player. */
export function gain(r: PlanRow, m: PlanMetric, discipline: "batting" | "bowling"): number | null {
  const v = r.values[m.key];
  if (v === null || v === undefined || !m.overall) return null;
  const change = (shrink(v, m.overall, r.balls, SHRINK_K[discipline]) - m.overall) / m.overall;
  return m.higherIsBetter ? change : -change;
}

/**
 * The `n` weakest and strongest of a long ranked list, each with its extreme
 * first; null when it is short enough to show whole. With this many splits
 * the lowest figures are mostly luck, so the ends are picked by the
 * sample-adjusted change.
 */
export function ends(ranked: PlanRow[], n: number, m: PlanMetric, discipline: "batting" | "bowling"): { weakest: PlanRow[]; strongest: PlanRow[] } | null {
  if (ranked.length <= 2 * n) return null;
  // Never out, or no wicket: as far along as a figure can be, as in rankRows.
  const order = new Map(ranked.map((r) => [r, r.values[m.key] === null ? (m.higherIsBetter ? Infinity : -Infinity) : (gain(r, m, discipline) ?? 0)]));
  const adjusted = [...ranked].sort((a, b) => order.get(a)! - order.get(b)! || 0);
  const pick = (rows: PlanRow[]) => ranked.filter((r) => rows.includes(r));
  return { weakest: pick(adjusted.slice(0, n)), strongest: pick(adjusted.slice(-n)).reverse() };
}

export type Diverging = { centre: number; at: (v: number) => number };

/**
 * Places figures on 0-1 with the overall figure at `centre` and better for
 * the player always to the right. The scale reaches at least 10% either side
 * of the overall figure, so near-identical figures don't look far apart.
 */
export function divergingScale(m: PlanMetric, values: number[]): Diverging | null {
  if (!m.overall) return null;
  const overall = m.overall;
  const gain = (v: number) => (m.higherIsBetter ? v - overall : overall - v);
  const lo = Math.min(-0.1 * overall, ...values.map(gain));
  const hi = Math.max(0.1 * overall, ...values.map(gain));
  return { centre: -lo / (hi - lo), at: (v) => (gain(v) - lo) / (hi - lo) };
}

/** Changes smaller than this share of the overall figure are level: min_effect in pipeline/config.py. */
export const LEVEL = 0.04;

/** How far a figure is from the overall one, for the colours: -2 much worse (20% or more), -1 worse, 0 about level, 1 better, 2 much better. */
export function changeStep(v: number | null, m: PlanMetric): -2 | -1 | 0 | 1 | 2 {
  if (v === null || !m.overall) return 0;
  const change = ((v - m.overall) / m.overall) * (m.higherIsBetter ? 1 : -1);
  if (Math.abs(change) < LEVEL) return 0;
  return change < 0 ? (change <= -0.2 ? -2 : -1) : change >= 0.2 ? 2 : 1;
}
