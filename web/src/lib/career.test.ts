import { describe, expect, it } from "vitest";
import { battingTotal, bowlingTotal, careerYears, formatList, isAllRounder, leadDiscipline, matchesTotal } from "./career";
import type { CareerRow, CareerYearRow } from "./contract/db";
import type { Fmt } from "./contract/pipeline";

/** A format with neither a batting nor a bowling record. */
function row(format: Fmt, over: Partial<CareerRow> = {}): CareerRow {
  return {
    formatKey: `${format}-m`, format, matches: 1,
    batInnings: null, notOuts: null, runs: null, balls: null, outs: null, highest: null, highestNotOut: null,
    hundreds: null, fifties: null, fours: null, sixes: null, batAvg: null, batSr: null,
    bowlInnings: null, bowlBalls: null, runsConceded: null, wickets: null, maidens: null,
    bowlAvg: null, bowlEcon: null, bowlSr: null, best: null, fourWkts: null, fiveWkts: null,
    strengths: null, weaknesses: null, ...over,
  };
}

const batTest = row("test", { matches: 5, batInnings: 9, notOuts: 1, runs: 190, balls: 396, outs: 8, highest: 100, highestNotOut: true, hundreds: 1, fifties: 0, fours: 15, sixes: 2, batAvg: 23.75, batSr: 47.98 });
const batOdi = row("odi", { matches: 321, batInnings: 310, notOuts: 48, runs: 15327, balls: 16180, outs: 262, highest: 183, highestNotOut: false, hundreds: 57, fifties: 78, fours: 1430, sixes: 190, batAvg: 58.5, batSr: 94.73 });
const batT20 = row("t20i", { matches: 7, batInnings: 7, notOuts: 1, runs: 199, balls: 161, outs: 6, highest: 76, highestNotOut: false, hundreds: 0, fifties: 2, fours: 19, sixes: 5, batAvg: 33.17, batSr: 123.6 });

const bowlTest = row("test", { matches: 54, bowlInnings: 103, bowlBalls: 10577, runsConceded: 4863, wickets: 241, maidens: 420, best: { wickets: 6, runs: 27 }, fourWkts: 8, fiveWkts: 16 });
const bowlOdi = row("odi", { matches: 6, bowlInnings: 6, bowlBalls: 305, runsConceded: 248, wickets: 11, maidens: 5, best: { wickets: 3, runs: 32 }, fourWkts: 0, fiveWkts: 0 });
const bowlT20 = row("t20i", { matches: 13, bowlInnings: 11, bowlBalls: 250, runsConceded: 265, wickets: 16, maidens: 0, best: { wickets: 3, runs: 15 }, fourWkts: 0, fiveWkts: 0 });

