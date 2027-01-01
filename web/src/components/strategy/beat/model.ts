/**
 * What the "beat a team" page shows, put together from the side's present
 * players (lib/data/beat.ts) and its results, with the rules of lib/beat.ts,
 * lib/getout.ts and lib/face.ts. Plain data.
 */
import type { SideMeetings, SidePlayer, SideRecord, TeamPage } from "@/lib/contract/db";
import type { Record5 } from "@/lib/contract/pipeline";
import { battersAgainst, bowlersAgainst, chance, pickEasy, pickHard, pickPhase, runsByPhase, shareOf, worstOf, type Bowler, type Contrast, type Share, type SideRow } from "@/lib/beat";
import { verdict, type Verdict } from "@/lib/duel";
import { FACE_BALLS, FACE_WICKETS, hardStart, settling } from "@/lib/face";
import { fmtOfKey } from "@/lib/data/rows";
import { decided, splitLabel, type LabelContext } from "@/lib/format";
import { RANK_BALLS, RANK_OUTS, sum, type Tally } from "@/lib/getout";
import { possessive, shortName } from "@/lib/names";
import { faceView } from "../face/model";
import { getOutView, inSentence, othersThere } from "../getout/model";
import { othersText, type PlanStep } from "../getout/PlanSteps";

/** One line of a player's card: "Bowl left-arm fast-medium", with the figure and what is usual. */
export type CardStep = { id: string; text: string; here: string; /** "usually 50.9", "expected 5.6" or "similar players 30%" */ beside: string | null; measure: string; clear: boolean; tone: "hard" | "easy" };
export type Card = { player: SidePlayer; short: string; steps: CardStep[]; /** Fewer balls than a plan needs. */ few: boolean };

export type SideView = {
  name: string;
  steps: PlanStep[];
  batters: Card[];
  bowlers: Card[];
  results: { title: string; rows: { key: string; label: string; r: Record5 }[] }[];
  /** Whether a new batter is in the most danger, against every one of the side's kinds of bowler. */
  hardStart: boolean;
  /** "the last 2 years" or "every match in the data" */
  period: string;
  record: Record5 | null;
};

const toCard = (steps: readonly PlanStep[], keep: (s: PlanStep) => boolean, max = 3): CardStep[] =>
  steps
    .filter(keep)
    .map((s) => {
      const [here, usual] = [s.figures.find((f) => f.kind === "here"), s.figures.find((f) => f.kind === "overall") ?? s.figures.find((f) => f.kind === "similar")];
      const word = usual?.kind === "similar" ? (usual.label.startsWith("All bowlers") ? "all bowlers" : "similar players") : usual?.label === "To be expected" ? "expected" : "usually";
      return { id: s.id, text: s.text, here: here?.text ?? "", beside: usual ? `${word} ${usual.text}` : null, measure: s.measure, clear: s.clear, tone: s.tone };
    })
    .sort((a, b) => Number(b.clear) - Number(a.clear))
    .slice(0, max);

/** The batting record with the figures of similar batters put back. */
const battingOf = (p: SidePlayer, side: SideRecord) => p.batting && { ...p.batting, typical: side.typical.batting[p.batting.group] ?? { splits: {}, how: {} } };
const bowlingOf = (p: SidePlayer, side: SideRecord) => p.bowling && { ...p.bowling, typical: side.typical.bowling[p.bowling.family] ?? { splits: {}, how: {} } };

/** A regular bowler in this side, not a batter who has turned an arm over. */
export const isBowler = (p: SidePlayer) => p.bowling !== null && p.recent.bowl.balls >= 60 && p.bowling.usual.balls >= FACE_BALLS;

const one = (n: number) => n.toFixed(1);
const place = (p: SidePlayer) => p.position ?? 12;

