/**
 * A player's game plan, shaped for the interactive Strategy page.
 *
 * Everything here is arranged from what the pipeline stored: the claims, the
 * gated splits and the career row. The only arithmetic is the change between
 * two stored figures, rates from stored counts (lib/metrics.ts) and the
 * sample adjustment in lib/weakspots.ts.
 */
import { breakdownViews, type BreakdownView } from "@/lib/breakdown";
import type { CareerRow, PlayerDossier, SplitRow, SplitsByDimension, TraitRow } from "@/lib/contract/db";
import { claimParts } from "@/lib/claims";
import { GROUND_ASSIST, GROUND_SCORING, capitalise, int, num, plural } from "@/lib/format";
import { metricTerm, type TermKey } from "@/lib/glossary";
import { batRates, bowlRates } from "@/lib/metrics";
import { weakSpots, type WeakSpot } from "@/lib/weakspots";

export type PlanGroup = "bowling" | "phase" | "innings" | "batter" | "ground" | "place";

export const GROUP_LABEL: Record<PlanGroup, string> = {
  phase: "Phase",
  bowling: "Type of bowling",
  batter: "Batter",
  innings: "Stage of innings",
  ground: "Ground",
  place: "Country and opponent",
};

/** The split dimension each kind of claim is about, and the filter it is listed under. */
const CLAIM_ABOUT: Record<string, [string, PlanGroup]> = {
  vs_type: ["type", "bowling"],
  vs_type_sr: ["type", "bowling"],
  vs_family: ["family", "bowling"],
  phase: ["phase", "phase"],
  phase_avg: ["phase", "phase"],
  phase_sr: ["phase", "phase"],
  entry: ["entry", "innings"],
  chase: ["chase", "innings"],
  vs_hand: ["hand", "batter"],
  vs_hand_econ: ["hand", "batter"],
  bat_order: ["batOrder", "batter"],
  ground_assist: ["groundAssist", "ground"],
  ground_scoring: ["groundScoring", "ground"],
};
const GROUP_ORDER = Object.keys(GROUP_LABEL) as PlanGroup[];
const METRIC_KEY: Record<string, string> = { strike_rate: "strikeRate", balls_per_dismissal: "ballsPerDismissal" };

export type PlanClaim = {
  id: string;
  /** attack: where this player does worse than usual; avoid: where they do better. */
  kind: "attack" | "avoid";
  group: PlanGroup;
  /** The split it is about, as in PlanRow.key: "phase|death". */
  row: string;
  dimension: string;
  /** "Death (41-50)" */
  label: string;
  /** "At the death (overs 41-50)" */
  situation: string;
  /** "Gets out more cheaply" */
  does: string;
  /** PlanMetric.key, or "ballsPerDismissal". */
  metric: string;
  measure: string;
  term: TermKey | null;
  /** "batting average 35.0" */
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
  balls: number;
  sample: string;
};

export type PlanMetric = { key: string; label: string; term: TermKey; suffix: string; digits: number; higherIsBetter: boolean; overall: number | null };

/** One stored split, ready to draw: its counts and its rates by PlanMetric.key. */
export type PlanRow = {
  /** "<dimension>|<subject>" */
  key: string;
  dimension: string;
  label: string;
  /** For a ground: where it is, and how it has played. */
  sub: string | null;
  balls: number;
  runs: number;
  /** Dismissals when batting (while facing, for the splits about the ball), wickets when bowling. */
  outs: number | null;
  values: Record<string, number | null>;
};
export type RowsByDimension = Partial<Record<string, PlanRow[]>>;

export type MapPoint = { key: string; n: number; label: string; balls: number; x: number; y: number; zone: "attack" | "avoid" | "mixed" };
/** `missing`: no dismissal or wicket, so no place on the map. `small`: too few balls to judge. */
export type MapView = { key: string; label: string; x: PlanMetric; y: PlanMetric; points: MapPoint[]; missing: string[]; small: string[] };
/**
 * The splits by scoring rate and by how hard the player is to get out (or how
 * often they take wickets). Phases and bowling types are separate views: the
 * death overs' scoring rate would squeeze the bowling types into one spot.
 */