describe("battingTotal", () => {
  it("computes the combined rates from the summed counts, not from the formats' rates", () => {
    const t = battingTotal([batTest, batOdi, batT20])!;
    expect(t).toMatchObject({ formats: ["test", "odi", "t20i"], matches: 333, innings: 326, notOuts: 50, runs: 15716, balls: 16737, outs: 276, hundreds: 58, fifties: 80, fours: 1464, sixes: 197 });
    expect(t.average).toBeCloseTo(15716 / 276, 10);
    expect(t.strikeRate).toBeCloseTo((100 * 15716) / 16737, 10);
    expect(t.average).not.toBeCloseTo((23.75 + 58.5 + 33.17) / 3, 1);
  });

  it("takes the best score across formats and keeps its asterisk", () => {
    expect(battingTotal([batTest, batOdi])).toMatchObject({ highest: 183, highestNotOut: false });
    expect(battingTotal([batTest, batT20])).toMatchObject({ highest: 100, highestNotOut: true });
  });

  it("shows a score made both out and not out as not out", () => {
    const out = { ...batT20, highest: 100, highestNotOut: false };
    expect(battingTotal([out, batTest])).toMatchObject({ highest: 100, highestNotOut: true });
    expect(battingTotal([batTest, out])).toMatchObject({ highest: 100, highestNotOut: true });
  });

  it("leaves out a format with no batting record, and says which formats are in the total", () => {
    const t = battingTotal([batTest, row("odi", { matches: 40 }), batT20])!;
    expect(t.formats).toEqual(["test", "t20i"]);
    expect(t).toMatchObject({ matches: 12, runs: 389 });
  });

  it("does not turn an unknown field into 0: the total is unknown too", () => {
    const t = battingTotal([batTest, { ...batOdi, balls: null, notOuts: null, matches: null }])!;
    expect(t).toMatchObject({ runs: 15517, balls: null, notOuts: null, matches: null, strikeRate: null });
    expect(t.average).toBeCloseTo(15517 / 270, 10);
    expect(battingTotal([batTest, { ...batOdi, outs: null }])!.average).toBeNull();
    expect(battingTotal([batTest, { ...batOdi, highest: null }])).toMatchObject({ highest: null, highestNotOut: false });
  });

  it("has no average without a dismissal", () => {
    const t = battingTotal([{ ...batTest, outs: 0 }, { ...batT20, outs: 0 }])!;
    expect(t.average).toBeNull();
    expect(t.strikeRate).not.toBeNull();
  });

  it("equals the format's own figures for a player with one format", () => {
    const t = battingTotal([batOdi])!;
    expect(t).toMatchObject({ formats: ["odi"], matches: 321, innings: 310, runs: 15327, highest: 183 });
    expect(t.average!.toFixed(2)).toBe("58.50");
    expect(t.strikeRate!.toFixed(2)).toBe("94.73");
  });

  it("uses the stored rate for one format, so ties round as they do elsewhere on the page", () => {
    // 185 / 8 is exactly 23.125: the pipeline rounds it to 23.12, toFixed(2) alone would give 23.13.
    expect(battingTotal([{ ...batTest, runs: 185, outs: 8, batAvg: 23.12 }])!.average).toBe(23.12);
    expect(battingTotal([{ ...batTest, runs: 185, outs: 8, batAvg: null }])!.average).toBe(23.125);
  });

  it("is null for a player who only has bowling records", () => {
    expect(battingTotal([bowlTest, bowlOdi])).toBeNull();
    expect(battingTotal([])).toBeNull();
  });
});

describe("bowlingTotal", () => {
  it("computes average, economy and strike rate from the summed counts", () => {
    const t = bowlingTotal([bowlTest, bowlOdi, bowlT20])!;
    expect(t).toMatchObject({ formats: ["test", "odi", "t20i"], matches: 73, innings: 120, balls: 11132, conceded: 5376, wickets: 268, maidens: 425, fourWkts: 8, fiveWkts: 16 });
    expect(t.average).toBeCloseTo(5376 / 268, 10);
    expect(t.economy).toBeCloseTo((6 * 5376) / 11132, 10);
    expect(t.strikeRate).toBeCloseTo(11132 / 268, 10);
  });

  it("picks best figures by most wickets, then fewest runs", () => {
    expect(bowlingTotal([bowlOdi, bowlTest])!.best).toEqual({ wickets: 6, runs: 27 });
    expect(bowlingTotal([bowlOdi, bowlT20])!.best).toEqual({ wickets: 3, runs: 15 });
  });

  it("has no average, strike rate or best figures without a wicket", () => {
    const none = { ...bowlOdi, wickets: 0, best: null };
    expect(bowlingTotal([none])).toMatchObject({ wickets: 0, average: null, strikeRate: null, best: null });
    expect(bowlingTotal([none])!.economy).toBeCloseTo((6 * 248) / 305, 10);
    // A wicketless format does not hide another format's best figures.
    expect(bowlingTotal([none, bowlT20])!.best).toEqual({ wickets: 3, runs: 15 });
  });

  it("keeps unknown figures unknown", () => {
    expect(bowlingTotal([bowlTest, { ...bowlOdi, maidens: null }])).toMatchObject({ maidens: null, wickets: 252 });
    expect(bowlingTotal([bowlTest, { ...bowlOdi, best: null }])!.best).toBeNull();
    expect(bowlingTotal([bowlTest, { ...bowlOdi, runsConceded: null }])).toMatchObject({ average: null, economy: null });
  });

  it("is null for a player who only has batting records", () => {
    expect(bowlingTotal([batTest, batOdi, batT20])).toBeNull();
  });
});