export function sideView(side: SideRecord, page: TeamPage | null, period: "recent" | "all", labels: LabelContext): SideView {
  const { name } = side.team;
  const fmt = fmtOfKey(side.formatKey);
  const own = possessive(name);
  const batting = [...side.players].filter((p) => p.batting && p.position !== null).sort((a, b) => place(a) - place(b) || b.recent.bat.runs - a.recent.bat.runs);
  const bowling = side.players.filter(isBowler).sort((a, b) => b.recent.bowl.balls - a.recent.bowl.balls);

  const batters = batting.map((player): Card => {
    const record = battingOf(player, side)!;
    const v = getOutView({ player, formatKey: side.formatKey, batting: record, hunters: [] }, labels);
    const enough = record.usual.balls >= RANK_BALLS && record.usual.outs >= RANK_OUTS;
    return { player, short: shortName(player.scorecardName), few: !enough, steps: v && enough ? toCard(v.steps.map((s) => ({ ...s, tone: s.id === "avoid" ? ("easy" as const) : ("hard" as const) })), () => true) : [] };
  });
  const bowlers = bowling.map((player): Card => {
    const record = bowlingOf(player, side)!;
    const v = faceView({ player, formatKey: side.formatKey, bowling: record, masters: [] }, labels);
    const enough = record.usual.balls >= FACE_BALLS && record.usual.outs >= FACE_WICKETS;
    // Getting through the first 20 balls holds against every bowler, so it is said once, not on every card.
    return { player, short: shortName(player.scorecardName), few: !enough, steps: v && enough ? toCard(v.steps, (s) => s.id !== "settle") : [] };
  });

  const steps: PlanStep[] = [];
  const averages = (r: SideRow, here: string): PlanStep["figures"] => [
    { label: here, value: r.average!, text: one(r.average!), kind: "here" },
    { label: "To be expected", value: r.expectedAverage!, text: one(r.expectedAverage!), kind: "overall" },
  ];
  const lab = (dimension: string) => (key: string) => splitLabel(dimension, key, null, labels);

  // With the ball.
  const against = (dimension: string) => battersAgainst(batting.map((p) => p.batting!.parts[dimension]), lab(dimension));
  const types = against("type");
  const bowled = [...types, ...against("family")];
  const similar = Object.values(side.typical.batting);
  /** What batters like these do against it, as in the plan for one batter. */
  const others = (r: SideRow) => {
    const dimension = types.includes(r) ? "type" : "family";
    const there = sum(similar.flatMap((t) => t.splits[dimension]?.[r.key] ?? []));
    const all = sum(similar.flatMap((t) => Object.values(t.splits[dimension] ?? {})));
    return othersText({ id: r.change < 0 ? "bowling" : "avoid", others: othersThere(there, all, "average") });
  };
  const familyOf = (key: string) => labels.bowlingTypes[key]?.family ?? key;
  const sure = (rows: (SideRow | undefined)[]) => rows.flatMap((r) => r ?? []).sort((a, b) => Number(b.clear) - Number(a.clear) || a.luck - b.luck)[0];
  const hard = sure([pickHard(bowled)]);
  if (hard) steps.push({ id: "bowl", tone: "hard", text: `Bowl ${inSentence(hard.label)} at them`, why: `${own} batters average ${one(hard.average!)} against it, from ${hard.outs} dismissals. Their own records suggest ${one(hard.expectedAverage!)}.`, aside: others(hard), clear: hard.clear, measure: "Batting average", figures: averages(hard, "Against it") });
  // "Bowl pace" is true, but the kind of pace is what a captain can choose.
  const best = hard && !types.includes(hard) ? pickHard(types.filter((r) => r.clear && familyOf(r.key) === hard.key)) : undefined;
  if (best) steps.push({ id: "above-all", tone: "hard", text: `Above all, ${inSentence(best.label)}`, why: `${own} batters average ${one(best.average!)} against it, from ${best.outs} dismissals. Their own records suggest ${one(best.expectedAverage!)}.`, aside: others(best), clear: true, measure: "Batting average", figures: averages(best, "Against it") });
  const easy = sure([pickEasy(bowled)]);
  if (easy && (!hard || familyOf(easy.key) !== familyOf(hard.key) || (easy.key !== familyOf(easy.key) && hard.key !== familyOf(hard.key))))
    steps.push({ id: "avoid", tone: "easy", text: `Do not rely on ${inSentence(easy.label)}`, why: `${own} batters average ${one(easy.average!)} against it, from ${easy.outs} dismissals. Their own records suggest ${one(easy.expectedAverage!)}.`, aside: others(easy), clear: easy.clear, measure: "Batting average", figures: averages(easy, "Against it") });

  const shares = (s: Share): PlanStep["figures"] => [
    { label: name, value: (100 * s.count) / s.all, text: `${Math.round((100 * s.count) / s.all)}%`, kind: "here" },
    { label: "Similar players", value: (100 * s.expected) / s.all, text: `${Math.round((100 * s.expected) / s.all)}%`, kind: "similar" },
  ];
  const [STRAIGHT, CAUGHT] = [["bowled", "lbw"], ["caught", "caught and bowled"]];
  const wide = (s: Share) => s.all >= 50 && (100 * (s.count - s.expected)) / s.all >= 3;
  const beyond = (s: Share) => chance(s.expected, s.count) < 0.05;
  const outs = batting.map((p) => ({ how: p.batting!.how, typical: side.typical.batting[p.batting!.group]?.how }));
  const [bowledOut, caughtOut] = [shareOf(outs, STRAIGHT), shareOf(outs, CAUGHT)];
  const share = (s: Share) => `${Math.round((100 * s.count) / s.all)}%`;
  if (wide(bowledOut)) steps.push({ id: "straight", tone: "hard", text: "Bowl at their stumps", why: `${share(bowledOut)} of ${own} dismissals were bowled or lbw, more than for similar batters.`, clear: beyond(bowledOut), measure: "Share bowled or lbw", figures: shares(bowledOut) });
  else if (wide(caughtOut)) steps.push({ id: "caught", tone: "hard", text: "Look for the catch", why: `${share(caughtOut)} of ${own} dismissals were caught, more than for similar batters.`, clear: beyond(caughtOut), measure: "Share caught", figures: shares(caughtOut) });

  // With the bat.
  const spells = (dimension: string): Bowler[] =>
    bowling.map((p) => ({ parts: Object.entries(p.bowling!.parts[dimension] ?? {}).map(([key, t]) => ({ key, label: lab(dimension)(key), ...t })), typical: side.typical.bowling[p.bowling!.family]?.splits[dimension] }));
  const phases = runsByPhase(spells("phase"), labels.phases);
  const chanceToScore = pickPhase(phases, true);
  const PHASE: Record<string, string> = { powerplay: "in the powerplay", middle: "in the middle overs", death: "at the death", new_ball: "off the new ball", old_ball: "off the old ball", second_new: "off the second new ball" };
  if (chanceToScore)
    steps.push({
      id: "score",
      tone: "easy",
      text: `Score ${PHASE[chanceToScore.key] ?? `in the ${chanceToScore.label.toLowerCase()}`}`,
      why: `${own} bowlers go for ${one(chanceToScore.economy)} an over then. Their own records suggest ${one(chanceToScore.expected)}.`,
      clear: chanceToScore.clear,
      measure: "Runs an over",
      figures: [
        { label: "Then", value: chanceToScore.economy, text: one(chanceToScore.economy), kind: "here" },
        { label: "To be expected", value: chanceToScore.expected, text: one(chanceToScore.expected), kind: "overall" },
      ],
    });
  const hands = bowlersAgainst(spells("hand"), lab("hand"));
  const hand = pickEasy(hands);
  if (hand) steps.push({ id: "hand", tone: "easy", text: `Send in ${hand.key}-handers`, why: `Each wicket of a ${hand.key}-hander costs ${own} bowlers ${one(hand.average!)} runs. Their own records suggest ${one(hand.expectedAverage!)}.`, clear: hand.clear, measure: "Runs per wicket", figures: averages(hand, `Against ${hand.key}-handers`) });
  const took = bowling.map((p) => ({ how: p.bowling!.how, typical: side.typical.bowling[p.bowling!.family]?.how }));
  const [bowledThem, caughtThem] = [shareOf(took, STRAIGHT), shareOf(took, CAUGHT)];
  if (wide(bowledThem)) steps.push({ id: "guard", tone: "hard", text: "Guard your stumps", why: `${share(bowledThem)} of their bowlers' wickets were bowled or lbw, more than for similar bowlers.`, clear: beyond(bowledThem), measure: "Share bowled or lbw", figures: shares(bowledThem) });
  else if (wide(caughtThem)) steps.push({ id: "beware", tone: "hard", text: "Beware the catch", why: `${share(caughtThem)} of their bowlers' wickets were caught, more than for similar bowlers.`, clear: beyond(caughtThem), measure: "Share caught", figures: shares(caughtThem) });

  // The match: from the side's results.
  const { recent } = page?.detail ?? {};
  const use = period === "recent" && recent ? recent : page ? { ...page.detail, record: page.record } : null;
  const span = period === "recent" && recent ? "in the last 2 years" : "in our data";
  const wins = (c: Contrast): PlanStep["figures"] => [
    { label: c.bad.label, value: c.bad.r.winPct!, text: `${Math.round(c.bad.r.winPct!)}%`, kind: "here" },
    { label: c.good.label, value: c.good.r.winPct!, text: `${Math.round(c.good.r.winPct!)}%`, kind: "overall" },
  ];
  const told = (c: Contrast) => `${name} won ${c.bad.r.won} of ${decided(c.bad.r)} ${c.bad.label.toLowerCase()} ${span}, and ${c.good.r.won} of ${decided(c.good.r)} ${c.good.label.toLowerCase()}.`;
  const second = fmt === "test" ? "Batting second" : "Chasing";
  const order = use ? worstOf([{ label: "Batting first", r: use.batFirstChase.battingFirst }, { label: second, r: use.batFirstChase.chasing }]) : null;
  if (order) steps.push({ id: "order", tone: "hard", text: order.bad.label === "Batting first" ? "Make them bat first" : fmt === "test" ? "Make them bat second" : "Make them chase", why: told(order), clear: order.clear, measure: "Matches won", figures: wins(order) });
  const KINDS: { key: "pace" | "spin" | "even"; label: string; pick: string }[] = [
    { key: "pace", label: "On pace-friendly grounds", pick: "pace-friendly grounds" },
    { key: "spin", label: "On spin-friendly grounds", pick: "spin-friendly grounds" },
    { key: "even", label: "On grounds that favour neither", pick: "grounds that favour neither pace nor spin" },
  ];
  const ground = use?.groundAssist ? worstOf(KINDS.map((k) => ({ label: k.label, r: use.groundAssist![k.key] }))) : null;
  if (ground) steps.push({ id: "ground", tone: "hard", text: `Play them on ${KINDS.find((k) => k.label === ground.bad.label)!.pick}`, why: told(ground), clear: ground.clear, measure: "Matches won", figures: wins(ground) });

  const some = (rows: { key: string; label: string; r: Record5 | null | undefined }[]) => rows.flatMap(({ r, ...x }) => (r && r.matches ? [{ ...x, r }] : []));
  const results = use
    ? [
        { title: fmt === "test" ? "Batting first or second" : "Batting first or chasing", rows: some([{ key: "first", label: "Batting first", r: use.batFirstChase.battingFirst }, { key: "second", label: second, r: use.batFirstChase.chasing }]) },
        { title: "Home or away", rows: some([{ key: "home", label: "At home", r: use.venueType.home }, { key: "away", label: "Away", r: use.venueType.away }, { key: "neutral", label: "Neutral ground", r: use.venueType.neutral }]) },
        { title: "Kind of ground", rows: some(KINDS.map((k) => ({ key: k.key, label: k.pick[0].toUpperCase() + k.pick.slice(1), r: use.groundAssist?.[k.key] }))) },
      ].filter((x) => x.rows.length > 1)
    : [];

  const kinds = Object.values(side.typical.bowling);
  return { name, steps, batters, bowlers, results, hardStart: kinds.length > 0 && kinds.every((k) => hardStart(settling(k.splits.batterIn))), period: span, record: use?.record ?? null };
}

