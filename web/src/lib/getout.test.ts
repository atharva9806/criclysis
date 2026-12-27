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

  it("asks for a wider gap in a longer list, where luck puts something far out more often", () => {
    const odd = part("odd", 1000, 500, 15); // 15 for 10: about 1 time in 12
    const plain = ["a", "b", "c", "d"].map((k) => part(k, 1000, 500, 10));
    expect(ladder([odd], usual)[0]).toMatchObject({ level: "hard", clear: true });
    expect(ladder([odd, ...plain], usual)[0]).toMatchObject({ key: "odd", level: "hard", clear: false });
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
    expect(steps[2]).toMatchObject({ why: "35 of 100 dismissals (35%) came in the first 20 balls of an innings, which are 19% of the balls Smith faced.", clear: true });
    expect(steps[4].why).toBe("A Bowler got Smith out 7 times in 300 balls, at an average of 14.3 against 50.0 overall.");
  });

  it("judges a ground by every dismissal and the bowling by those while facing", () => {
    const grounds = ladder([part("Pace", 6000, 2400, 60)], { balls: 10_000, runs: 5_000, outs: 104 });
    expect(planSteps({ ...base, grounds })[0].why).toBe("Average 40.0 there from 60 dismissals, against 48.1 overall.");
  });

  it("judges the first 20 balls as one, not by the first 10", () => {
    const step = (first: Part, second: Part, typicalRise?: number) => planSteps({ ...base, faced: moments([first, second], usual), typicalRise }).find((s) => s.id === "when");
    // 15 out for 10 expected at first, then 6 for 10: 21 for 20 is no more than usual.
    expect(step(part("1-10", 1000, 300, 15), part("11-20", 1000, 500, 6))).toBeUndefined();
    // Neither band is far out, but together they are 25 for 20.
    expect(step(part("1-10", 1000, 300, 12), part("11-20", 1000, 500, 13))).toMatchObject({ clear: false });
    expect(step(part("1-10", 1000, 300, 14), part("11-20", 1000, 500, 16), 5)).toMatchObject({ clear: true, why: expect.not.stringContaining("most batters") });
    expect(step(part("1-10", 1000, 300, 14), part("11-20", 1000, 500, 16), 40)!.why).toMatch(/Similar batters get out more often early on too, so this holds for most batters\.$/);
  });

  it("prefers the bowling with most behind it to the lowest average", () => {
    const bowling = ladder([part("Medium", 700, 320, 9), part("Fast", 3000, 1850, 45), part("Off break", 5000, 2800, 40)], usual);
    expect(bowling[0].key).toBe("Medium");
    expect(planSteps({ ...base, bowling }).find((s) => s.id === "bowling")!.text).toBe("Bowl fast");
  });

  it("learns only from a bowler who did better than usual, and never calls it clear", () => {
    const bowler = (name: string, balls: number, runs: number, outs: number) => ({ slug: name, name, team: null, bowlingType: null, balls, runs, outs });
    const learn = (...rows: ReturnType<typeof bowler>[]) => planSteps({ ...base, hunters: rows }).find((s) => s.id === "bowler");
    expect(learn(bowler("Long", 1100, 560, 11))).toBeUndefined(); // most wickets, but 51 runs each
    expect(learn(bowler("Long", 1100, 560, 11), bowler("Short", 400, 210, 7))).toMatchObject({ text: "Learn from Short", clear: false });
  });

  it("asks for catches only when more were caught, not when more were run out", () => {
    const step = (how: ReturnType<typeof howOut>) => planSteps({ ...base, how }).find((s) => s.id === "straight");
    const count = (key: string, n: number) => ({ key, label: key, count: n });
    expect(step(howOut([count("bowled", 20), count("caught", 60), count("run out", 20)], { bowled: 30, caught: 60, "run out": 10 }))).toBeUndefined();
    expect(step(howOut([count("bowled", 20), count("caught", 80)], { bowled: 30, caught: 70 }))).toMatchObject({ text: "Look for the catch", why: "80% of dismissals were caught, against 70% for similar batters.", clear: false });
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
