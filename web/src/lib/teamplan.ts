/**
 * A match plan for one team against another, worked out from both sides'
 * stored counts (lib/data/strategy-team.ts). Pure functions: rates come from
 * counts, and nothing is estimated or predicted.
 *
 * "The plan in brief" (findings) follows one rule:
 *
 * 1. Five kinds of finding are looked for, each a gap between two records:
 *    - score:   the overs in which the opponent concedes a higher run rate
 *               than this team does in the same overs;
 *    - wickets: the overs in which the opponent loses wickets more often than
 *               this team does in the same overs;
 *    - type:    the bowling type the opponent averages least against, compared
 *               with its average against all bowling, if this team bowls it
 *               for at least MIN_TYPE_SHARE % of its balls;
 *    - order:   batting first or chasing, when this team's record and the
 *               opponent's both point the same way, each by MIN_ORDER_EACH
 *               points or more;
 *    - ground:  the kind of ground where this team's win % rises above its
 *               usual one by more than the opponent's does.
 * 2. A gap counts only when
 *    - each side of it has enough behind it: MIN_BALLS balls (and MIN_WICKETS
 *      wickets where wickets are counted), or teamMinMatches decided matches;
 *    - it is at least MIN_GAP wide; and
 *    - it is at least MIN_CLARITY times its margin of error (see `clarity`).
 * 3. At most three are shown: the clearest with the bat (score), with the ball
 *    (wickets or type) and for the match (order or ground). A place left empty
 *    goes to the clearest one left over.
 * 4. When the last two years give nothing, the page falls back to all-time
 *    findings, marked as such. One that the last two years contradict is
 *    dropped (see `gapNow`), and a bowling type counts only if this team
 *    still bowls it, with its current bowlers named.
 *
 * Same-overs comparisons use the other team, not other phases, because every
 * side scores faster and loses more wickets at the death.
 */
import type { MatchupPlan, MatchupSide, TraitRow } from "@/lib/contract/db";
import type { GroundAssist, GroundScoring, PhaseRow, Record5, TeamFormat, TeamTypeRow, Thresholds } from "@/lib/contract/pipeline";
import { claimSituation } from "@/lib/claims";
import { decided, num, plural } from "@/lib/format";
import { GLOSSARY, metricTerm, type TermKey } from "@/lib/glossary";
import { batRates, bowlRates, phaseRates } from "@/lib/metrics";

export type PlanThresholds = Pick<Thresholds, "minBallsSplit" | "minBallsBowledClaim" | "teamMinMatches" | "venueMinInnings">;

export const RULES = {
  /** Balls behind each side of a finding about overs or bowling types; the dataset's own claim threshold applies when it is higher. */
  minBalls: 300,
  minWickets: 10,
  minTypeShare: 5,
  minOrderEach: 5,
  /** In percent for run rates, balls per wicket and averages; in percentage points for win shares. */
  minGap: { score: 5, wickets: 10, type: 10, order: 10, ground: 10 },
  minClarity: 1.5,
} as const;

// ------------------------------------------------------------ margin of error

/**
 * Runs in one phase of an innings vary about three times as much as the same
 * number of unrelated balls would, because balls in an innings share a pitch,
 * batters and bowlers (measured on the 110 matches in fixtures/data-out).
 */
const RUN_SPREAD = 3;

type RunCounts = Pick<PhaseRow, "balls" | "runs" | "fours" | "sixes" | "dots">;

/** Standard error of runs per ball, from the counts: fours, sixes, dots and the other scoring balls at their average. */
function runsPerBallError(r: RunCounts): number {
  const rest = r.balls - r.dots - r.fours - r.sixes;
  const restRuns = r.runs - 4 * r.fours - 6 * r.sixes;
  const mean = r.runs / r.balls;
  const square = (16 * r.fours + 36 * r.sixes + (rest > 0 && restRuns > 0 ? (restRuns * restRuns) / rest : 0)) / r.balls;
  return Math.sqrt((RUN_SPREAD * Math.max(square - mean * mean, 0)) / r.balls);
}

/** How many margins of error apart two rates per wicket are; the error of such a rate is about 1/√wickets of it. */
const wicketClarity = (high: number, low: number, w1: number, w2: number) => Math.log(high / low) / Math.sqrt(1 / w1 + 1 / w2);