export type Cell = { balls: number; runs: number; outs: number; v: Verdict } | null;
export type Grid = { bowlers: SidePlayer[]; rows: { batter: SidePlayer; cells: Cell[] }[]; /** Pairs that have met for long enough to say something. */ told: number };

/** One side's batters against the other's bowlers, each pair judged by the rules of the face to face. */
export function meetingGrid(batters: readonly SidePlayer[], bowlers: readonly SidePlayer[], m: SideMeetings, format: ReturnType<typeof fmtOfKey>): Grid {
  const none: Tally = { balls: 0, runs: 0, outs: 0 };
  const rows = batters.map((batter) => ({
    batter,
    cells: bowlers.map((bowler): Cell => {
      const t = m.met[batter.sourceId]?.[bowler.sourceId];
      if (!t || !t[2]) return null;
      const [innings, runs, balls, dots, fours, sixes, outs] = t;
      const v = verdict({ formats: [{ format, tally: { innings, runs, balls, dots, fours, sixes, outs }, batter: m.batters[batter.sourceId] ?? none, bowler: m.bowlers[bowler.sourceId] ?? none, everyone: m.everyone }], meetings: [] });
      return { balls, runs, outs, v };
    }),
  }));
  return { bowlers: [...bowlers], rows, told: rows.reduce((n, r) => n + r.cells.filter((c) => c && c.v.kind !== "few").length, 0) };
}