export type PlanMap = { views: MapView[] };

/** What a split is compared with. */
export type Baseline = {
  metrics: PlanMetric[];
  /** The whole record in this format, as a table row. */
  overall: PlanRow;
};

export type PlanSide = Baseline & {
  discipline: "batting" | "bowling";
  attack: PlanClaim[];
  avoid: PlanClaim[];
  groups: PlanGroup[];
  /**
   * For the splits about the match (ground, country, opponent). They count
   * every dismissal, so their batting average is the career average. The
   * splits about the ball, which `metrics` and `overall` are for, can hold
   * only the dismissals while facing it (MATCH_SPLITS in the pipeline).
   */
  match: Baseline;
  /** Balls below which a split is too small to judge (dataset meta: minBallsClaim, minBallsBowledClaim). */
  gate: number;
  weakSpots: WeakSpot[];
  rated: PlayerDossier["rated"];
  views: BreakdownView[];
  map: PlanMap | null;
};

export type PlanContext = {
  /** For running text: "Kohli". */
  name: string;
  label: (r: SplitRow) => string;
  /** Phase keys in playing order. */
  phaseOrder: string[];
  gates: { batting: number; bowling: number };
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
  const [dimension, group] = CLAIM_ABOUT[t.dimensionKey] ?? [t.dimensionKey, "place"];
  return {
    id: `${t.discipline}-${t.kind}-${t.rank}`,
    kind: good ? "avoid" : "attack",
    group,
    row: `${dimension}|${t.subjectKey}`,
    dimension,
    label: t.subject,
    situation: p.situation,
    does: capitalise(p.does),
    metric: METRIC_KEY[t.metric] ?? t.metric,
    measure: p.measure,
    term: metricTerm(t.discipline, t.metric),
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
    mixed: opposite.length ? `Cuts both ways: here, ${name} also ${joinWords(opposite.map((o) => `${o!.does} (${o!.here}${o!.overall ? ` against ${o!.overall} overall` : ""})`))}.` : null,
    confidence: t.confidence,
    balls: t.balls,
    sample: `Based on ${plural(t.balls, "ball")} · ${t.confidence} confidence`,
  };
}

/** Biggest change first, so the bars read as a ranking; claims without a change go last. */
const bySize = (claims: PlanClaim[]) => [...claims].sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0));

/** Ways to cut a record in which every ball lands in exactly one split. Phases go first: they alone say how often a batter got out while facing. */
const PARTITIONS = ["phase", "home", "country", "opposition", "inningsNo", "position"];

/**
 * The whole record's counts, added up from its splits. Splits below the
 * sample gate aren't stored, so this only works for a way of cutting the
 * record whose parts still add up to every ball of the career.
 */
function totals(splits: SplitsByDimension, balls: number | null, runs: number | null) {
  for (const d of PARTITIONS) {
    const t = { facing: d === "phase", balls: 0, runs: 0, outs: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 };
    for (const r of splits[d] ?? []) {
      t.balls += r.balls;
      t.runs += r.runs;
      t.outs += r.outs ?? 0;
      t.wickets += r.wickets ?? 0;
      t.dots += r.dots;
      t.fours += r.fours;
      t.sixes += r.sixes;
    }
    if (t.balls && t.balls === balls && t.runs === runs) return t;
  }
  return null;
}
type Totals = ReturnType<typeof totals>;

function overallRow(name: string, career: CareerRow | null, bat: boolean, outs: number | null, all: Totals, metrics: PlanMetric[]): PlanRow {
  return {
    key: "overall",
    dimension: "overall",
    label: `${name} overall`,
    sub: null,
    balls: (bat ? career?.balls : career?.bowlBalls) ?? 0,
    runs: (bat ? career?.runs : career?.runsConceded) ?? 0,
    outs,
    values: { boundaryPct: all ? bowlRates(all).boundaryPct : null, ...Object.fromEntries(metrics.map((m) => [m.key, m.overall])) },
  };
}