/** A win share's error, with one win and one loss added so that 5 from 5 is not treated as certain. */
function winError(r: Record5): number {
  const n = decided(r) + 2;
  const p = (r.won + 1) / n;
  return Math.sqrt((p * (1 - p)) / n);
}

// ------------------------------------------------------------------ findings

export type FindingKind = "score" | "wickets" | "type" | "order" | "ground";

export type FindingBar = {
  label: string;
  value: number;
  text: string;
  /** worse: worse than usual for that side; better: better than usual; plain: the figure it is compared with. */
  tone: "worse" | "better" | "plain";
};

export type Finding = {
  kind: FindingKind;
  /** What the finding is about within its kind: a phase, a bowling type, "first" or "second", or a kind of ground. */
  subject: string;
  label: string;
  title: string;
  /** "overs 41-50" */
  detail: string | null;
  summary: string;
  term: TermKey;
  bars: FindingBar[];
  sample: string;
  confidence: "high" | "medium" | "low";
  /** The gap divided by its margin of error. */
  clarity: number;
};

const SLOT: Record<FindingKind, "bat" | "ball" | "match"> = { score: "bat", wickets: "ball", type: "ball", order: "match", ground: "match" };
const SLOT_ORDER = ["bat", "ball", "match"] as const;

const confidence = (clarity: number): Finding["confidence"] => (clarity >= 3 ? "high" : clarity >= 2 ? "medium" : "low");
const clearest = <T extends { clarity: number }>(xs: T[]): T | undefined => [...xs].sort((a, b) => b.clarity - a.clarity)[0];
const wonOf = (r: Record5) => `${r.won} of ${decided(r)}`;
const share = (r: Record5) => (100 * r.won) / decided(r);

/** "At the death (overs 41-50)" -> ["At the death", "overs 41-50"]. */
function overs(row: PhaseRow): [string, string | null] {
  const s = claimSituation({ dimensionKey: "phase", subjectKey: row.phase, subject: row.label });
  const m = /^(.*?)\s*\(([^)]+)\)$/.exec(s);
  return m ? [m[1], m[2]] : [s, null];
}

type Ctx = {
  T: MatchupSide;
  O: MatchupSide;
  min: PlanThresholds;
  test: boolean;
  type: (key: string) => string;
  /** What this team bowls and who bowls it, from the newest figures there are. */
  attack: { types: TeamTypeRow[]; bowlers: (type: string) => string[]; when: string };
};

/** The same phase in both records, for phases both sides have enough balls in. */
function samePhases(a: PhaseRow[], b: PhaseRow[], minBalls: number): [PhaseRow, PhaseRow][] {
  return a.flatMap((x) => {
    const y = b.find((r) => r.phase === x.phase);
    return y && x.balls >= minBalls && y.balls >= minBalls ? [[x, y] as [PhaseRow, PhaseRow]] : [];
  });
}

const minBallsOf = (min: PlanThresholds) => Math.max(RULES.minBalls, min.minBallsBowledClaim);

function scoreFindings({ T, O, min }: Ctx): Finding[] {
  const found = samePhases(O.figures!.phases.bowling, T.figures!.phases.bowling, minBallsOf(min)).flatMap(([opp, own]) => {
    const [a, b] = [opp.runs / opp.balls, own.runs / own.balls];
    const gap = 100 * (a / b - 1);
    const clarity = (a - b) / Math.hypot(runsPerBallError(opp), runsPerBallError(own));
    if (!(gap >= RULES.minGap.score && clarity >= RULES.minClarity)) return [];
    const [title, detail] = overs(opp);
    return [{
      kind: "score" as const,
      subject: opp.phase,
      label: `When to score off ${O.name}`,
      title,
      detail,
      summary: `${O.name} concede more runs an over than ${T.name} do in the same overs.`,
      term: "economy" as const,
      bars: [
        { label: `${O.name} bowling`, value: 6 * a, text: num(6 * a), tone: "worse" as const },
        { label: `${T.name} bowling`, value: 6 * b, text: num(6 * b), tone: "plain" as const },
      ],
      sample: `${plural(opp.balls, "ball")} by ${O.name}, ${plural(own.balls, "ball")} by ${T.name}`,
      confidence: confidence(clarity),
      clarity,
    }];
  });
  return found;
}

