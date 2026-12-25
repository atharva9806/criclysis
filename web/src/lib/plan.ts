/**
 * A player's game plan, shaped for the interactive Strategy page.
 *
 * Everything here is arranged from what the pipeline stored: the claims, the
 * gated splits and the career row. The only arithmetic is the change between
 * two stored figures and rates from stored counts (lib/metrics.ts).
 */
import type { CareerRow, PlayerDossier, SplitRow, TraitRow } from "@/lib/contract/db";
import { claimParts } from "@/lib/claims";
import { capitalise, int, num, plural } from "@/lib/format";
import { batRates, bowlRates } from "@/lib/metrics";

export type PlanGroup = "bowling" | "overs" | "innings" | "batter" | "place";

export const GROUP_LABEL: Record<PlanGroup, string> = {
  bowling: "Type of bowling",
  overs: "Overs",
  innings: "Stage of innings",
  batter: "Batter's hand",
  place: "Venue and opponent",
};

const GROUP_OF: Record<string, PlanGroup> = {
  vs_type: "bowling",
  vs_type_sr: "bowling",
  vs_family: "bowling",
  phase: "overs",
  phase_avg: "overs",
  phase_sr: "overs",
  entry: "innings",
  chase: "innings",
  vs_hand: "batter",
  vs_hand_econ: "batter",
};
const GROUP_ORDER: PlanGroup[] = ["overs", "bowling", "batter", "innings", "place"];
/** What a captain chooses: who bowls, and when. */
const CHOSEN: PlanGroup[] = ["overs", "bowling", "batter"];

export type PlanClaim = {
  id: string;
  /** attack: where this player does worse than usual; avoid: where they do better. */
  kind: "attack" | "avoid";
  group: PlanGroup;
  situation: string;
  /** "Gets out more cheaply" */
  does: string;
  measure: string;
  /** "35.0 runs per dismissal" */
  here: string;
  figures: { here: number; overall: number | null; typical: number };
  text: { here: string; overall: string | null; typical: string | null };
  /** Percent change from the player's own overall figure, e.g. -41; null without one. */
  change: number | null;
  rank: string;
  /** Set when "worse than usual" is still better than typical, or the reverse. */
  context: string | null;
  /** The opposite claim about the same situation, when there is one. */
  mixed: string | null;
  confidence: TraitRow["confidence"];
  sample: string;
};

export type PlanHeadline = { situation: string; summary: string; claims: PlanClaim[] };

export type PlanMetric = { key: string; label: string; suffix: string; digits: number; higherIsBetter: boolean; overall: number | null };
export type PlanBar = { key: string; label: string; balls: number; values: Record<string, number | null> };
export type PlanChart = { key: string; title: string; shape: "bars" | "columns"; rows: PlanBar[] };

export type MapPoint = { key: string; n: number; label: string; balls: number; x: number; y: number; zone: "attack" | "avoid" | "mixed" };
export type MapView = { key: "kind" | "phase"; label: string; points: MapPoint[]; missing: string[] };
/**
 * The splits by scoring rate and by how hard the player is to get out (or how
 * often they take wickets). Phases and bowling types are separate views: the
 * death overs' scoring rate would squeeze the bowling types into one spot.
 */
export type PlanMap = { x: PlanMetric; y: PlanMetric; views: MapView[] };

export type PlanSide = {
  discipline: "batting" | "bowling";
  attack: PlanClaim[];
  avoid: PlanClaim[];
  groups: PlanGroup[];
  bestAttack: PlanHeadline | null;
  biggestDanger: PlanHeadline | null;
  metrics: PlanMetric[];
  charts: PlanChart[];
  map: PlanMap | null;
};

