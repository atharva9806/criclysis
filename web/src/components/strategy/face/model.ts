/**
 * What the "face a bowler" page shows, put together from the record
 * (lib/data/face.ts) with the rules of lib/face.ts. Plain data, so the charts
 * that need the browser get it as props.
 */
import type { BowlerGroup, FaceRecord } from "@/lib/contract/db";
import { capitalise, dismissalLabel, formatKeyLabel, splitLabel, type LabelContext } from "@/lib/format";
import { FACE_BALLS, FACE_WICKETS, averageRows, facePlan, faceRows, settling, type AverageRow, type FaceRow, type SpellPart, type Spell } from "@/lib/face";
import { caught, howOut, straight, type HowOut } from "@/lib/getout";
import { shortName } from "@/lib/names";
import { KIND } from "../getout/marks";
import type { PlanStep } from "../getout/PlanSteps";
import type { Split } from "../getout/HowOut";

export type StageView = {
  id: string;
  title: string;
  /** What the columns stand for. */
  axis: string;
  /** Whether the runs tell bowlers apart here; if not, no column is marked. Wickets never do (lib/face.ts). */
  judged: boolean;
  /** Where all similar bowlers take their wickets: "most often on the batter's balls 1-10, one every 33". */
  pattern: string | null;
  items: (FaceRow & { short: string })[];
};
export type AverageView = { id: string; title: string; rows: AverageRow[] };

export type FaceView = {
  name: string;
  /** "in men's Tests" */
  inFormat: string;
  usual: Spell;
  enough: boolean;
  steps: PlanStep[];
  stages: StageView[];
  hands: AverageView[];
  grounds: AverageView[];
  places: AverageView[];
  how: HowOut[];
  straight: ReturnType<typeof straight> | null;
  /** The wickets of left- and right-handers, in the same three groups. */
  byHand: Split[];
  family: BowlerGroup;
  masters: FaceRecord["masters"];
};

const BANDS = ["1-10", "11-20", "21-30", "31-50", "51-100", "101+"];
const PHASE: Record<string, string> = { powerplay: "in the powerplay", middle: "in the middle overs", death: "at the death", new_ball: "with the new ball", old_ball: "with the old ball", second_new: "with the second new ball" };
const GROUND: Record<string, string> = { even: "grounds that favour neither pace nor spin" };

const GROUPS = [
  { key: "caught", label: "Caught", of: ["caught", "caught and bowled"] },
  { key: "straight", label: "Bowled or lbw", of: ["bowled", "lbw"] },
];
function handSplits(handHow: Readonly<Record<string, number>>): Split[] {
  return ["right", "left"].flatMap((hand) => {
    const mine = Object.entries(handHow).flatMap(([k, n]) => (k.startsWith(`${hand}|`) ? [[k.slice(hand.length + 1), n] as const] : []));
    const all = mine.reduce((n, [, c]) => n + c, 0);
    if (!all) return [];
    const groups = GROUPS.map((g) => ({ key: g.key, label: g.label, count: mine.reduce((n, [k, c]) => n + (g.of.includes(k) ? c : 0), 0) }));
    const other = all - groups.reduce((n, g) => n + g.count, 0);
    return [{ key: hand, label: `${capitalise(hand)}-handers`, all, groups: [...groups, { key: "other", label: "Other", count: other }].map((g) => ({ ...g, share: (100 * g.count) / all })) }];
  });
}

const rateOf = (t: { balls: number; outs: number } | null) => (t && t.balls ? t.outs / t.balls : 0);

export function faceView(record: Pick<FaceRecord, "formatKey" | "bowling" | "masters"> & { player: Pick<FaceRecord["player"], "scorecardName"> }, labels: LabelContext): FaceView | null {
  const b = record.bowling;
  if (!b) return null;
  const name = shortName(record.player.scorecardName);
  const label = formatKeyLabel(record.formatKey);
  const parts = (dimension: string): SpellPart[] =>
    Object.entries(b.parts[dimension] ?? {}).map(([key, t]) => ({ key, label: splitLabel(dimension, key, null, labels), ...t }));
  const typical = (dimension: string) => b.typical.splits[dimension];

  const stage = (id: string, title: string, axis: string, order: readonly string[], judged: boolean): StageView[] => {
    const all = parts(id);
    const rows = faceRows(order.flatMap((key) => all.find((p) => p.key === key) ?? []), typical(id));
    const items = rows.map((r) => ({ ...r, ...(judged ? {} : { scoring: "even" as const, clear: false }), short: id === "phase" ? r.label : r.key }));
    const top = [...items].sort((x, y) => rateOf(y.typical) - rateOf(x.typical))[0];
    const pattern = top?.typical?.outs ? `${top.label[0].toLowerCase()}${top.label.slice(1)}, one every ${Math.round(top.typical.balls / top.typical.outs)} balls` : null;
    return items.length > 1 ? [{ id, title, axis, judged, pattern, items }] : [];
  };
  const stages = [...stage("phase", "Phase of the innings", "Overs", labels.phases.map((p) => p.key), true), ...stage("batterIn", "How long the batter has been in", "The batter's balls", BANDS, false)];
  const view = (id: string, title: string): AverageView[] => {
    const rows = averageRows(parts(id), typical(id));
    return rows.length > 1 ? [{ id, title, rows }] : [];
  };
  const hands = [...view("hand", "Left- or right-handed"), ...view("batOrder", "Place in the batting order")];
  const grounds = [...view("groundAssist", "What the ground helps"), ...view("groundScoring", "How runs come there")];

  const how = howOut(Object.entries(b.how).map(([key, count]) => ({ key, label: dismissalLabel(key), count })), b.typical.how);
  const steps = facePlan({
    name,
    usual: b.usual,
    others: b.family === "all" ? "All bowlers" : "Similar bowlers",
    kind: `${KIND[b.family]} in ${label[0].toLowerCase()}${label.slice(1)}s`,
    settling: { own: settling(b.parts.batterIn), similar: settling(b.typical.splits.batterIn) },
    phases: stages.find((s) => s.id === "phase")?.items ?? [],
    at: (r) => PHASE[r.key] ?? `in the ${r.label.toLowerCase()}`,
    hands: hands.find((h) => h.id === "hand")?.rows ?? [],
    grounds: grounds.flatMap((g) => g.rows),
    groundText: (r) => GROUND[r.key] ?? r.label[0].toLowerCase() + r.label.slice(1),
    straight: how.length ? straight(how) : null,
    caught: how.length ? caught(how) : null,
    wickets: how.reduce((n, h) => n + h.count, 0),
    masters: record.masters,
  }).map((s) => ({ ...s, tone: s.tone === "good" ? ("easy" as const) : ("hard" as const), figures: s.figures.map((f) => ({ label: f.label, value: f.value, kind: f.kind, text: `${f.value.toFixed(f.digits)}${f.suffix ?? ""}` })) }));

  return {
    name,
    inFormat: `in ${label[0].toLowerCase()}${label.slice(1)}s`,
    usual: b.usual,
    enough: b.usual.balls >= FACE_BALLS && b.usual.outs >= FACE_WICKETS,
    steps,
    stages,
    hands,
    grounds,
    places: [...view("home", "Home or away"), ...view("country", "By country"), ...view("opposition", "By opponent")],
    how,
    straight: how.length ? straight(how) : null,
    byHand: handSplits(b.handHow),
    family: b.family,
    masters: record.masters,
  };
}