function wicketsFindings({ T, O, min }: Ctx): Finding[] {
  const found = samePhases(O.figures!.phases.batting, T.figures!.phases.batting, minBallsOf(min)).flatMap(([opp, own]) => {
    if (opp.wickets < RULES.minWickets || own.wickets < RULES.minWickets) return [];
    const [a, b] = [opp.balls / opp.wickets, own.balls / own.wickets];
    const gap = 100 * (1 - a / b);
    const clarity = wicketClarity(b, a, opp.wickets, own.wickets);
    if (!(gap >= RULES.minGap.wickets && clarity >= RULES.minClarity)) return [];
    const [title, detail] = overs(opp);
    return [{
      kind: "wickets" as const,
      subject: opp.phase,
      label: `When ${O.name} lose wickets`,
      title,
      detail,
      summary: `${O.name} lose wickets more often than ${T.name} do in the same overs.`,
      term: "ballsPerWicket" as const,
      bars: [
        { label: `${O.name} batting`, value: a, text: num(a, 1), tone: "worse" as const },
        { label: `${T.name} batting`, value: b, text: num(b, 1), tone: "plain" as const },
      ],
      sample: `${plural(opp.wickets, "wicket")} in ${plural(opp.balls, "ball")} for ${O.name}, ${own.wickets.toLocaleString("en-GB")} in ${own.balls.toLocaleString("en-GB")} for ${T.name}`,
      confidence: confidence(clarity),
      clarity,
    }];
  });
  return found;
}

const addUp = (rows: TeamTypeRow[]) =>
  rows.reduce((t, r) => ({ balls: t.balls + r.balls, runs: t.runs + r.runs, wickets: t.wickets + r.wickets, dots: t.dots + r.dots, fours: t.fours + r.fours, sixes: t.sixes + r.sixes }), { balls: 0, runs: 0, wickets: 0, dots: 0, fours: 0, sixes: 0 });

function typeFindings({ T, O, attack, min, type }: Ctx): Finding[] {
  const faced = O.figures!.battingVsType ?? [];
  const all = addUp(faced);
  const total = addUp(attack.types).balls;
  const found = faced.flatMap((r) => {
    const own = attack.types.find((b) => b.type === r.type);
    const part = own && total ? (100 * own.balls) / total : 0;
    const rest = { runs: all.runs - r.runs, wickets: all.wickets - r.wickets };
    if (part < RULES.minTypeShare || r.balls < minBallsOf(min) || r.wickets < RULES.minWickets || rest.wickets < RULES.minWickets) return [];
    const [here, usual] = [r.runs / r.wickets, all.runs / all.wickets];
    const gap = 100 * (1 - here / usual);
    // Compared with every other type, so the same balls are not on both sides.
    const clarity = wicketClarity(rest.runs / rest.wickets, here, r.wickets, rest.wickets);
    if (!(gap >= RULES.minGap.type && clarity >= RULES.minClarity)) return [];
    const bowlers = attack.bowlers(r.type).slice(0, 2);
    return [{
      kind: "type" as const,
      subject: r.type,
      label: `What to bowl at ${O.name}`,
      title: type(r.type),
      detail: `${Math.round(part)}% of the balls ${T.name} ${attack.when}${bowlers.length ? `, led by ${bowlers.join(" and ")}` : ""}`,
      summary: `${O.name} make fewer runs per wicket against it than against bowling in general.`,
      term: "battingAverage" as const,
      bars: [
        { label: "Against this type", value: here, text: num(here, 1), tone: "worse" as const },
        { label: "Against all types", value: usual, text: num(usual, 1), tone: "plain" as const },
      ],
      sample: `${plural(r.wickets, "wicket")} in ${plural(r.balls, "ball")} of this type`,
      confidence: confidence(clarity),
      clarity,
    }];
  });
  return found;
}