describe("matchesTotal", () => {
  it("counts every format, and is unknown when one is", () => {
    expect(matchesTotal([bowlTest, row("odi", { matches: 6 })])).toBe(60);
    expect(matchesTotal([bowlTest, row("odi", { matches: null })])).toBeNull();
    expect(matchesTotal([])).toBeNull();
  });
});

describe("leadDiscipline", () => {
  const both = { ...bowlTest, batInnings: 80, runs: 359, balls: 865, outs: 53 };
  it("follows the role when there are both records", () => {
    expect(leadDiscipline("Bowler", [both])).toBe("bowling");
    expect(leadDiscipline("Bowling all-rounder", [both])).toBe("bowling");
    expect(leadDiscipline("Batting Allrounder", [both])).toBe("batting");
    expect(leadDiscipline("Top order Batter", [both])).toBe("batting");
  });
  it("uses the only record there is, whatever the role says", () => {
    expect(leadDiscipline("Bowler", [batTest])).toBe("batting");
    expect(leadDiscipline("Allrounder", [bowlTest])).toBe("bowling");
    expect(leadDiscipline(null, [row("odi")])).toBeNull();
  });
  it("falls back to the discipline with more balls", () => {
    expect(leadDiscipline(null, [both])).toBe("bowling");
    expect(leadDiscipline(null, [bowlOdi, batOdi])).toBe("batting");
  });
  it("knows an all-rounder in every spelling the data uses", () => {
    expect(["Allrounder", "Batting Allrounder", "Bowling all-rounder"].every(isAllRounder)).toBe(true);
    expect([null, "Bowler", "Wicketkeeper Batter"].some(isAllRounder)).toBe(false);
  });
});

describe("careerYears", () => {
  const y = (format: Fmt, year: number, over: Partial<CareerYearRow> = {}): CareerYearRow => ({ format, year, batInnings: null, runs: null, bowlInnings: null, wickets: null, ...over });
  const rows = [y("odi", 2019, { batInnings: 3, runs: 120 }), y("test", 2019, { batInnings: 2, runs: 0 }), y("t20i", 2020, { bowlInnings: 4, wickets: 6 }), y("odi", 2022, { batInnings: 5, runs: 200, bowlInnings: 5, wickets: 1 })];

  it("keeps formats apart, fills gap years and adds up", () => {
    const r = careerYears(rows, "batting");
    expect(r.formats).toEqual(["test", "odi"]);
    expect(r.sum).toBe(320);
    expect(r.years.map((x) => x.year)).toEqual([2019, 2020, 2021, 2022]);
    expect(r.years[0]).toMatchObject({ test: 0, odi: 120, t20i: null, total: 120, testInnings: 2, odiInnings: 3 });
    expect(r.years[1]).toMatchObject({ test: null, odi: null, t20i: null, total: 0 });
  });

  it("covers only the discipline's own years", () => {
    expect(careerYears(rows, "bowling").years.map((x) => x.year)).toEqual([2020, 2021, 2022]);
    expect(careerYears([rows[0]], "bowling")).toEqual({ years: [], formats: [], sum: 0 });
  });
});

describe("formatList", () => {
  it("reads as a list", () => {
    expect(formatList(["test", "odi", "t20i"])).toBe("Tests, ODIs and T20Is");
    expect(formatList(["test", "t20i"])).toBe("Tests and T20Is");
    expect(formatList(["odi"])).toBe("ODIs");
  });
});
