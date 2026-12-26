import { describe, expect, it } from "vitest";
import type { CareerRow, PlayerDossier, SplitRow, TraitRow } from "@/lib/contract/db";
import { shrink } from "@/lib/breakdown";
import { splitLabel } from "@/lib/format";
import { toSplitRow } from "@/lib/metrics";
import { planSide, type PlanContext } from "./plan";
import { weakestRow } from "./weakspots";

const phases = [
  { key: "new_ball", label: "New ball (1-20)" },
  { key: "old_ball", label: "Old ball (21-80)" },
];
const ctx: PlanContext = {
  name: "Smith",
  label: (r) => splitLabel(r.dimension, r.subject, r.label, { bowlingTypes: { rf: { label: "Right-arm fast" }, ob: { label: "Off break" } }, phases }),
  phaseOrder: phases.map((p) => p.key),
  gates: { batting: 150, bowling: 240 },
};

const bat = (dimension: string, subject: string, balls: number, runs: number, outs: number): SplitRow =>
  toSplitRow({ discipline: "batting", dimension, subject, label: null, balls, runs, outs, wickets: null, dots: 0, fours: 0, sixes: 0, innings: null });
const bowl = (dimension: string, subject: string, balls: number, runs: number, wickets: number): SplitRow =>
  toSplitRow({ discipline: "bowling", dimension, subject, label: null, balls, runs, outs: null, wickets, dots: 0, fours: 0, sixes: 0, innings: null });
const by = (rows: SplitRow[]) => Object.groupBy(rows, (r) => r.dimension) as Record<string, SplitRow[]>;

const claim = (over: Partial<TraitRow>): TraitRow => ({
  kind: "weakness",
  rank: 1,
  discipline: "batting",
  dimension: "Country",
  dimensionKey: "country",
  subject: "India",
  subjectKey: "India",
  metric: "average",
  metricLabel: "average",
  value: 30,
  baseline: 40,
  cohortMedian: 38,
  percentile: 10,
  balls: 900,
  confidence: "high",
  higherIsBetter: true,
  text: "",
  ...over,
});

// Overall: average 40, strike rate 50 (bat); average 25, economy 3, strike rate 50 (ball).
const career = { balls: 4000, runs: 2000, outs: 50, batAvg: 40, batSr: 50, bowlBalls: 6000, runsConceded: 3000, wickets: 120, bowlAvg: 25, bowlEcon: 3, bowlSr: 50 } as CareerRow;
const batting = (rows: SplitRow[], attack: TraitRow[] = [], avoid: TraitRow[] = []) =>
  planSide({ player: {}, formatKey: "test-m", career, batting: { attack, avoid, splits: by(rows) }, bowling: null, grounds: {} } as unknown as PlayerDossier, "batting", ctx)!.weakSpots;
const bowling = (rows: SplitRow[], weaknesses: TraitRow[] = [], strengths: TraitRow[] = []) =>
  planSide({ player: {}, formatKey: "test-m", career, batting: null, bowling: { weaknesses, strengths, splits: by(rows) }, grounds: {} } as unknown as PlayerDossier, "bowling", ctx)!.weakSpots;