function orderFindings({ T, O, min, test }: Ctx): Finding[] {
  const t = T.figures!.batFirstChase;
  const o = O.figures!.batFirstChase;
  const cells = [t.battingFirst, t.chasing, o.battingFirst, o.chasing];
  if (cells.some((r) => decided(r) < min.teamMinMatches)) return [];
  // Above zero favours batting first: this team wins more often doing it, and the opponent wins less often batting second.
  const own = share(t.battingFirst) - share(t.chasing);
  const theirs = share(o.battingFirst) - share(o.chasing);
  if (own * theirs <= 0 || Math.min(Math.abs(own), Math.abs(theirs)) < RULES.minOrderEach) return [];
  const gap = Math.abs(own + theirs) / 2;
  const clarity = Math.abs(own + theirs) / (100 * Math.hypot(...cells.map(winError)));
  if (!(gap >= RULES.minGap.order && clarity >= RULES.minClarity)) return [];
  const first = own + theirs > 0;
  const second = test ? "batting second" : "chasing";
  const [doIt, not] = first ? ["batting first", second] : [second, "batting first"];
  const bar = (who: string, how: string, r: Record5, tone: FindingBar["tone"]): FindingBar => ({ label: `${who} ${how}`, value: share(r), text: `${num(share(r), 1)}%`, tone });
  const [a, b, c, d] = first ? [t.battingFirst, t.chasing, o.chasing, o.battingFirst] : [t.chasing, t.battingFirst, o.battingFirst, o.chasing];
  return [{
    kind: "order",
    subject: first ? "first" : "second",
    label: test ? "Bat first or second" : "Bat first or chase",
    title: first ? "Bat first" : test ? "Bat second" : "Chase",
    detail: null,
    summary: `${T.name} have won more often ${doIt} than ${not}, and ${O.name} have won less often ${not} than ${doIt}.`,
    term: "winPct",
    bars: [bar(T.name, doIt, a, "better"), bar(T.name, not, b, "plain"), bar(O.name, not, c, "worse"), bar(O.name, doIt, d, "plain")],
    sample: `${T.name} won ${wonOf(a)} ${doIt} and ${wonOf(b)} ${not}; ${O.name} ${wonOf(c)} ${not} and ${wonOf(d)} ${doIt}`,
    confidence: confidence(clarity),
    clarity,
  }];
}

/** "Even" and "par" grounds are the ordinary case, so they are never a finding. */
const GROUND_KINDS = ["pace", "spin", "high", "low"] as const;
type GroundKind = (typeof GROUND_KINDS)[number];
const groundRecord = (f: NonNullable<MatchupSide["figures"]>, k: GroundKind): Record5 | undefined => (k === "pace" || k === "spin" ? f.groundAssist?.[k] : f.groundScoring?.[k]);
const GROUND_TITLE: Record<GroundKind, string> = { pace: "Pace-friendly grounds", spin: "Spin-friendly grounds", high: "High-scoring grounds", low: "Low-scoring grounds" };
const GROUND_TERM: Record<GroundKind, TermKey> = { pace: "paceFriendly", spin: "spinFriendly", high: "highScoring", low: "lowScoring" };

function groundFindings({ T, O, min }: Ctx): Finding[] {
  const [t, o] = [T.figures!, O.figures!];
  const kinds = GROUND_KINDS.map((k) => [k, groundRecord(t, k), groundRecord(o, k)] as const);
  const found = kinds.flatMap(([k, a, b]) => {
    if (!a || !b || decided(a) < min.teamMinMatches || decided(b) < min.teamMinMatches) return [];
    const own = share(a) - share(t.record);
    const theirs = share(b) - share(o.record);
    const gap = own - theirs;
    const clarity = gap / (100 * Math.hypot(winError(a), winError(b)));
    if (!(own > 0 && gap >= RULES.minGap.ground && clarity >= RULES.minClarity)) return [];
    const bar = (label: string, r: Record5, tone: FindingBar["tone"]): FindingBar => ({ label, value: share(r), text: `${num(share(r), 1)}%`, tone });
    return [{
      kind: "ground" as const,
      subject: k,
      label: `Where ${T.name} do best`,
      title: GROUND_TITLE[k],
      detail: null,
      summary: theirs < 0 ? `${T.name} have won more often there than overall, and ${O.name} less often.` : `${T.name} have won more often there than overall, by more than ${O.name} have.`,
      term: GROUND_TERM[k],
      bars: [bar(`${T.name} there`, a, "better"), bar(`${T.name} overall`, t.record, "plain"), bar(`${O.name} there`, b, theirs < 0 ? "worse" : theirs > 0 ? "better" : "plain"), bar(`${O.name} overall`, o.record, "plain")],
      sample: `${T.name} won ${wonOf(a)} there, ${O.name} ${wonOf(b)}`,
      confidence: confidence(clarity),
      clarity,
    }];
  });
  return found;
}

