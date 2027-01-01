import { describe, expect, it } from "vitest";
import { averageRows, facePlan, faceRows, masters, settling, spread, tail, type FacePlanInput, type SpellPart } from "./face";

/** Runs made of singles and fours, so that the spread is that of real bowling. */
const part = (key: string, balls: number, runs: number, outs: number): SpellPart => ({ key, label: key, balls, runs, outs, dots: Math.round(balls * 0.5), fours: Math.round(runs / 10), sixes: 0 });

describe("faceRows", () => {
  it("compares a stage with what similar bowlers do in it, scaled to the bowler's own record", () => {
    // Everyone goes for twice as much at the death; so does this bowler, at three quarters of the price.
    const rows = faceRows([part("middle", 3000, 2250, 60), part("death", 1500, 2250, 60)], { middle: { balls: 1e5, runs: 1e5, outs: 2000 }, death: { balls: 1e5, runs: 2e5, outs: 4000 } });
    expect(rows.map((r) => r.expected.economy)).toEqual([4.5, 9]);
    expect(rows.map((r) => r.scoring)).toEqual(["even", "even"]);
  });

  it("finds the stage a bowler is weak in, and says when luck may have done it", () => {
    const [mid, death] = faceRows([part("middle", 6000, 4000, 100), part("death", 3000, 5000, 50)], { middle: { balls: 1e5, runs: 8e4, outs: 2000 }, death: { balls: 1e5, runs: 12e4, outs: 2000 } });
    expect(death).toMatchObject({ scoring: "more", clear: true, few: false });
    expect(mid.scoring).toBe("less");
    expect(faceRows([part("a", 130, 150, 3), part("b", 2000, 1900, 40)], undefined)[0]).toMatchObject({ scoring: "more", clear: false });
  });

  it("does not judge a part with few balls, and works without similar bowlers", () => {
    const rows = faceRows([part("a", 60, 90, 6), part("b", 3000, 2500, 50)], undefined);
    expect(rows[0]).toMatchObject({ few: true, scoring: "even", clear: false });
    expect(rows[1].expected.economy).toBeCloseTo((6 * 2590) / 3060);
    expect(faceRows([], undefined)).toEqual([]);
  });
});

describe("settling", () => {
  it("sets a batter's first 20 balls against all the later ones", () => {
    const t = (balls: number, outs: number) => ({ balls, runs: 0, outs });
    expect(settling({ "1-10": t(100, 3), "11-20": t(80, 2), "21-30": t(70, 1), "101+": t(500, 4) })).toEqual({ first: t(180, 5), later: t(570, 5) });
    expect(settling({ "1-10": t(100, 3) })).toBeNull();
    expect(settling(undefined)).toBeNull();
  });
});

describe("averageRows", () => {
  it("puts the best for the batting side first", () => {
    const rows = averageRows([part("right", 4000, 3000, 130), part("left", 2000, 1700, 40), part("x", 30, 20, 3)], undefined);
    expect(rows.map((r) => [r.key, r.level])).toEqual([["left", "good"], ["right", "bad"], ["x", "even"]]);
    expect(rows[0].average).toBe(42.5);
    expect(rows[2].few).toBe(true);
    expect(averageRows([part("a", 100, 50, 0)], undefined)).toEqual([]);
  });
});

describe("small rules", () => {
  it("knows how far one ball strays", () => {
    expect(spread({ balls: 6, runs: 4, outs: 0, dots: 5, fours: 1, sixes: 0 })).toBeCloseTo(16 / 6 - 4 / 9);
    expect(spread({ balls: 0, runs: 0, outs: 0, dots: 0, fours: 0, sixes: 0 })).toBe(0);
  });
  it("has the tail of a normal distribution", () => {
    expect(tail(0)).toBeCloseTo(0.5);
    expect(tail(1.6449)).toBeCloseTo(0.05, 4);
    expect(tail(-1)).toBeCloseTo(0.8413, 4);
  });
  it("lists batters who did well, not those who were lucky for a few balls", () => {
    const b = (name: string, balls: number, runs: number, outs: number) => ({ name, balls, runs, outs });
    expect(masters([b("few", 20, 60, 0), b("steady", 300, 260, 2), b("out", 200, 100, 9)], { balls: 6000, runs: 5000, outs: 200 }).map((x) => x.name)).toEqual(["steady", "out"]);
  });
});

describe("facePlan", () => {
  const usual = { balls: 9000, runs: 6700, outs: 200, dots: 5000, fours: 500, sixes: 50 };
  const typical = { powerplay: { balls: 1e5, runs: 8e4, outs: 2000 }, middle: { balls: 1e5, runs: 8e4, outs: 2000 }, death: { balls: 1e5, runs: 13e4, outs: 4000 } };
  const input: FacePlanInput = {
    name: "Starc", usual, wickets: 200,
    kind: "pace bowlers in men's ODIs",
    others: "Similar bowlers" as const,
    settling: { own: { first: { balls: 3000, runs: 0, outs: 100 }, later: { balls: 6000, runs: 0, outs: 100 } }, similar: { first: { balls: 40_000, runs: 0, outs: 1000 }, later: { balls: 60_000, runs: 0, outs: 1000 } } },
    phases: faceRows([part("powerplay", 3000, 2300, 110), part("middle", 4000, 2300, 50), part("death", 2000, 3300, 60)], typical), at: (r) => ({ powerplay: "in the powerplay", middle: "in the middle overs", death: "at the death" })[r.key]!,
    hands: averageRows([part("right", 6000, 4000, 150), part("left", 3000, 2700, 50)], undefined),
    grounds: [], groundText: () => "",
    straight: { count: 90, share: 45, typical: 30 }, caught: { count: 100, share: 50, typical: 65 },
    masters: [{ slug: "x", name: "A Batter", team: null, balls: 200, runs: 210, outs: 1 }],
  };
  it("tells the batting side when to be careful, when to score and who to send", () => {
    const steps = facePlan(input);
    expect(steps.map((s) => s.text)).toEqual(["Get through your first 20 balls", "Score at the death", "Send in left-handers", "Guard the stumps", "Learn from A Batter", "Do not chase runs in the middle overs"]);
    expect(steps[0]).toMatchObject({ clear: true, tone: "bad" });
    expect(steps[0].why).toBe("Pace bowlers in men's ODIs take a wicket every 40 balls against a batter's first 20, and every 60 after that. Starc: every 30, then every 60.");
    expect(steps[2].why).toBe("Left-handers average 54.0 against Starc, right-handers 26.7.");
    expect(steps[4].why).toBe("A Batter made 210 runs off 200 balls from Starc and was out once.");
  });
  it("says nothing when nothing stands out", () => {
    const flat = faceRows([part("powerplay", 3000, 2400, 60), part("middle", 3000, 2400, 60)], typical);
    expect(facePlan({ ...input, settling: { own: null, similar: null }, phases: flat, hands: [], straight: null, caught: null, masters: [] })).toEqual([]);
  });
});
