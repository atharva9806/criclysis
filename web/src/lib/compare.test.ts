import { describe, expect, it } from "vitest";
import type { FullCareerRow } from "./career";
import { careerMeasures, dismissalShares, sharedFormats, splitPairs, tally, yearsBetween } from "./compare";
import type { PlayerBreakdown } from "./contract/db";
import type { Fmt } from "./contract/pipeline";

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
});

const split = (format: Fmt, dimension: string, subject: string, balls: number, runs: number, outs: number) => ({ format, dimension, subject, discipline: "batting", balls, runs, outs, wickets: null }) as unknown as PlayerBreakdown["splits"][number];
const player = (splits: PlayerBreakdown["splits"], dismissals: [Fmt, string, number][] = []): PlayerBreakdown => ({
  splits, playerOfMatch: {}, dismissals: dismissals.map(([format, subject, count]) => ({ format, subject, count, discipline: "batting", kind: "how" })),
});

describe("splitPairs", () => {
  const a = player([split("test", "home", "home", 600, 300, 5), split("odi", "home", "home", 400, 400, 5), split("odi", "home", "away", 100, 90, 0), split("t20i", "home", "home", 100, 150, 1)]);
  const b = player([split("test", "home", "home", 200, 80, 4), split("odi", "home", "home", 100, 70, 2), split("odi", "home", "neutral", 90, 80, 1)]);

  it("adds up only the formats both played, and keeps only situations both met", () => {
    const formats = sharedFormats(a, b, "batting");
    expect(formats).toEqual(["test", "odi"]);
    expect(splitPairs(a, b, "batting", "home", formats)).toEqual([
      { key: "home", a: { balls: 1000, runs: 700, outs: 10, average: 70, rate: 70 }, b: { balls: 300, runs: 150, outs: 6, average: 25, rate: 50 } },
    ]);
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
