import { describe, expect, it } from "vitest";
import { best, byChance, expectedOuts, howOut, tallyOf, total, verdict, type Duel, type DuelMeeting } from "./duel";

const meeting = (runs: number, balls: number, out = "", more: Partial<DuelMeeting> = {}): DuelMeeting => ({
  matchId: "1", format: "odi", inningsNo: 1, date: "2020-01-01", venue: null, event: null, runs, balls, dots: 0, fours: 0, sixes: 0, out, ...more,
});
const everyone = { runs: 300_000, balls: 360_000, outs: 10_000 }; // 30 a wicket
const duel = (meetings: DuelMeeting[], batter = everyone, bowler = everyone): Duel => ({ meetings, formats: [{ format: "odi", tally: tallyOf(meetings), batter, bowler, everyone }] });

describe("tallyOf", () => {
  it("adds the meetings up and counts a dismissal once an innings", () => {
    const d = duel([meeting(20, 30, "bowled"), meeting(5, 10), meeting(12, 9, "caught")]);
    expect(total(d)).toEqual({ innings: 3, runs: 37, balls: 49, dots: 0, fours: 0, sixes: 0, outs: 2 });
  });
});

describe("verdict", () => {
  it("expects a wicket for every average's worth of runs between ordinary players", () => {
    expect(expectedOuts(duel([meeting(90, 100)]))).toBeCloseTo(3, 5);
  });

  it("allows for a batter and a bowler who are both far better than most", () => {
    const strong = { runs: 60_000, balls: 60_000, outs: 1_000 }; // 60 a wicket
    const mean = { runs: 20_000, balls: 30_000, outs: 1_000 }; // 20 a wicket
    // 60 x 20 / 30 = 40 a wicket when they meet.
    expect(expectedOuts(duel([meeting(120, 100)], strong, mean))).toBeCloseTo(3, 1);
  });

  /** `innings` of 30 runs (one expected dismissal each), out in the first `n`. */
  const outs = (n: number, innings = 6) => Array.from({ length: innings }, (_, i) => meeting(30, 30, i < n ? "caught" : ""));

  it("puts a side on top only when luck alone would seldom open such a gap", () => {
    expect(verdict(duel(outs(1)))).toMatchObject({ kind: "batter", clear: true }); // 1 for 6 expected
    expect(verdict(duel(outs(4)))).toMatchObject({ kind: "batter", clear: false }); // 4 for 6
    expect(verdict(duel(outs(6)))).toMatchObject({ kind: "even", clear: false });
    expect(verdict(duel(outs(6).map((m) => ({ ...m, runs: 15 }))))).toMatchObject({ kind: "bowler", clear: true }); // 6 for 3
    expect(verdict(duel(outs(4, 4).map((m) => ({ ...m, runs: 22 }))))).toMatchObject({ kind: "bowler", clear: false }); // 4 for 2.9
    // The same share of dismissals over many more meetings is no longer luck.
    expect(verdict(duel(outs(28, 40)))).toMatchObject({ kind: "batter", clear: true });
  });

  it("knows the odds of a Poisson count", () => {
    expect(byChance(2, 0)).toBeCloseTo(Math.exp(-2), 10);
    expect(byChance(2, 4)).toBeCloseTo(1 - Math.exp(-2) * (1 + 2 + 2 + 4 / 3), 10);
    expect(byChance(60, 45)).toBeGreaterThan(0.01);
    expect(byChance(60, 45)).toBeLessThan(0.05);
  });

  it("does not judge a pair on a few balls", () => {
    expect(verdict(duel([meeting(80, 59)])).kind).toBe("few");
  });
});

describe("the meetings", () => {
  it("finds the best innings and how the wickets came", () => {
    const list = [meeting(40, 50, "bowled"), meeting(40, 30), meeting(3, 5, "caught"), meeting(1, 2, "caught")];
    expect(best(list)).toBe(list[1]);
    expect(howOut(list)).toEqual([{ how: "caught", count: 2 }, { how: "bowled", count: 1 }]);
    expect(best([])).toBeNull();
  });
});