/** "gets out more cheaply" + "scores more slowly" -> "gets out more cheaply and scores more slowly". */
function joinWords(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function toClaim(t: TraitRow, name: string, others: TraitRow[]): PlanClaim | null {
  const p = claimParts(t);
  if (!p) return null;
  const good = t.kind === "strength";
  const better = t.higherIsBetter ? t.value > t.cohortMedian : t.value < t.cohortMedian;
  const differs = p.typical !== null && p.typical !== p.value;
  const who = t.discipline === "batting" ? "batter" : "bowler";
  const opposite = others.map(claimParts).filter((o) => o !== null && o.situation === p.situation);
  return {
    id: `${t.discipline}-${t.kind}-${t.rank}`,
    kind: good ? "avoid" : "attack",
    group: GROUP_OF[t.dimensionKey] ?? "place",
    situation: p.situation,
    does: capitalise(p.does),
    measure: p.measure,
    here: p.here,
    figures: { here: t.value, overall: t.baseline, typical: t.cohortMedian },
    text: { here: p.value, overall: p.overall, typical: p.typical },
    change: t.baseline ? (100 * (t.value - t.baseline)) / t.baseline : null,
    rank: p.rank,
    context:
      differs && !good && better
        ? `Even so, this is still better than the typical comparable ${who} here (${p.typical}).`
        : differs && good && !better
          ? `Even so, the typical comparable ${who} does better here (${p.typical}).`
          : null,
    mixed: opposite.length ? `Cuts both ways: here, ${name} also ${joinWords(opposite.map((o) => `${o!.does} (${o!.here}${o!.overall ? `, against ${o!.overall} overall` : ""})`))}.` : null,
    confidence: t.confidence,
    sample: `Based on ${plural(t.balls, "ball")} · ${t.confidence} confidence`,
  };
}

/**
 * The one situation to lead with: the pipeline's highest-ranked claim that a
 * captain can act on (overs, type of bowling, the batter's hand) and that
 * doesn't cut both ways, preferring one with more than a low-confidence
 * sample. Failing that, any that doesn't cut both ways. `claims` are in the
 * pipeline's order, most unusual first.
 */
export function headline(claims: PlanClaim[], name: string): PlanHeadline | null {
  const clean = claims.filter((c) => !c.mixed);
  const chosen = clean.filter((c) => CHOSEN.includes(c.group));
  const lead = chosen.find((c) => c.confidence !== "low") ?? chosen[0] ?? clean[0];
  if (!lead) return null;
  const same = clean.filter((c) => c.situation === lead.situation);
  return { situation: lead.situation, summary: `${name} ${joinWords(same.map((c) => c.does[0].toLowerCase() + c.does.slice(1)))}.`, claims: same };
}

/** Biggest change first, so the bars read as a ranking; claims without a change go last. */
const bySize = (claims: PlanClaim[]) => [...claims].sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0));

const sum = (rows: SplitRow[], f: (r: SplitRow) => number | null) => rows.reduce((n, r) => n + (f(r) ?? 0), 0);

/**
 * Overall rates from phase counts, but only when the phases cover the whole
 * career: a phase below the sample gate isn't stored, and then they don't.
 */
function batTotals(phases: SplitRow[], career: CareerRow | null) {
  if (!phases.length || sum(phases, (r) => r.balls) !== career?.balls || sum(phases, (r) => r.runs) !== career?.runs) return null;
  return batRates({ balls: sum(phases, (r) => r.balls), runs: sum(phases, (r) => r.runs), outs: sum(phases, (r) => r.outs), dots: sum(phases, (r) => r.dots), fours: 0, sixes: 0 });
}
function bowlTotals(phases: SplitRow[], career: CareerRow | null) {
  if (!phases.length || sum(phases, (r) => r.balls) !== career?.bowlBalls) return null;
  return bowlRates({ balls: sum(phases, (r) => r.balls), runs: sum(phases, (r) => r.runs), wickets: sum(phases, (r) => r.wickets), dots: sum(phases, (r) => r.dots), fours: 0, sixes: 0 });
}

const baseline = (claims: TraitRow[], metric: string) => claims.find((c) => c.metric === metric && c.baseline !== null)?.baseline ?? null;