/** The dimensions of splits and claims that are about the ball faced, not the match (Dimension in pipeline/analyze.py). */
const BALL_CLAIMS = ["vs_type", "vs_family", "phase_avg"];

function battingMetrics(b: NonNullable<PlayerDossier["batting"]>, career: CareerRow | null, all: Totals, about: "ball" | "match"): PlanMetric[] {
  const rates = all && batRates(all);
  const claimed = [...b.attack, ...b.avoid].find((c) => c.metric === "average" && c.baseline !== null && BALL_CLAIMS.includes(c.dimensionKey))?.baseline;
  const average = about === "match" ? null : (claimed ?? (all?.facing ? rates?.average : null));
  const balls = career?.balls ?? 0;
  const boundaries = career?.fours != null && career.sixes != null && balls ? (100 * (career.fours + career.sixes)) / balls : null;
  return [
    { key: "average", label: "Batting average", term: "battingAverage", suffix: "", digits: 1, higherIsBetter: true, overall: average ?? career?.batAvg ?? null },
    { key: "strikeRate", label: "Strike rate", term: "strikeRate", suffix: "", digits: 1, higherIsBetter: true, overall: career?.batSr ?? null },
    { key: "dotPct", label: "Dot-ball %", term: "dotBallPct", suffix: "%", digits: 1, higherIsBetter: false, overall: rates?.dotPct ?? null },
    { key: "boundaryPct", label: "Boundary %", term: "boundaryPct", suffix: "%", digits: 1, higherIsBetter: true, overall: boundaries },
  ];
}

function bowlingMetrics(career: CareerRow | null, all: Totals): PlanMetric[] {
  return [
    { key: "average", label: "Bowling average", term: "bowlingAverage", suffix: "", digits: 1, higherIsBetter: false, overall: career?.bowlAvg ?? null },
    { key: "economy", label: "Economy rate", term: "economy", suffix: "", digits: 2, higherIsBetter: false, overall: career?.bowlEcon ?? null },
    { key: "strikeRate", label: "Bowling strike rate", term: "bowlingStrikeRate", suffix: "", digits: 1, higherIsBetter: false, overall: career?.bowlSr ?? null },
    { key: "dotPct", label: "Dot-ball %", term: "dotBallPct", suffix: "%", digits: 1, higherIsBetter: true, overall: all ? bowlRates(all).dotPct : null },
  ];
}

/**
 * "Dhaka, Bangladesh · spin-friendly, low-scoring", leaving out a city the
 * ground's name already gives. Grounds that share a name have the city in
 * their key: "Nehru Stadium|Kochi".
 */
function groundNote(key: string, g: PlayerDossier["grounds"][string] | undefined): string | null {
  const [name, keyCity] = key.split("|");
  const city = g?.city ?? keyCity;
  const where = [city && !name.includes(city) ? city : null, g?.country].filter(Boolean).join(", ");
  const plays = [g?.assist && g.assist !== "even" ? GROUND_ASSIST[g.assist] : null, g?.scoring && g.scoring !== "par" ? GROUND_SCORING[g.scoring] : null]
    .filter((x) => x !== null)
    .map((x) => x.replace(/ grounds$/, "").toLowerCase())
    .join(", ");
  return [where, plays].filter(Boolean).join(" · ") || null;
}

function toRows(splits: SplitsByDimension, label: PlanContext["label"], grounds: PlayerDossier["grounds"]): RowsByDimension {
  const row = (r: SplitRow): PlanRow => {
    const venue = r.dimension === "venue";
    return {
      key: `${r.dimension}|${r.subject}`,
      dimension: r.dimension,
      label: venue ? r.subject.split("|")[0] : label(r),
      sub: venue ? groundNote(r.subject, grounds[r.subject]) : null,
      balls: r.balls,
      runs: r.runs,
      outs: r.discipline === "batting" ? r.outs : r.wickets,
      values: { average: r.average, strikeRate: r.strikeRate, economy: r.economy, dotPct: r.dotPct, boundaryPct: r.boundaryPct },
    };
  };
  return Object.fromEntries(Object.entries(splits).map(([d, rs]) => [d, (rs ?? []).map(row)]));
}