/**
 * The gap a finding is about, on another period's figures: above zero points
 * the same way, below zero the other way. Null when they are too few to say,
 * by the same minimums as the page's charts.
 */
function gapNow(plan: MatchupPlan, f: Finding, min: PlanThresholds): number | null {
  const [t, o] = [plan.team.figures, plan.opponent.figures];
  if (!o) return null;
  const enough = (r: { balls: number; wickets: number } | undefined) => r !== undefined && r.balls >= min.minBallsSplit && r.wickets >= MIN_AVERAGE_WICKETS;
  if (f.kind === "type") {
    const here = o.battingVsType?.find((r) => r.type === f.subject);
    const all = addUp(o.battingVsType ?? []);
    return here && enough(here) ? all.runs / all.wickets - here.runs / here.wickets : null;
  }
  if (!t) return null;
  if (f.kind === "score") {
    const [a, b] = [o, t].map((x) => x.phases.bowling.find((r) => r.phase === f.subject));
    return a && b && Math.min(a.balls, b.balls) >= min.minBallsSplit ? a.runs / a.balls - b.runs / b.balls : null;
  }
  if (f.kind === "wickets") {
    const [a, b] = [o, t].map((x) => x.phases.batting.find((r) => r.phase === f.subject));
    return a && b && enough(a) && enough(b) ? b.balls / b.wickets - a.balls / a.wickets : null;
  }
  const known = (r: Record5 | undefined): r is Record5 => r !== undefined && decided(r) >= min.teamMinMatches;
  if (f.kind === "order") {
    const rs = [t.batFirstChase.battingFirst, t.batFirstChase.chasing, o.batFirstChase.battingFirst, o.batFirstChase.chasing];
    if (!rs.every(known)) return null;
    const first = share(rs[0]) - share(rs[1]) + share(rs[2]) - share(rs[3]);
    return f.subject === "first" ? first : -first;
  }
  const [a, b] = [groundRecord(t, f.subject as GroundKind), groundRecord(o, f.subject as GroundKind)];
  return known(a) && known(b) ? share(a) - share(t.record) - (share(b) - share(o.record)) : null;
}

/**
 * Up to three findings for the plan's team; the rule is at the top of this
 * file. `now` is the plan for the last two years when `plan` is the longer
 * record behind it.
 */
export function findings(plan: MatchupPlan, min: PlanThresholds, type: (key: string) => string, now?: MatchupPlan): Finding[] {
  if (!plan.team.figures || !plan.opponent.figures) return [];
  const newest = now?.team.figures?.bowlingByType?.length ? now : plan;
  const when = newest !== plan && newest.window ? `have bowled in the ${windowLabel(newest.window.months).toLowerCase()}` : plan.period === "all" ? "have bowled" : "bowl";
  const attack = { types: newest.team.figures?.bowlingByType ?? [], bowlers: (k: string) => bowlersOf(newest.team, newest.people, k), when };
  const ctx: Ctx = { T: plan.team, O: plan.opponent, min, test: plan.formatKey.startsWith("test"), type, attack };
  // The clearest of each kind, leaving out any the newer figures contradict.
  const all = [scoreFindings, wicketsFindings, typeFindings, orderFindings, groundFindings]
    .map((find) => clearest(find(ctx).filter((f) => !now || (gapNow(now, f, min) ?? 1) > 0)))
    .filter((f) => f !== undefined);
  const picked = SLOT_ORDER.map((s) => clearest(all.filter((f) => SLOT[f.kind] === s))).filter((f) => f !== undefined);
  while (picked.length < 3) {
    const next = clearest(all.filter((f) => !picked.includes(f)));
    if (!next) break;
    picked.push(next);
  }
  return picked;
}

