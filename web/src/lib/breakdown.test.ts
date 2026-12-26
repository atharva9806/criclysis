import { describe, expect, it } from "vitest";
import { breakdownViews, divergingScale, ends, changeStep, rankRows } from "./breakdown";
import type { PlanMetric, PlanRow } from "./plan";

const row = (key: string, balls: number, average: number | null): PlanRow => ({ key, dimension: key.split("|")[0], label: key.split("|").slice(1).join(", "), sub: null, balls, runs: 0, outs: 0, values: { average } });
const avg = (over: Partial<PlanMetric> = {}): PlanMetric => ({ key: "average", label: "Batting average", term: "battingAverage", suffix: "", digits: 1, higherIsBetter: true, overall: 40, ...over });

describe("breakdownViews", () => {
  it("has only the views and groups this build has splits for", () => {
    const old = breakdownViews({ type: [row("type|rf", 300, 30)], country: [row("country|India", 300, 30)], venue: [row("venue|Lord's", 300, 30)] }, "batting", [], 150);
    expect(old.map((v) => [v.label, v.groups.map((g) => g.title), v.venues.length])).toEqual([
      ["Ball", ["Type of bowling"], 0],
      ["Ground", [], 1],
      ["Country", ["Country"], 0],
    ]);
    const bowler = breakdownViews({ hand: [row("hand|left", 300, 30)], batOrder: [row("batOrder|top", 300, 30)], groundAssist: [row("groundAssist|spin", 300, 30)] }, "bowling", [], 240);
    expect(bowler.map((v) => [v.label, v.groups.map((g) => g.title)])).toEqual([
      ["Batter", ["Left- or right-hander", "Batting order"]],
      ["Ground", ["What the ground helps"]],
    ]);
  });

  it("puts each hand by phase in playing order, with gaps where nothing is stored", () => {
    const rows = {
      hand: [row("hand|right", 900, 24), row("hand|left", 600, 30)],
      phase: [row("phase|old_ball", 1000, 26), row("phase|new_ball", 500, 28)],
      handPhase: [row("handPhase|left|new_ball", 200, 35), row("handPhase|right|new_ball", 300, 22), row("handPhase|right|old_ball", 600, 25)],
    };
    const [v] = breakdownViews(rows, "bowling", ["new_ball", "old_ball", "second_new"], 240);
    expect(breakdownViews(rows, "bowling", ["new_ball", "old_ball"], 700)[0].heat).toBeNull();
    expect(v.heat!.columns).toEqual(["new_ball", "old_ball"]);
    expect(v.heat!.all.map((r) => r!.values.average)).toEqual([28, 26]);
    expect(v.heat!.rows.map((r) => [r.label, r.all!.balls, r.cells.map((c) => c?.values.average ?? null)])).toEqual([
      ["right", 900, [22, 25]],
      ["left", 600, [35, null]],
    ]);
  });
});

describe("rankRows", () => {
  const rows = [row("c|a", 500, 50), row("c|b", 500, null), row("c|c", 500, 30), row("c|d", 80, 5)];

  it("goes from weakest to strongest and keeps small samples apart", () => {
    const { ranked, small } = rankRows(rows, avg(), 150);
    expect(ranked.map((r) => r.label)).toEqual(["c", "a", "b"]); // never out is the best a batter can do
    expect(small.map((r) => r.label)).toEqual(["d"]);
    // For a bowler a high average is weak, and no wicket at all is weakest.
    expect(rankRows(rows, avg({ higherIsBetter: false }), 150).ranked.map((r) => r.label)).toEqual(["b", "a", "c"]);
  });

  it("picks the ends of a long list by sample-adjusted change", () => {
    const many = [row("v|lucky", 150, 20), row("v|solid", 2000, 25), row("v|usual", 900, 40), row("v|good", 900, 60), row("v|never", 200, null)];
    expect(ends(many, 3, avg(), "batting")).toBeNull();
    const names = (n: number) => {
      const e = ends(many, n, avg(), "batting")!;
      return [e.weakest, e.strongest].map((rs) => rs.map((r) => r.label));
    };
    expect(names(1)).toEqual([["solid"], ["never"]]);
    // Shown in the order of the figures, each list from its extreme inwards.
    expect(names(2)).toEqual([["lucky", "solid"], ["never", "good"]]);
  });
});

describe("divergingScale", () => {
  it("puts better on the right, whichever way the measure runs", () => {
    const up = divergingScale(avg(), [20, 60])!;
    expect([up.at(20), up.centre, up.at(60)]).toEqual([0, 0.5, 1]);
    const down = divergingScale(avg({ higherIsBetter: false }), [20, 60])!;
    expect([down.at(20), down.at(60)]).toEqual([1, 0]);
  });

  it("doesn't blow up small differences, and needs an overall figure", () => {
    const s = divergingScale(avg(), [39.6, 40.4])!;
    expect(s.at(40.4) - s.centre).toBeCloseTo(0.05);
    expect(divergingScale(avg({ overall: null }), [40])).toBeNull();
  });
});

describe("changeStep", () => {
  it("has two shades each way, and none within 4%", () => {
    expect([20, 36, 39, 44, 60].map((v) => changeStep(v, avg()))).toEqual([-2, -1, 0, 1, 2]);
    expect(changeStep(60, avg({ higherIsBetter: false }))).toBe(-2);
  });
});
