import { describe, expect, it } from "vitest";
import { withFullRecord, type FullCareerRow } from "./career";
import { careerMeasures, dismissalShares, sharedFormats, splitPairs, tally, yearsBetween } from "./compare";
import type { PlayerBreakdown } from "./contract/db";
import type { Fmt, RecordFigures } from "./contract/pipeline";

const career = (format: Fmt, more: Partial<FullCareerRow>) => ({ format, matches: 10, batInnings: 10, balls: 1000, outs: 10, notOuts: 0, highest: 100, highestNotOut: false, hundreds: 0, fifties: 0, fours: 0, sixes: 0, runs: 500, ...more }) as FullCareerRow;
const of = (rows: ReturnType<typeof careerMeasures>, key: string) => rows.find((m) => m.key === key)!;

describe("careerMeasures", () => {
  it("says who leads, and lets the lower figure win where low is good", () => {
    const rows = careerMeasures([career("odi", { matches: 100, hundreds: 10, runs: 900 })], [career("odi", { matches: 90, hundreds: 5, runs: 800 })], "batting");
    expect([of(rows, "runs").lead, of(rows, "hundreds").lead, of(rows, "perHundred").lead]).toEqual(["a", "a", "a"]);
    expect(of(rows, "matches").lead).toBeNull();
    expect(tally(rows).b).toBe(0);
  });

  it("calls figures level when they read the same", () => {
    const rows = careerMeasures([career("odi", { batAvg: 50.001 })], [career("odi", { batAvg: 50.004 })], "batting");
    expect(of(rows, "average")).toMatchObject({ lead: null, a: { text: "50.00" }, b: { text: "50.00" } });
  });

  it("marks what covers only some of the matches, and never turns a missing record into a zero", () => {
    const rows = careerMeasures([career("test", { partial: new Set(["batSr"]) } as Partial<FullCareerRow>)], [], "batting");
    expect(of(rows, "strikeRate").a.text).toMatch(/†$/);
    expect(of(rows, "runs").b).toEqual({ value: null, text: "–" });
    expect(tally(rows)).toEqual({ a: 0, b: 0 });
    expect(careerMeasures([], [], "bowling")).toEqual([]);
  });

  it("counts every match played, also in a format without a batting record", () => {
    const rows = careerMeasures([career("test", { matches: 60 }), career("t20i", { matches: 25, batInnings: null, runs: null, balls: null })], [career("test", { matches: 80 })], "batting");
    expect(of(rows, "matches")).toMatchObject({ a: { text: "85" }, b: { text: "80" }, lead: null });
    expect(of(rows, "runs").a.text).toBe("500");
  });

  it("gives no lead to a figure that covers only some of a career", () => {
    const some = career("odi", { fours: 200, partial: new Set(["fours"]) } as Partial<FullCareerRow>);
    const rows = careerMeasures([some], [career("odi", { fours: 300 })], "batting");
    expect(of(rows, "fours")).toMatchObject({ a: { text: "200†" }, b: { text: "300" }, lead: null, few: false });
    expect(of(careerMeasures([career("odi", { fours: 200 })], [career("odi", { fours: 300 })], "batting"), "fours").lead).toBe("b");
  });

  it("gives no lead to an average from a handful of dismissals, or a rate from a few balls", () => {
    const rows = careerMeasures([career("odi", { outs: 1, batAvg: 90, balls: 80, batSr: 150 })], [career("odi", { batAvg: 45, batSr: 80 })], "batting");
    expect(of(rows, "average")).toMatchObject({ lead: null, few: true });
    expect(of(rows, "strikeRate")).toMatchObject({ lead: null, few: true });
    expect(of(rows, "runs")).toMatchObject({ few: false });
    const wickets = careerMeasures([bowler("odi", { wickets: 1, bowlAvg: 7, bowlBalls: 30, bowlSr: 30, bowlEcon: 2 })], [bowler("odi")], "bowling");
    expect(["average", "economy", "strikeRate"].map((k) => [of(wickets, k).lead, of(wickets, k).few])).toEqual([[null, true], [null, true], [null, true]]);
    expect(of(wickets, "wickets").lead).toBe("b");
  });

  it("ranks the highest score by runs, and keeps its asterisk", () => {
    const rows = careerMeasures([career("odi", { highest: 99, highestNotOut: true })], [career("odi", { highest: 183 })], "batting");
    expect(of(rows, "highest")).toMatchObject({ a: { text: "99*" }, b: { text: "183" }, lead: "b" });
    const level = (highestNotOut: boolean, highest = 100) => [career("odi", { highest, highestNotOut })];
    expect(of(careerMeasures(level(true), level(false), "batting"), "highest").lead).toBe("a");
    expect(of(careerMeasures(level(true), level(false, 101), "batting"), "highest").lead).toBe("b");
    expect(of(careerMeasures(level(true), level(true), "batting"), "highest").lead).toBeNull();
  });

  it("has no matches per hundred for a player without one, and lets fewer matches lead", () => {
    const rows = careerMeasures([career("odi", { matches: 50, hundreds: 0 })], [career("odi", { matches: 45, hundreds: 6 })], "batting");
    expect(of(rows, "perHundred")).toMatchObject({ a: { value: null, text: "–" }, b: { text: "7.5" }, lead: null });
    expect(of(rows, "hundreds")).toMatchObject({ a: { text: "0" }, lead: "b" });
    expect(of(careerMeasures([career("odi", { matches: 100, hundreds: 5 })], [career("odi", { matches: 45, hundreds: 5 })], "batting"), "perHundred").lead).toBe("b");
  });
});