// -------------------------------------------------------------- phase battle

export type PhaseCell = { innings: number; balls: number; runs: number; wickets: number; runRate: number | null; ballsPerWicket: number | null; dotPct: number | null; boundaryPct: number | null };
export type PhasePair = { key: string; label: string; bat: PhaseCell | null; bowl: PhaseCell | null };

function phaseCell(r: PhaseRow | undefined, minBalls: number): PhaseCell | null {
  if (!r || r.balls < minBalls) return null;
  const x = phaseRates(r);
  return { innings: r.innings, balls: r.balls, runs: r.runs, wickets: r.wickets, runRate: x.runsPerOver, ballsPerWicket: x.ballsPerWicket, dotPct: x.dotPct, boundaryPct: x.boundaryPct };
}

/** One side's batting next to the other's bowling, phase by phase in playing order. A cell is null below `minBalls` balls. */
export function phasePairs(bat: MatchupSide, bowl: MatchupSide, order: { key: string; label: string }[], minBalls: number): PhasePair[] {
  return order
    .map(({ key, label }) => ({
      key,
      label,
      bat: phaseCell(bat.figures?.phases.batting.find((r) => r.phase === key), minBalls),
      bowl: phaseCell(bowl.figures?.phases.bowling.find((r) => r.phase === key), minBalls),
    }))
    .filter((p) => p.bat || p.bowl);
}

// ------------------------------------------------------------- bowling types

export type TypeMetricKey = "average" | "strikeRate" | "dotPct";
/** An average on fewer wickets than this is not charted: 1 wicket for 93 would dwarf every other bar and say very little. */
export const MIN_AVERAGE_WICKETS = 5;

export type TypeCell = { balls: number; runs: number; wickets: number } & Record<TypeMetricKey, number | null>;
export type TypePair = {
  key: string;
  label: string;
  bat: TypeCell;
  /** How the bowling side has used it; null when it has not bowled any. */
  bowl: { balls: number; share: number; wickets: number; average: number | null; economy: number | null; strikeRate: number | null } | null;
  /** The bowling side's leading bowlers of this type, by wickets. */
  bowlers: string[];
};
export type TypeBattle = { usual: TypeCell; rows: TypePair[]; /** Types faced for too few balls to show. */ few: string[] };

function typeCell(r: Omit<TeamTypeRow, "type" | "innings">): TypeCell {
  const x = batRates({ ...r, outs: r.wickets });
  return { balls: r.balls, runs: r.runs, wickets: r.wickets, average: x.average, strikeRate: x.strikeRate, dotPct: x.dotPct };
}

/** How one side bats against each bowling type, and how much of that bowling the other side has. Null without the data. */
export function typeBattle(bat: MatchupSide, bowl: MatchupSide, people: MatchupPlan["people"], minBalls: number, label: (key: string) => string): TypeBattle | null {
  const faced = bat.figures?.battingVsType;
  const bowled = bowl.figures?.bowlingByType;
  if (!faced?.length) return null;
  const total = addUp(bowled ?? []).balls;
  const enough = faced.filter((r) => r.balls >= minBalls);
  if (!enough.length) return null;
  return {
    usual: typeCell(addUp(faced)),
    rows: enough
      .sort((a, b) => b.balls - a.balls)
      .map((r) => {
        const own = bowled?.find((b) => b.type === r.type);
        const x = own && own.balls ? bowlRates(own) : null;
        return {
          key: r.type,
          label: label(r.type),
          bat: typeCell(r),
          bowl: own && x ? { balls: own.balls, share: (100 * own.balls) / total, wickets: own.wickets, average: x.average, economy: x.economy, strikeRate: x.strikeRate } : null,
          bowlers: bowlersOf(bowl, people, r.type),
        };
      }),
    few: faced.filter((r) => r.balls < minBalls).map((r) => label(r.type)),
  };
}

/** A side's leading bowlers of one bowling type, most wickets first. */
export function bowlersOf(side: MatchupSide, people: MatchupPlan["people"], type: string): string[] {
  return (side.figures?.topBowlers ?? []).filter((b) => people[b.playerId]?.bowlingType === type).slice(0, 3).map((b) => b.name);
}

