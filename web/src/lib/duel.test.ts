import { describe, expect, it } from "vitest";
import { best, expectedOuts, howOut, tallyOf, total, verdict, type Duel, type DuelMeeting } from "./duel";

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

  it("puts the batter on top for few dismissals, the bowler for many, and neither in between", () => {
    const outs = (n: number) => Array.from({ length: 6 }, (_, i) => meeting(30, 30, i < n ? "caught" : ""));
    expect(verdict(duel(outs(1))).kind).toBe("batter");
    expect(verdict(duel(outs(6))).kind).toBe("even");
    expect(verdict(duel(outs(6).map((m) => ({ ...m, runs: 15 })))).kind).toBe("bowler");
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