/** How a figure compares with the overall one at the precision shown: 1 better for the player, -1 worse, 0 level. */
export function versusOverall(v: number, m: PlanMetric): -1 | 0 | 1 {
  if (m.overall === null || num(v, m.digits) === num(m.overall, m.digits)) return 0;
  return v > m.overall === m.higherIsBetter ? 1 : -1;
}

function toView(key: string, label: string, rows: PlanRow[], x: PlanMetric, y: PlanMetric, gate: number): MapView {
  const points: MapPoint[] = [];
  const missing: string[] = [];
  for (const r of rows) {
    if (r.balls < gate) continue;
    const [vx, vy] = [r.values[x.key], r.values[y.key]];
    if (vx === null || vy === null) {
      missing.push(r.label);
      continue;
    }
    const score = [versusOverall(vx, x), versusOverall(vy, y)];
    const zone = score.every((s) => s > 0) ? "avoid" : score.every((s) => s < 0) ? "attack" : "mixed";
    points.push({ key: r.key, n: points.length + 1, label: r.label, balls: r.balls, x: vx, y: vy, zone });
  }
  return { key, label, x, y, points, missing, small: rows.filter((r) => r.balls < gate).map((r) => r.label) };
}

/** A view needs both overall figures, for its centre, and at least two points with `gate` balls to compare. */
function toMap(ball: PlanMetric[], match: PlanMetric[], bat: boolean, rows: RowsByDimension, gate: number): PlanMap | null {
  const axes = (metrics: PlanMetric[]) => [metrics.find((m) => m.key === (bat ? "strikeRate" : "economy"))!, metrics.find((m) => m.key === (bat ? "average" : "strikeRate"))!] as const;
  const [bx, by] = axes(ball);
  const [mx, my] = axes(match);
  const of = (...ds: string[]) => ds.flatMap((d) => rows[d] ?? []);
  const views = [
    bat ? toView("kind", "Type of bowling", of("type"), bx, by, gate) : toView("kind", "Batter", of("hand", "batOrder"), bx, by, gate),
    toView("phase", "Phase", of("phase"), bx, by, gate),
    toView("ground", "Ground", of("groundAssist", "groundScoring"), mx, my, gate),
    toView("country", "Country", of("country"), mx, my, gate),
  ].filter((v) => v.points.length > 1 && v.x.overall !== null && v.y.overall !== null);
  return views.length ? { views } : null;
}

const VERDICT = {
  batting: { x: { up: "scores faster", down: "scores more slowly" }, y: { up: "makes more runs before getting out", down: "gets out more cheaply" } },
  bowling: { x: { up: "gives away fewer runs", down: "gives away more runs" }, y: { up: "takes wickets more often", down: "takes wickets less often" } },
};

/** What a dot on the map means: "Kohli scores faster but gets out more cheaply than usual." */
export function mapVerdict(p: MapPoint, view: Pick<MapView, "x" | "y">, name: string, discipline: "batting" | "bowling"): string {
  const w = VERDICT[discipline];
  const [sx, sy] = [versusOverall(p.x, view.x), versusOverall(p.y, view.y)];
  const said = [sx && w.x[sx > 0 ? "up" : "down"], sy && w.y[sy > 0 ? "up" : "down"]].filter((v): v is string => Boolean(v));
  return said.length ? `${name} ${said.join(sx * sy < 0 ? " but " : " and ")} than usual.` : `About the same as usual for ${name}.`;
}