const NO_BOWLING = { bowlInnings: null, bowlBalls: null, runsConceded: null, wickets: null, bowlAvg: null, bowlEcon: null, bowlSr: null, best: null, fiveWkts: null };
const bowler = (format: Fmt, more: Partial<FullCareerRow> = {}) => career(format, { bowlInnings: 20, bowlBalls: 1200, runsConceded: 600, wickets: 20, bowlAvg: 30, bowlEcon: 3, bowlSr: 60, best: { wickets: 5, runs: 30 }, fiveWkts: 1, ...more });

describe("careerMeasures for bowling", () => {
  it("lets the lower average, economy and strike rate lead, but more wickets", () => {
    const rows = careerMeasures([bowler("odi", { bowlAvg: 22.5, bowlEcon: 4.1, bowlSr: 33 })], [bowler("odi", { bowlAvg: 28, bowlEcon: 5.6, bowlSr: 30, wickets: 25, fiveWkts: 3 })], "bowling");
    expect(["average", "economy", "strikeRate", "wickets", "perMatch", "fiveWkts"].map((k) => of(rows, k).lead)).toEqual(["a", "a", "b", "b", "b", "b"]);
    expect(tally(rows)).toEqual({ a: 2, b: 4 });
  });

  it("puts 5/27 ahead of 5/30, and both ahead of 4/10", () => {
    const lead = (a: [number, number], b: [number, number]) => {
      const best = ([wickets, runs]: [number, number]) => [bowler("odi", { best: { wickets, runs } })];
      return of(careerMeasures(best(a), best(b), "bowling"), "best");
    };
    expect(lead([5, 27], [5, 30])).toMatchObject({ a: { text: "5/27" }, b: { text: "5/30" }, lead: "a" });
    expect(lead([4, 10], [5, 30]).lead).toBe("b");
    expect(lead([5, 27], [4, 10]).lead).toBe("a");
    expect(lead([5, 112], [4, 3]).lead).toBe("a");
    expect(lead([5, 30], [5, 30]).lead).toBeNull();
  });

  it("counts every match played, also in a format without a bowling record", () => {
    const rows = careerMeasures([bowler("test", { matches: 40 }), career("t20i", { matches: 60, ...NO_BOWLING })], [bowler("test", { matches: 50 })], "bowling");
    expect(of(rows, "matches")).toMatchObject({ a: { text: "100" }, b: { text: "50" } });
    expect(of(rows, "perMatch")).toMatchObject({ a: { text: "0.20" }, b: { text: "0.40" }, lead: "b" });
  });

  it("adds formats up from the counts, not from their averages", () => {
    const rows = careerMeasures([bowler("test"), bowler("odi", { runsConceded: 100, wickets: 10, bowlBalls: 300, bowlAvg: 10, bowlEcon: 2, best: { wickets: 5, runs: 27 } })], [], "bowling");
    expect([of(rows, "average").a.text, of(rows, "economy").a.text, of(rows, "strikeRate").a.text, of(rows, "best").a.text]).toEqual(["23.33", "2.80", "50.0", "5/27"]);
  });
});

describe("careerMeasures with a career record that leaves a discipline out", () => {
  // The article knows of 100 matches but gives no wickets or hundreds; we have 50 of them ball by ball.
  const figures: RecordFigures = { status: "fuller", matches: 100, runs: 6000, batAvg: 40, outs: 150, hundreds: null, fifties: 20, highest: 200, highestNotOut: false, balls: null, wickets: null, bowlAvg: null, fiveWickets: null, bestWickets: null, bestRuns: null, catches: null, stumpings: null };
  const rows = withFullRecord([bowler("test", { matches: 50, hundreds: 8 })], { source: "wikipedia", title: "A Batter", url: "", revision: 1, checked: "2026-01-01", asOf: null, formats: { test: figures } }, "male");

  it("never divides the wickets or hundreds of some matches by all of them", () => {
    const bowling = careerMeasures(rows, [bowler("test")], "bowling");
    expect(of(bowling, "matches").a.text).toBe("100");
    expect(of(bowling, "wickets").a.text).toBe("20†");
    expect(of(bowling, "perMatch")).toMatchObject({ a: { value: null, text: "–" }, b: { text: "2.00" }, lead: null });
    const batting = careerMeasures(rows, [career("test", { hundreds: 1 })], "batting");
    expect(of(batting, "hundreds").a.text).toBe("8†");
    expect(of(batting, "perHundred")).toMatchObject({ a: { value: null, text: "–" }, lead: null });
  });
});