describe("weak spots from stored claims", () => {
  const claims = [claim({ value: 30 }), claim({ rank: 2, subject: "England", subjectKey: "England", value: 25, balls: 400, confidence: "medium" })];

  it("follows the pipeline's order, not the lowest figure, and lists the next ones", () => {
    const [c] = batting([bat("country", "Wales", 200, 100, 10)], claims);
    expect(c.weakest).toMatchObject({ label: "India", situation: "In India", value: 30, balls: 900, confidence: "high", summary: "Smith gets out more cheaply." });
    expect(c.also.map((s) => s.label)).toEqual(["England"]);
    expect(c.metric).toMatchObject({ key: "average", overall: 40 });
  });

  it("mentions a bigger drop that is less unusual among comparable players", () => {
    const rows = [bat("country", "India", 900, 450, 15), bat("country", "England", 1500, 750, 40), bat("country", "Wales", 160, 78, 3)]; // 30, 18.8, 26
    const [c] = batting(rows, claims.slice(0, 1));
    expect([c.weakest!.label, c.bigger!.label, c.bigger!.value]).toEqual(["India", "England", 18.75]);
    // Listed already, or smaller once its sample is allowed for: nothing to add.
    expect(batting(rows, claims)[0].bigger).toBeNull();
    expect(batting([rows[0], rows[2]], claims.slice(0, 1))[0].bigger).toBeNull();
  });

  it("puts a better sample before a low-confidence claim", () => {
    const [c] = batting([], [claim({ subject: "Wales", subjectKey: "Wales", confidence: "low" }), ...claims.slice(1)]);
    expect(c.weakest!.label).toBe("England");
  });

  it("shows the average when one situation has claims on two measures", () => {
    const type = { dimensionKey: "vs_type", subject: "Right-arm fast", subjectKey: "rf" };
    const [c] = batting([], [claim({ ...type, dimensionKey: "vs_type_sr", metric: "strike_rate", value: 40, baseline: 50 }), claim({ ...type, rank: 2, value: 28 })]);
    expect(c.aspect).toBe("kind");
    expect(c.weakest).toMatchObject({ situation: "Against right-arm fast bowling", value: 28, summary: "Smith scores more slowly and gets out more cheaply." });
  });

  it("never leads with a situation that cuts both ways", () => {
    const death = { dimensionKey: "phase_avg", subject: "New ball (1-20)", subjectKey: "new_ball" };
    const fast = claim({ ...death, dimensionKey: "phase", kind: "strength", metric: "strike_rate", value: 70, baseline: 50 });
    const rows = [bat("phase", "new_ball", 900, 630, 21), bat("phase", "old_ball", 3100, 1370, 29)];
    const [c] = batting(rows, [claim(death)], [fast]);
    expect(c.weakest).toBeNull();
    expect(c.strongest).toBeNull();
    expect(c.none).toBe("Of 2 with at least 150 balls, none is clearly worse than Smith overall.");
  });

  it("still leads with a situation that is only slightly made up for", () => {
    // JJ Bumrah's second new ball in Tests: far more wickets, a few more runs.
    const second = { discipline: "bowling" as const, subject: "Second new ball (81+)", subjectKey: "second_new", higherIsBetter: false };
    const [c] = bowling(
      [],
      [claim({ ...second, dimensionKey: "phase", metric: "economy", value: 3.3, baseline: 3 }), claim({ ...second, rank: 2, dimensionKey: "phase_sr", subject: "New ball (1-20)", subjectKey: "new_ball", metric: "strike_rate", value: 60, baseline: 50 })],
      [claim({ ...second, kind: "strength", dimensionKey: "phase_sr", metric: "strike_rate", value: 37, baseline: 50 })],
    );
    expect([c.weakest!.situation, c.strongest!.label]).toEqual(["With the new ball (overs 1-20)", "Second new ball (81+)"]);
  });

  it("compares the strongest on the same measure as the weakest", () => {
    const hand = { discipline: "bowling" as const, dimensionKey: "vs_hand_econ", metric: "economy", higherIsBetter: false, baseline: 3 };
    const [c] = bowling([], [claim({ ...hand, subject: "Left-handed batters", subjectKey: "left", value: 3.6 })], [
      claim({ ...hand, kind: "strength", dimensionKey: "vs_hand", metric: "average", subject: "Right-handed batters", subjectKey: "right", value: 20, baseline: 25 }),
      claim({ ...hand, kind: "strength", rank: 2, subject: "Right-handed batters", subjectKey: "right", value: 2.7 }),
    ]);
    expect(c.metric.key).toBe("economy");
    expect([c.weakest!.value, c.metric.overall, c.strongest!.value]).toEqual([3.6, 3, 2.7]);
  });

  it("reads the new ground and batting-order claims", () => {
    const spots = bowling(
      [],
      [
        claim({ discipline: "bowling", dimensionKey: "ground_assist", subject: "Spin-friendly grounds", subjectKey: "spin", value: 33, baseline: 25, higherIsBetter: false }),
        claim({ discipline: "bowling", rank: 2, dimensionKey: "bat_order", subject: "Top order (1-3)", subjectKey: "top", value: 31, baseline: 25, higherIsBetter: false }),
      ],
    );
    expect(spots.map((s) => [s.aspect, s.weakest!.situation])).toEqual([
      ["kind", "To the top order (numbers 1-3)"],
      ["ground", "At spin-friendly grounds"],
    ]);
  });
});

