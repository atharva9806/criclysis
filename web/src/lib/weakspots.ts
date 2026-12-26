/**
 * Where a player is weakest: against what (the ball, or the batter), on what
 * kind of ground and in which country.
 *
 * The lowest raw figure is usually just the smallest sample, so the answer
 * comes from, in this order:
 *
 * 1. The stored claims, in the pipeline's own order: how unusual the change
 *    is among comparable players, weighted by the sample behind it.
 *    A medium or high confidence claim goes before a low one.
 * 2. When there is no such claim, the player's own splits with at least the
 *    claim gate of balls. Each is pulled towards the player's overall figure
 *    by its sample size, as the pipeline does, and the biggest change wins if
 *    it is still at least LEVEL.
 *
 * A situation that cuts both ways is never called a weak spot or a strong one:
 * the player makes up for it on the other measure, by half as much or more
 * (a batter who averages 41% less at the death but scores 57% faster).
 */
import { LEVEL, gain } from "@/lib/breakdown";
import { claimSituation, doesWords } from "@/lib/claims";
import type { PlanClaim, PlanMetric, PlanRow, RowsByDimension } from "@/lib/plan";

export type Aspect = "kind" | "ground" | "country";

const ASPECTS: { key: Aspect; dimensions: string[] }[] = [
  { key: "kind", dimensions: ["type", "family", "phase", "hand", "batOrder"] },
  { key: "ground", dimensions: ["groundAssist", "groundScoring"] },
  { key: "country", dimensions: ["country"] },
];

export type Spot = {
  /** PlanRow.key of the split. */
  row: string;
  /** "In the powerplay (overs 1-10)" */
  situation: string;
  /** "Powerplay (1-10)" */
  label: string;
  value: number;
  balls: number;
  /** Set for a stored claim, which is compared with similar players; null for the player's own record only. */
  confidence: PlanClaim["confidence"] | null;
};

export type WeakSpot = {
  aspect: Aspect;
  /** What the three figures measure; `overall` is the player's figure over every ball. */
  metric: PlanMetric;
  weakest: (Spot & { summary: string }) | null;
  strongest: Spot | null;
  /** The next weak spots on the same measure. */
  also: Spot[];
  /** Further from the overall figure than a claimed weak spot, which the pipeline ranks lower because it is less unusual among comparable players. */
  bigger: Spot | null;
  /** Why there is no weakest, as the end of a sentence. */
  none: string | null;
};

type Input = {
  discipline: "batting" | "bowling";
  name: string;
  /** Weaknesses and strengths in the pipeline's order. */
  attack: PlanClaim[];
  avoid: PlanClaim[];
  rows: RowsByDimension;
  metrics: PlanMetric[];
  gate: number;
};

/** What a player could be making up for: runs against wickets. */
const OTHER: Record<string, Record<string, string>> = {
  batting: { average: "strikeRate", strikeRate: "average" },
  bowling: { average: "economy", economy: "average", strikeRate: "economy" },
};

const madeUp = (change: number, other: number) => Math.abs(other) >= Math.abs(change) / 2;

/** The measure to read next to this one, e.g. strike rate next to the batting average. */
export function partner(metric: PlanMetric, discipline: "batting" | "bowling", metrics: PlanMetric[]): PlanMetric | null {
  return metrics.find((m) => m.key === OTHER[discipline][metric.key]) ?? null;
}

/** Splits big enough to judge, by change on `metric`, worst first, without those where the other measure goes the opposite way by half as much or more. */
function ranked(rows: PlanRow[], metric: PlanMetric, { discipline, metrics, gate }: Pick<Input, "discipline" | "metrics" | "gate">): { row: PlanRow; gain: number }[] {
  const other = partner(metric, discipline, metrics);
  return rows
    .flatMap((row) => {
      const g = row.balls >= gate ? gain(row, metric, discipline) : null;
      if (g === null) return [];
      const o = other ? (gain(row, other, discipline) ?? 0) : 0;
      return g * o < 0 && madeUp(g, o) ? [] : [{ row, gain: g }];
    })
    .sort((a, b) => a.gain - b.gain);
}

/** The clear weak spot among these splits by the player's own record, or null. */
export function weakestRow(rows: PlanRow[], metric: PlanMetric, side: Pick<Input, "discipline" | "metrics" | "gate">): PlanRow | null {
  const [worst] = ranked(rows, metric, side);
  return worst && worst.gain <= -LEVEL ? worst.row : null;
}