function battingMetrics(b: NonNullable<PlayerDossier["batting"]>, career: CareerRow | null): PlanMetric[] {
  const all = batTotals(b.byPhase, career);
  const claims = [...b.attack, ...b.avoid];
  const balls = career?.balls ?? 0;
  const boundaries = career?.fours != null && career.sixes != null && balls ? (100 * (career.fours + career.sixes)) / balls : null;
  return [
    { key: "average", label: "Runs per dismissal", suffix: "", digits: 1, higherIsBetter: true, overall: baseline(claims, "average") ?? all?.average ?? null },
    { key: "strikeRate", label: "Runs per 100 balls", suffix: "", digits: 1, higherIsBetter: true, overall: career?.batSr ?? null },
    { key: "boundaryPct", label: "Balls hit for 4 or 6", suffix: "%", digits: 1, higherIsBetter: true, overall: boundaries },
    { key: "dotPct", label: "Dot balls", suffix: "%", digits: 1, higherIsBetter: false, overall: all?.dotPct ?? null },
  ];
}

function bowlingMetrics(b: NonNullable<PlayerDossier["bowling"]>, career: CareerRow | null): PlanMetric[] {
  const all = bowlTotals(b.byPhase, career);
  return [
    { key: "economy", label: "Runs per over", suffix: "", digits: 2, higherIsBetter: false, overall: career?.bowlEcon ?? null },
    { key: "average", label: "Runs per wicket", suffix: "", digits: 1, higherIsBetter: false, overall: career?.bowlAvg ?? null },
    { key: "strikeRate", label: "Balls per wicket", suffix: "", digits: 1, higherIsBetter: false, overall: career?.bowlSr ?? null },
    { key: "dotPct", label: "Dot balls", suffix: "%", digits: 1, higherIsBetter: true, overall: all?.dotPct ?? null },
  ];
}

const bar =
  (label: (r: SplitRow) => string) =>
  (r: SplitRow): PlanBar => ({
    key: `${r.dimension}|${r.subject}`,
    label: label(r),
    balls: r.balls,
    values: { average: r.average, strikeRate: r.strikeRate, economy: r.economy, dotPct: r.dotPct, boundaryPct: r.boundaryPct },
  });

/** How a figure compares with the overall one at the precision shown: 1 better for the player, -1 worse, 0 level. */
export function versusOverall(v: number, m: PlanMetric): -1 | 0 | 1 {
  if (m.overall === null || num(v, m.digits) === num(m.overall, m.digits)) return 0;
  return v > m.overall === m.higherIsBetter ? 1 : -1;
}

function toView(key: MapView["key"], label: string, rows: PlanBar[], x: PlanMetric, y: PlanMetric): MapView {
  const points: MapPoint[] = [];
  const missing: string[] = [];
  for (const r of rows) {
    const [vx, vy] = [r.values[x.key], r.values[y.key]];
    if (vx === null || vy === null) {
      missing.push(r.label);
      continue;
    }
    const score = [versusOverall(vx, x), versusOverall(vy, y)];
    const zone = score.every((s) => s > 0) ? "avoid" : score.every((s) => s < 0) ? "attack" : "mixed";
    points.push({ key: r.key, n: points.length + 1, label: r.label, balls: r.balls, x: vx, y: vy, zone });
  }
  return { key, label, points, missing };
}

/** The map needs both overall figures, for its centre, and a view needs at least two points to compare. */
function toMap(metrics: PlanMetric[], bat: boolean, kinds: PlanBar[], phases: PlanBar[]): PlanMap | null {
  const x = metrics.find((m) => m.key === (bat ? "strikeRate" : "economy"));
  const y = metrics.find((m) => m.key === (bat ? "average" : "strikeRate"));
  if (!x || !y || x.overall === null || y.overall === null) return null;
  const views = [toView("kind", GROUP_LABEL[bat ? "bowling" : "batter"], kinds, x, y), toView("phase", GROUP_LABEL.overs, phases, x, y)].filter((v) => v.points.length > 1);
  return views.length ? { x, y, views } : null;
}

const VERDICT = {
  batting: { x: { up: "scores faster", down: "scores more slowly" }, y: { up: "makes more runs before getting out", down: "gets out more cheaply" } },
  bowling: { x: { up: "gives away fewer runs", down: "gives away more runs" }, y: { up: "takes wickets more often", down: "takes wickets less often" } },
};