/** One side of the dossier, or null when it has neither a claim nor a split to show. */
export function planSide(d: PlayerDossier, discipline: "batting" | "bowling", ctx: PlanContext): PlanSide | null {
  const bat = discipline === "batting" ? d.batting : null;
  const bowl = discipline === "bowling" ? d.bowling : null;
  if (!bat && !bowl) return null;
  const weak = bat ? bat.attack : bowl!.weaknesses;
  const strong = bat ? bat.avoid : bowl!.strengths;
  const splits = (bat ?? bowl!).splits;
  const place = (r: SplitRow) => (ctx.phaseOrder.includes(r.subject) ? ctx.phaseOrder.indexOf(r.subject) : ctx.phaseOrder.length);
  const rows = toRows({ ...splits, phase: [...(splits.phase ?? [])].sort((a, b) => place(a) - place(b)) }, ctx.label, d.grounds);
  if (!weak.length && !strong.length && !Object.values(rows).some((r) => r?.length)) return null;

  const attack = weak.map((t) => toClaim(t, ctx.name, strong)).filter((c): c is PlanClaim => c !== null);
  const avoid = strong.map((t) => toClaim(t, ctx.name, weak)).filter((c): c is PlanClaim => c !== null);
  const all = bat ? totals(splits, d.career?.balls ?? null, d.career?.runs ?? null) : totals(splits, d.career?.bowlBalls ?? null, d.career?.runsConceded ?? null);
  const c = d.career;
  const metrics = bat ? battingMetrics(bat, c, all, "ball") : bowlingMetrics(c, all);
  const matchMetrics = bat ? battingMetrics(bat, c, all, "match") : metrics;
  const everyOut = !bat ? (c?.wickets ?? null) : c?.batInnings != null && c.notOuts !== null ? c.batInnings - c.notOuts : null;
  const overall = overallRow(ctx.name, c, bat !== null, bat ? (all?.facing ? all.outs : null) : everyOut, all, metrics);
  const gate = ctx.gates[discipline];
  const used = new Set([...attack, ...avoid].map((c) => c.group));
  return {
    discipline,
    attack: bySize(attack),
    avoid: bySize(avoid),
    groups: GROUP_ORDER.filter((g) => used.has(g)),
    metrics,
    overall,
    match: { metrics: matchMetrics, overall: overallRow(ctx.name, c, bat !== null, everyOut, all, matchMetrics) },
    gate,
    weakSpots: weakSpots({ discipline, name: ctx.name, attack, avoid, rows, metrics, matchMetrics, gate }),
    rated: d.rated,
    views: breakdownViews(rows, discipline, ctx.phaseOrder, gate),
    map: toMap(metrics, matchMetrics, bat !== null, rows, gate),
  };
}

/** The side a player is best known for: more balls faced than bowled, or the reverse. */
export function mainSide(career: CareerRow | null, bat: PlanSide | null, bowl: PlanSide | null): "batting" | "bowling" {
  if (Boolean(bat) !== Boolean(bowl)) return bowl ? "bowling" : "batting";
  return (career?.bowlBalls ?? 0) > (career?.balls ?? 0) ? "bowling" : "batting";
}

/** "+57%", "−41%", "0%": a signed whole percentage with a real minus sign. */
export function signedPct(v: number): string {
  const n = Math.round(v);
  return n === 0 ? "0%" : `${n > 0 ? "+" : "−"}${Math.abs(n)}%`;
}

/** Headline career numbers for the plan's banner. No batting average: the plan compares with the average over dismissals while facing, which can differ a little. */
export function bannerStats(c: CareerRow | null, side: "batting" | "bowling"): { label: string; value: string }[] {
  if (!c) return [];
  const stats =
    side === "batting"
      ? [
          { label: "Runs", value: int(c.runs) },
          { label: "Strike rate", value: num(c.batSr, 1) },
          { label: "Hundreds", value: int(c.hundreds) },
        ]
      : [
          { label: "Wickets", value: int(c.wickets) },
          { label: "Economy rate", value: num(c.bowlEcon) },
          { label: "Best figures", value: c.best ? `${c.best.wickets}/${c.best.runs}` : "–" },
        ];
  return [{ label: "Matches", value: int(c.matches) }, ...stats];
}
