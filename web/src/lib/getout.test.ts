import { describe, expect, it } from "vitest";
import { howOut, hunters, ladder, moments, planSteps, straight, sum, type Part } from "./getout";

const part = (key: string, balls: number, runs: number, outs: number): Part => ({ key, label: key, balls, runs, outs });
const usual = { balls: 10_000, runs: 5_000, outs: 100 }; // 50 a wicket, one every 100 balls

describe("ladder", () => {
  it("puts the hardest first and the smallest samples last", () => {
    const rungs = ladder([part("pace", 5000, 3300, 55), part("spin", 3000, 1200, 40), part("even", 100, 40, 2)], usual);
    expect(rungs.map((r) => r.key)).toEqual(["spin", "pace", "even"]);
    expect(rungs[0]).toMatchObject({ average: 30, ballsPerOut: 75, level: "hard", clear: true, few: false });
    expect(rungs[2]).toMatchObject({ few: true, level: "even", clear: false });
  });

  it("does not let a handful of dismissals beat a long record", () => {
    // 25 from 6 dismissals is lower than 30 from 60, but says less.
    const [first, second] = ladder([part("few", 300, 150, 6), part("many", 5000, 1800, 60)], usual);
    expect([first.key, second.key]).toEqual(["many", "few"]);
    expect(first.change).toBeLessThan(second.change);
  });

  it("says when a gap can be luck", () => {
    expect(ladder([part("a", 700, 280, 7)], usual)[0]).toMatchObject({ level: "hard", clear: false }); // 7 for 5.6
    expect(ladder([part("a", 700, 280, 7)], { balls: 100, runs: 50, outs: 0 })).toEqual([]);
  });
});

describe("moments", () => {
  it("gives the chance of a wicket with each ball, beside the batter's usual and similar batters", () => {
    const [early, late] = moments([part("1-10", 1000, 300, 25), part("101+", 4000, 2400, 30)], usual, { "1-10": { balls: 10_000, runs: 1, outs: 300 } });
    expect(early).toMatchObject({ chance: 2.5, typical: 3, change: 150, clear: true });
    expect(late).toMatchObject({ chance: 0.75, typical: null, clear: false });
  });
});

describe("how the wickets came", () => {
  const rows = howOut([{ key: "lbw", label: "Lbw", count: 20 }, { key: "caught", label: "Caught", count: 60 }, { key: "bowled", label: "Bowled", count: 20 }], { caught: 700, bowled: 180, lbw: 120 });
  it("compares shares with those of similar batters", () => {
    expect(rows.map((r) => [r.key, r.share, r.typical])).toEqual([["caught", 60, 70], ["bowled", 20, 18], ["lbw", 20, 12]]);
    expect(straight(rows)).toEqual({ count: 40, share: 40, typical: 30 });
  });
  it("lists the bowlers with most wickets, the quicker one first when level", () => {
    const h = (name: string, balls: number, outs: number) => ({ name, balls, runs: 0, outs });
    expect(hunters([h("a", 200, 3), h("b", 90, 3), h("c", 500, 5), h("d", 10, 1)]).map((x) => x.name)).toEqual(["c", "b", "a"]);
  });
});

describe("planSteps", () => {
  const base = {
    name: "Smith", usual, lower: (s: string) => s.toLowerCase(),
    grounds: ladder([part("Even", 4000, 1400, 40), part("Pace", 6000, 3600, 60)], usual), scoring: [],
    bowling: ladder([part("Fast", 3000, 1050, 35), part("Off break", 3000, 2400, 25)], usual),
    faced: moments([part("1-10", 1000, 300, 25), part("11-20", 900, 400, 10)], usual),
    how: howOut([{ key: "bowled", label: "Bowled", count: 45 }, { key: "caught", label: "Caught", count: 55 }], { bowled: 30, caught: 70 }),
    hunters: [{ slug: "x", name: "A Bowler", team: "England", bowlingType: "rf", balls: 300, runs: 100, outs: 7 }],
  };

  it("makes a plan from what stands out, with the figures behind each step", () => {
    const steps = planSteps(base);
    expect(steps.map((s) => s.text)).toEqual(["Pick even", "Bowl fast", "Attack in the first 20 balls", "Bowl at the stumps", "Learn from A Bowler", "Do not rely on off break"]);
    expect(steps[1].why).toBe("Average 30.0 from 35 dismissals, against 50.0 overall. A wicket every 86 balls.");
    expect(steps[2].why).toBe("35 of 100 dismissals (35%) came in the first 20 balls Smith faced.");
  });

  it("leaves out what does not stand out", () => {
    const flat = ladder([part("Fast", 5000, 2500, 50), part("Off break", 5000, 2500, 50)], usual);
    expect(planSteps({ ...base, grounds: [], bowling: flat, faced: [], how: [], hunters: [] })).toEqual([]);
    expect(planSteps({ ...base, usual: { balls: 10, runs: 5, outs: 0 } })).toEqual([]);
  });

  it("adds parts up", () => {
    expect(sum([part("a", 1, 2, 3), part("b", 4, 5, 6)])).toEqual({ balls: 5, runs: 7, outs: 9 });
  });
});