/** What a dot on the map means: "Kohli scores faster but gets out more cheaply than usual." */
export function mapVerdict(p: MapPoint, map: PlanMap, name: string, discipline: "batting" | "bowling"): string {
  const w = VERDICT[discipline];
  const [sx, sy] = [versusOverall(p.x, map.x), versusOverall(p.y, map.y)];
  const said = [sx && w.x[sx > 0 ? "up" : "down"], sy && w.y[sy > 0 ? "up" : "down"]].filter((v): v is string => Boolean(v));
  return said.length ? `${name} ${said.join(sx * sy < 0 ? " but " : " and ")} than usual.` : `About the same as usual for ${name}.`;
}

/** One side of the dossier, or null when it has neither a claim nor a split to show. */
export function planSide(d: PlayerDossier, discipline: "batting" | "bowling", name: string, label: (r: SplitRow) => string, phaseOrder: string[]): PlanSide | null {
  const bat = discipline === "batting" ? d.batting : null;
  const bowl = discipline === "bowling" ? d.bowling : null;
  if (!bat && !bowl) return null;
  const weak = bat ? bat.attack : bowl!.weaknesses;
  const strong = bat ? bat.avoid : bowl!.strengths;
  const kinds = bat ? bat.vsType : bowl!.byHand;
  const place = (r: SplitRow) => (phaseOrder.includes(r.subject) ? phaseOrder.indexOf(r.subject) : phaseOrder.length);
  const phases = [...(bat ? bat.byPhase : bowl!.byPhase)].sort((a, b) => place(a) - place(b));
  if (!weak.length && !strong.length && !kinds.length && !phases.length) return null;

  const attack = weak.map((t) => toClaim(t, name, strong)).filter((c): c is PlanClaim => c !== null);
  const avoid = strong.map((t) => toClaim(t, name, weak)).filter((c): c is PlanClaim => c !== null);
  const metrics = bat ? battingMetrics(bat, d.career) : bowlingMetrics(bowl!, d.career);
  const phaseBars = phases.map(bar(label));
  const kindBars = kinds.map(bar(label));
  const used = new Set([...attack, ...avoid].map((c) => c.group));
  return {
    discipline,
    attack: bySize(attack),
    avoid: bySize(avoid),
    groups: GROUP_ORDER.filter((g) => used.has(g)),
    bestAttack: headline(attack, name),
    biggestDanger: headline(avoid, name),
    metrics,
    charts: [
      { key: "phase", title: "Through the innings", shape: "columns" as const, rows: phaseBars },
      { key: "kind", title: bat ? "Against each type of bowling" : "Against right- and left-handers", shape: "bars" as const, rows: kindBars },
    ].filter((c) => c.rows.length),
    map: toMap(metrics, bat !== null, kindBars, phaseBars),
  };
}

/** The side a player is best known for: more balls faced than bowled, or the reverse. */
export function mainSide(career: CareerRow | null, bat: PlanSide | null, bowl: PlanSide | null): "batting" | "bowling" {
  if (!bat || !bowl) return bowl && !bat ? "bowling" : "batting";
  return (career?.bowlBalls ?? 0) > (career?.balls ?? 0) ? "bowling" : "batting";
}

/** "+57%", "−41%", "0%": a signed whole percentage with a real minus sign. */
export function signedPct(v: number): string {
  const n = Math.round(v);
  return n === 0 ? "0%" : `${n > 0 ? "+" : "−"}${Math.abs(n)}%`;
}

/** Headline career numbers for the plan's banner. No average: the plan compares with runs per dismissal while facing, which can differ a little. */
export function bannerStats(c: CareerRow | null, side: "batting" | "bowling"): { label: string; value: string }[] {
  if (!c) return [];
  const stats =
    side === "batting"
      ? [
          { label: "Runs", value: int(c.runs) },
          { label: "Runs per 100 balls", value: num(c.batSr, 1) },
          { label: "Hundreds", value: int(c.hundreds) },
        ]
      : [
          { label: "Wickets", value: int(c.wickets) },
          { label: "Runs per over", value: num(c.bowlEcon) },
          { label: "Best figures", value: c.best ? `${c.best.wickets}/${c.best.runs}` : "–" },
        ];
  return [{ label: "Matches", value: int(c.matches) }, ...stats];
}