const split = (format: Fmt, dimension: string, subject: string, balls: number, runs: number, outs: number) => ({ format, dimension, subject, discipline: "batting", balls, runs, outs, wickets: null }) as unknown as PlayerBreakdown["splits"][number];
const player = (splits: PlayerBreakdown["splits"], dismissals: [Fmt, string, number][] = []): PlayerBreakdown => ({
  splits, playerOfMatch: {}, dismissals: dismissals.map(([format, subject, count]) => ({ format, subject, count, discipline: "batting", kind: "how" })),
});

const odis2 = () => player([split("odi", "home", "home", 100, 70, 2)]);

describe("splitPairs", () => {
  const a = player([split("test", "home", "home", 600, 300, 5), split("odi", "home", "home", 400, 400, 5), split("odi", "home", "away", 100, 90, 0), split("t20i", "home", "home", 100, 150, 1)]);
  const b = player([split("test", "home", "home", 200, 80, 4), split("odi", "home", "home", 100, 70, 2), split("odi", "home", "neutral", 90, 80, 1)]);

  it("adds up only the formats both played, and keeps only situations both met", () => {
    const formats = sharedFormats(a, b, "batting");
    expect(formats).toEqual(["test", "odi"]);
    expect(splitPairs(a, b, "batting", "home", formats)).toEqual([
      { key: "home", formats: ["test", "odi"], a: { balls: 1000, runs: 700, outs: 10, average: 70, rate: 70 }, b: { balls: 300, runs: 150, outs: 6, average: 25, rate: 50 } },
    ]);
  });

  it("counts a bowler's wickets and economy rate, not the batter's figures", () => {
    const bowls = (balls: number, runs: number, wickets: number) => player([{ ...split("odi", "hand", "left", balls, runs, 0), discipline: "bowling", wickets }, split("odi", "hand", "left", 999, 999, 9)]);
    const [pair] = splitPairs(bowls(300, 200, 8), bowls(120, 130, 0), "bowling", "hand", ["odi"]);
    expect(pair).toEqual({ key: "left", formats: ["odi"], a: { balls: 300, runs: 200, outs: 8, average: 25, rate: 4 }, b: { balls: 120, runs: 130, outs: 0, average: null, rate: 6.5 } });
  });

  it("never sets one player's Tests against the other's ODIs", () => {
    const tests = player([split("test", "opposition", "Pakistan", 500, 200, 4), split("odi", "home", "home", 90, 90, 1)]);
    const odis = player([split("odi", "opposition", "Pakistan", 300, 330, 6), split("test", "home", "home", 90, 90, 1)]);
    expect(splitPairs(tests, odis, "batting", "opposition", ["test", "odi"])).toEqual([]);
    // Both have the second situation in ODIs only, so A's Tests stay out of it.
    const [pair] = splitPairs(player([split("test", "home", "home", 900, 900, 1), split("odi", "home", "home", 100, 80, 2)]), odis2(), "batting", "home", ["test", "odi"]);
    expect(pair).toMatchObject({ formats: ["odi"], a: { runs: 80, outs: 2 }, b: { runs: 70 } });
  });

  it("covers one format when asked", () => {
    expect(splitPairs(a, b, "batting", "home", sharedFormats(a, b, "batting", "odi"))[0].a.runs).toBe(400);
  });
});

describe("dismissalShares", () => {
  it("compares shares, not counts", () => {
    const { rows, totals } = dismissalShares(player([], [["odi", "caught", 6], ["odi", "bowled", 2]]), player([], [["odi", "caught", 1], ["odi", "lbw", 3]]), ["odi"]);
    expect(totals).toEqual({ a: 8, b: 4 });
    expect(rows.map((r) => [r.key, r.a.pct, r.b.pct])).toEqual([["caught", 75, 25], ["lbw", 0, 75], ["bowled", 25, 0]]);
  });
});

describe("yearsBetween", () => {
  it("counts birthdays", () => {
    expect(yearsBetween("1988-11-05", "2008-08-18")).toBe(19);
    expect(yearsBetween("1988-11-05", "2026-11-05")).toBe(38);
  });
});