const DIMENSION_KEY: Record<string, string> = { type: "vs_type", family: "vs_family", hand: "vs_hand", batOrder: "bat_order", groundAssist: "ground_assist", groundScoring: "ground_scoring" };

const fromRow = (r: PlanRow, m: PlanMetric): Spot => ({
  row: r.key,
  situation: claimSituation({ dimensionKey: DIMENSION_KEY[r.dimension] ?? r.dimension, subject: r.label, subjectKey: r.key.slice(r.dimension.length + 1) }),
  label: r.label,
  value: r.values[m.key]!,
  balls: r.balls,
  confidence: null,
});
const fromClaim = (c: PlanClaim): Spot => ({ row: c.row, situation: c.situation, label: c.label, value: c.figures.here, balls: c.balls, confidence: c.confidence });

/** The claim to lead with; for its situation, the average says more than the strike rate or economy rate alone. */
function lead(claims: PlanClaim[]): PlanClaim | null {
  const first = claims.find((c) => c.confidence !== "low") ?? claims[0];
  return first ? (claims.find((c) => c.row === first.row && c.metric === "average") ?? first) : null;
}

/** Claims without an opposite one about the same situation that is at least half as big. */
function clean(claims: PlanClaim[], opposite: PlanClaim[]): PlanClaim[] {
  return claims.filter((c) => !opposite.some((o) => o.row === c.row && (c.change === null || o.change === null || madeUp(c.change, o.change))));
}

const joinWords = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);

/** One entry per aspect this build has anything for. */
export function weakSpots(input: Input): WeakSpot[] {
  const { discipline, name, metrics, gate } = input;
  return ASPECTS.flatMap(({ key: aspect, dimensions }): WeakSpot[] => {
    const rows = dimensions.flatMap((d) => input.rows[d] ?? []);
    const about = (cs: PlanClaim[]) => cs.filter((c) => dimensions.includes(c.dimension) && metrics.some((m) => m.key === c.metric));
    if (!rows.length && !about([...input.attack, ...input.avoid]).length) return [];

    const [weak, strong] = [clean(about(input.attack), about(input.avoid)), clean(about(input.avoid), about(input.attack))];
    const weakest = lead(weak);
    const best = lead(weakest ? strong.filter((c) => c.metric === weakest.metric) : strong);
    // A claim decides the measure. Without one it is the average, which the pipeline judges grounds, countries and bowling types by.
    const chosen = weakest ?? best;
    const base = metrics.find((m) => m.key === (chosen?.metric ?? "average"))!;
    const metric = { ...base, overall: chosen?.figures.overall ?? base.overall };

    const mine = ranked(rows, metric, input);
    const lows = mine.filter((x) => x.gain <= -LEVEL);
    const highs = mine.filter((x) => x.gain >= LEVEL).reverse();

    const summary = weakest
      ? `${name} ${joinWords(weak.filter((c) => c.row === weakest.row).map((c) => lowerFirst(c.does)))}.`
      : `${name} ${doesWords(discipline, METRIC[metric.key], false)}.`;
    const spot = weakest ? fromClaim(weakest) : lows[0] ? fromRow(lows[0].row, metric) : null;
    const next = weakest ? weak.filter((c) => c.metric === weakest.metric && c.row !== weakest.row).map(fromClaim) : lows.slice(1).map((x) => fromRow(x.row, metric));
    const change = weakest ? mine.find((x) => x.row.key === weakest.row)?.gain : undefined;
    const bigger = change === undefined ? undefined : lows.find((x) => x.gain < change && !next.some((n) => n.row === x.row.key));
    const top = best ? fromClaim(best) : highs[0] ? fromRow(highs[0].row, metric) : null;
    return [{ aspect, metric, weakest: spot && { ...spot, summary }, strongest: top, also: next.slice(0, 2), bigger: bigger ? fromRow(bigger.row, metric) : null, none: spot ? null : whyNone(rows, metric, gate, name) }];
  });
}

const METRIC: Record<string, string> = { average: "average", strikeRate: "strike_rate", economy: "economy" };

function whyNone(rows: PlanRow[], metric: PlanMetric, gate: number, name: string): string {
  const enough = rows.filter((r) => r.balls >= gate);
  if (!enough.length) return `nothing has the ${gate} balls it takes to judge yet.`;
  if (metric.overall === null) return `there is no overall ${metric.label.toLowerCase()} to compare with yet.`;
  if (enough.length === 1) return `only one has the ${gate} balls it takes to judge: ${enough[0].label}.`;
  return `of ${enough.length} with at least ${gate} balls, none is clearly worse than ${name} overall.`;
}