/** Figures within this many percent of the usual one are called level: smaller gaps than that are mostly chance. */
export const LEVEL = 5;

/** Better or worse than the side's own usual figure, or level with it: 1, -1 or 0. */
export function versusUsual(v: number, usual: number | null, higherIsBetter: boolean): -1 | 0 | 1 {
  if (!usual || Math.abs(100 * (v / usual - 1)) < LEVEL) return 0;
  return v > usual === higherIsBetter ? 1 : -1;
}

// ---------------------------------------------------------------- situations

export type Situation = { key: string; label: string; term?: TermKey; team: Record5 | null; opponent: Record5 | null };

const pick = (s: MatchupSide, get: (f: NonNullable<MatchupSide["figures"]>) => Record5 | undefined): Record5 | null => (s.figures ? (get(s.figures) ?? null) : null);

function rows(plan: MatchupPlan, items: { key: string; label: string; term?: TermKey; get: (f: NonNullable<MatchupSide["figures"]>) => Record5 | undefined }[]): Situation[] {
  return items.map(({ key, label, term, get }) => ({ key, label, term, team: pick(plan.team, get), opponent: pick(plan.opponent, get) })).filter((r) => r.team?.matches || r.opponent?.matches);
}

export function orderSituations(plan: MatchupPlan): Situation[] {
  const test = plan.formatKey.startsWith("test");
  return rows(plan, [
    { key: "first", label: "Batting first", get: (f) => f.batFirstChase.battingFirst },
    { key: "second", label: test ? "Batting second" : "Chasing", term: test ? undefined : "chasing", get: (f) => f.batFirstChase.chasing },
  ]);
}

export function placeSituations(plan: MatchupPlan): Situation[] {
  return rows(plan, [
    { key: "home", label: "At home", get: (f) => f.venueType.home },
    { key: "away", label: "Away", get: (f) => f.venueType.away },
    { key: "neutral", label: "Neutral ground", term: "neutralGround", get: (f) => f.venueType.neutral },
  ]);
}

const ASSIST: { key: GroundAssist; label: string; term?: TermKey }[] = [
  { key: "pace", label: "Pace-friendly", term: "paceFriendly" },
  { key: "spin", label: "Spin-friendly", term: "spinFriendly" },
  { key: "even", label: "Favours neither" },
];
const SCORING: { key: GroundScoring; label: string; term?: TermKey }[] = [
  { key: "high", label: "High-scoring", term: "highScoring" },
  { key: "par", label: "Average-scoring" },
  { key: "low", label: "Low-scoring", term: "lowScoring" },
];

/** Empty when every rated ground is an ordinary one: "favours neither" on its own says nothing. */
export function assistSituations(plan: MatchupPlan): Situation[] {
  const all = rows(plan, ASSIST.map((x) => ({ ...x, get: (f) => f.groundAssist?.[x.key] })));
  return all.some((r) => r.key !== "even") ? all : [];
}

export function scoringSituations(plan: MatchupPlan): Situation[] {
  const all = rows(plan, SCORING.map((x) => ({ ...x, get: (f) => f.groundScoring?.[x.key] })));
  return all.some((r) => r.key !== "par") ? all : [];
}

/** Whether any side has enough decided matches in any row for a win % to show. A card without one would only say "too few". */
export function readable(rows: Situation[], minMatches: number): boolean {
  return rows.some((r) => [r.team, r.opponent].some((x) => x && decided(x) >= minMatches));
}

// --------------------------------------------------------------- key players

export type BatterLine = { id: string; name: string; slug: string | null; innings: number; runs: number; average: number | null; strikeRate: number | null; hundreds: number; fifties: number; highest: number };
export type BowlerLine = { id: string; name: string; slug: string | null; type: string | null; innings: number; wickets: number; average: number | null; economy: number | null; strikeRate: number | null; fiveWickets: number };