describe("weak spots from the player's own splits", () => {
  it("ignores splits below the gate and weighs the rest by their sample", () => {
    const [c] = batting([
      bat("country", "Wales", 149, 60, 12), // average 5, too few balls
      bat("country", "Ireland", 160, 80, 3), // 26.7, pulled to 34.1
      bat("country", "India", 1800, 900, 32), // 28.1, pulled to 29.3
      bat("country", "England", 1000, 500, 6), // 83.3
    ]);
    expect(c.weakest).toMatchObject({ label: "India", value: 28.125, balls: 1800, confidence: null });
    expect(c.also).toEqual([]); // Ireland rests on 3 dismissals
    expect(c.strongest!.label).toBe("England");
    expect(shrink(26.6667, 40, 160, 200)).toBeCloseTo(34.07, 2);
  });

  it("calls nothing a weak spot that chance could explain, but shows what comes closest", () => {
    // 30 dismissals where an average of 40 would bring 22.5: 1.6 standard errors.
    const [c] = batting([bat("country", "India", 1800, 900, 30), bat("country", "England", 1000, 500, 12)]);
    expect([c.weakest, c.lowest]).toMatchObject([null, { label: "India", value: 30, balls: 1800 }]);
    expect(c.none).toBe("Of 2 with at least 150 balls, none is clearly worse than Smith overall.");
    // About level: not even that.
    expect(batting([bat("country", "India", 1800, 900, 23)])[0].lowest).toBeNull();
  });

  it("weighs a bowler's few wickets the same way", () => {
    // 2 wickets where an average of 25 would bring 6: the average of 75 looks dramatic and isn't clear; at 12 there it is.
    expect(bowling([bowl("country", "India", 300, 150, 2)])[0]).toMatchObject({ weakest: null, lowest: { value: 75 } });
    expect(bowling([bowl("country", "India", 600, 300, 4)])[0].weakest).toMatchObject({ label: "India", value: 75 });
  });

  it("doesn't judge a scoring rate on the player's own record", () => {
    // Only the economy rate has a claimed strength, and nothing is clear on the average.
    const strong = claim({ kind: "strength", discipline: "bowling", dimensionKey: "ground_scoring", subject: "Low-scoring grounds", subjectKey: "low", metric: "economy", value: 2.5, baseline: 3, higherIsBetter: false });
    const [g] = bowling([bowl("groundScoring", "high", 3000, 1700, 68), bowl("groundScoring", "low", 1500, 625, 25)], [], [strong]);
    expect(g.metric.key).toBe("economy");
    expect(g).toMatchObject({ weakest: null, lowest: { label: "High-scoring grounds", value: 3.4 }, strongest: { label: "Low-scoring grounds" } });
  });

  it("never answers with grounds that take no side", () => {
    const even = claim({ dimensionKey: "ground_assist", subject: "Grounds that favour neither", subjectKey: "even", value: 20 });
    const [g] = batting([bat("groundAssist", "even", 3000, 1000, 50), bat("groundScoring", "par", 3000, 1000, 50), bat("groundAssist", "spin", 100, 50, 1)], [even]);
    expect(g).toMatchObject({ aspect: "ground", weakest: null, strongest: null, lowest: null, none: "Only neutral grounds have the 150 balls it takes to judge yet." });
  });

  it("works on every new split of a bowler, where a higher figure is worse", () => {
    const spots = bowling([
      bowl("hand", "right", 4000, 2000, 90),
      bowl("batOrder", "top", 2000, 1100, 30), // 36.7
      bowl("batOrder", "tail", 1200, 400, 40), // 10
      bowl("groundAssist", "pace", 2500, 1100, 60), // 18.3
      bowl("groundAssist", "spin", 900, 600, 15), // 40
      bowl("groundScoring", "high", 1500, 900, 30), // 30
    ]);
    expect(spots.map((s) => [s.aspect, s.weakest!.situation, s.strongest!.label])).toEqual([
      ["kind", "To the top order (numbers 1-3)", "Lower order (8-11)"],
      ["ground", "At spin-friendly grounds", "Pace-friendly grounds"],
    ]);
    expect(spots[0].weakest!.summary).toBe("Smith pays more for each wicket.");
  });

  it("skips a split that is made up for on the other measure", () => {
    const rows = [bat("phase", "new_ball", 1000, 800, 32), bat("phase", "old_ball", 3000, 1200, 30)]; // 25 at 80, 40 at 40
    const side = { discipline: "batting" as const, gate: 150, metrics: planSide({ player: {}, career, batting: { attack: [], avoid: [], splits: by(rows) }, bowling: null, grounds: {} } as unknown as PlayerDossier, "batting", ctx)!.metrics };
    const drawn = (balls: number, runs: number, outs: number) => ({ key: "x", dimension: "phase", label: "x", sub: null, balls, runs, outs, values: { average: runs / outs, strikeRate: (100 * runs) / balls } });
    const avg = side.metrics[0];
    expect(weakestRow([drawn(1000, 800, 32)], avg, side)).toBeNull();
    // A little faster doesn't make up for a much lower average.
    expect(weakestRow([drawn(1000, 520, 26)], avg, side)?.outs).toBe(26);
  });

  it("says why when nothing qualifies, and leaves out what the build doesn't have", () => {
    expect(batting([bat("country", "India", 100, 50, 1)]).map((s) => [s.aspect, s.weakest, s.none])).toEqual([["country", null, "Nothing has the 150 balls it takes to judge yet."]]);
    expect(batting([bat("country", "India", 396, 190, 5), bat("country", "Wales", 80, 20, 1)])[0].none).toBe("Only one has the 150 balls it takes to judge: India.");
  });
});