export function batterLines(rows: TeamFormat["topBatters"], limit: number): BatterLine[] {
  return rows.slice(0, limit).map((b) => {
    const x = batRates({ balls: b.balls, runs: b.runs, outs: b.outs, dots: 0, fours: 0, sixes: 0 });
    return { id: b.playerId, name: b.name, slug: b.slug, innings: b.innings, runs: b.runs, average: x.average, strikeRate: x.strikeRate, hundreds: b.hundreds, fifties: b.fifties, highest: b.highest };
  });
}

export function bowlerLines(rows: TeamFormat["topBowlers"], limit: number, people: MatchupPlan["people"], label: (key: string) => string): BowlerLine[] {
  return rows.slice(0, limit).map((b) => {
    const x = bowlRates({ balls: b.balls, runs: b.runsConceded, wickets: b.wickets, dots: 0, fours: 0, sixes: 0 });
    const type = people[b.playerId]?.bowlingType ?? null;
    return { id: b.playerId, name: b.name, slug: b.slug, type: type && label(type), innings: b.innings, wickets: b.wickets, average: x.average, economy: x.economy, strikeRate: x.strikeRate, fiveWickets: b.fiveWickets };
  });
}

export type WeakSpot = {
  id: string;
  name: string;
  slug: string | null;
  weakness: {
    situation: string;
    measure: string;
    here: string;
    usual: string | null;
    /** Percent change from the player's own overall figure. */
    change: number | null;
    balls: number;
    /** This team's leading bowlers of the type the batter is weak against. */
    bowlers: string[];
  } | null;
};

function weakness(t: TraitRow | undefined, team: MatchupSide, people: MatchupPlan["people"]): WeakSpot["weakness"] {
  if (!t) return null;
  const d = t.metric === "economy" ? 2 : 1;
  const term = metricTerm(t.discipline, t.metric);
  const vsType = t.dimensionKey === "vs_type" || t.dimensionKey === "vs_type_sr";
  return {
    situation: claimSituation(t),
    measure: term ? GLOSSARY[term].term : t.metricLabel,
    here: num(t.value, d),
    usual: t.baseline === null ? null : num(t.baseline, d),
    change: t.baseline ? (100 * (t.value - t.baseline)) / t.baseline : null,
    balls: t.balls,
    bowlers: vsType ? bowlersOf(team, people, t.subjectKey) : [],
  };
}

/** The opponent's leading players with each one's most unusual weakness (career, this format). */
export function weakSpots(plan: MatchupPlan, limit: number): { batters: WeakSpot[]; bowlers: WeakSpot[] } {
  const f = plan.opponent.figures;
  const spot = (p: { playerId: string; name: string; slug: string | null }, d: "batting" | "bowling"): WeakSpot => ({
    id: p.playerId,
    name: p.name,
    slug: p.slug,
    weakness: weakness(plan.people[p.playerId]?.weakness[d], plan.team, plan.people),
  });
  return {
    batters: (f?.topBatters ?? []).slice(0, limit).map((b) => spot(b, "batting")),
    bowlers: (f?.topBowlers ?? []).slice(0, limit).map((b) => spot(b, "bowling")),
  };
}

// -------------------------------------------------------------------- period

/** "Last 2 years", "Last 18 months". */
export function windowLabel(months: number): string {
  const years = months / 12;
  return Number.isInteger(years) && years > 1 ? `Last ${plural(years, "year")}` : `Last ${plural(months, "month")}`;
}

/** Why the recent figures say little for one or both sides, or null when both have enough decided matches. */
export function thinPeriod(plan: MatchupPlan, minMatches: number, matches: string): string | null {
  if (plan.period !== "recent") return null;
  const none = [plan.team, plan.opponent].filter((s) => !s.figures).map((s) => s.name);
  const few = [plan.team, plan.opponent]
    .flatMap((s) => (s.figures && decided(s.figures.record) < minMatches ? [{ name: s.name, n: decided(s.figures.record) }] : []))
    .map((s, i) => (i ? `${s.name} only ${s.n}` : `${s.name} had only ${plural(s.n, "match", "matches")} with a result`));
  const said = [
    none.length ? `${none.join(" and ")} played no ${matches} in this period` : null,
    few.length ? few.join(" and ") : null,
  ].filter((x) => x !== null);
  return said.length ? `${said.join(", and ")}.` : null;
}
