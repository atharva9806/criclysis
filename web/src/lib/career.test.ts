import { describe, expect, it } from "vitest";
import { battingTotal, bowlingTotal, careerCover, careerYears, formatList, isAllRounder, leadDiscipline, matchesTotal, withFullRecord } from "./career";
import type { CareerRow, CareerYearRow } from "./contract/db";
import type { CareerRecord, Fmt, RecordFigures } from "./contract/pipeline";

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

/** Invented figures, shaped like the infobox ones. */
function figures(over: Partial<RecordFigures>): RecordFigures {
  return {
    status: "fuller", matches: null, runs: null, batAvg: null, outs: null, hundreds: null, fifties: null, highest: null, highestNotOut: false,
    balls: null, wickets: null, bowlAvg: null, fiveWickets: null, bestWickets: null, bestRuns: null, catches: null, stumpings: null, ...over,
  };
}
const record = (formats: CareerRecord["formats"]): CareerRecord => ({ source: "wikipedia", title: "A B", url: "https://en.wikipedia.org/wiki/A_B", revision: 1, checked: "2026-12-26", asOf: null, formats });
const fullT20 = figures({ matches: 9, runs: 350, batAvg: 50, outs: 7, hundreds: 1, fifties: 2, highest: 122, highestNotOut: true });

describe("withFullRecord", () => {
  it("shows the fuller record, and names what only covers our matches", () => {
    const [t20] = withFullRecord([batT20], record({ t20i: fullT20 }), "male");
    expect(t20).toMatchObject({ matches: 9, runs: 350, hundreds: 1, fifties: 2, highest: 122, highestNotOut: true, batAvg: 50, balls: 161, batSr: 123.6 });
    expect([...t20.partial!].sort()).toEqual(["balls", "batInnings", "batSr", "fours", "notOuts", "sixes"]);
    const t = battingTotal([t20])!;
    expect(t).toMatchObject({ hundreds: 1, average: 50, strikeRate: 123.6 });
    expect(t.partial.has("strikeRate") && t.partial.has("innings")).toBe(true);
    expect(t.partial.has("runs") || t.partial.has("average") || t.partial.has("hundreds")).toBe(false);
  });

  it("marks a whole discipline the infobox leaves out", () => {
    const [t20] = withFullRecord([batT20], record({ t20i: { ...fullT20, runs: null, batAvg: null, outs: null, hundreds: null, fifties: null, highest: null } }), "male");
    expect(t20).toMatchObject({ matches: 9, runs: batT20.runs, hundreds: batT20.hundreds, batAvg: batT20.batAvg });
    const t = battingTotal([t20])!;
    expect(["runs", "average", "hundreds", "highest", "strikeRate"].every((k) => t.partial.has(k))).toBe(true);
    expect(t.partial.has("matches")).toBe(false);
  });

  it("lays only the higher figures over ours when both sources miss matches", () => {
    // Runs are ours, but the highest score and a hundred come from a match we lack.
    const [bat] = withFullRecord([batT20], record({ t20i: figures({ status: "mixed", matches: 7, hundreds: 1, highest: 122, highestNotOut: true, differs: ["hundreds", "highest"], theirs: { matches: 6, hundreds: 1, highest: 122 } }) }), "male");
    expect(bat).toMatchObject({ matches: 7, runs: batT20.runs, batAvg: batT20.batAvg, hundreds: 1, highest: 122, highestNotOut: true, fifties: batT20.fifties });
    expect(bat.partial!.has("highest") || bat.partial!.has("hundreds")).toBe(false);
    expect(bat.partial!.has("runs") && bat.partial!.has("fifties")).toBe(true);
    // Wickets are the article's, but our five-wicket hauls and best bowling are better.
    const [bowl] = withFullRecord([bowlTest], record({ test: figures({ status: "mixed", matches: 70, balls: 12000, wickets: 250, bowlAvg: 20.5 }) }), "male");
    expect(bowl).toMatchObject({ wickets: 250, bowlAvg: 20.5, fiveWkts: bowlTest.fiveWkts, best: bowlTest.best });
    expect(bowl.partial!.has("fiveWkts") && bowl.partial!.has("best")).toBe(true);
    expect(careerCover([batT20], record({ t20i: figures({ status: "mixed", matches: 7, theirs: { matches: 6 } }) })).mixed).toEqual([{ format: "t20i", matches: 7, held: 7, theirs: 6 }]);
  });

  it("adds formats up without mixing matches in a rate", () => {
    const rows = withFullRecord([batTest, batOdi, batT20], record({ t20i: fullT20, odi: figures({ status: "agrees", matches: 321 }) }), "male");
    const t = battingTotal(rows)!;
    expect(t).toMatchObject({ matches: 5 + 321 + 9, runs: 190 + 15327 + 350, outs: 8 + 262 + 7, hundreds: 59, highest: 183 });
    expect(t.average).toBeCloseTo((190 + 15327 + 350) / 277, 10);
    // Balls faced are ours, so the runs over them are ours too.
    expect(t.strikeRate).toBeCloseTo((100 * 15716) / 16737, 10);
    expect(t.partial.has("strikeRate")).toBe(true);
  });

  it("does not show the 0 an article writes where there is no average", () => {
    const [c] = withFullRecord([batOdi], record({ odi: figures({ matches: 400, runs: 0, batAvg: 0, hundreds: 0, fifties: 0, highest: 0, balls: 60, wickets: 0, bowlAvg: 0, fiveWickets: 0 }) }), "male");
    expect(c).toMatchObject({ runs: 0, batAvg: null, wickets: 0, bowlAvg: null });
    expect(battingTotal([c])!.average).toBeNull();
    expect(bowlingTotal([c])!.average).toBeNull();
  });

  it("fills a discipline we keep too little of from an article that agrees", () => {
    const agrees = figures({ status: "agrees", matches: batOdi.matches, runs: batOdi.runs, batAvg: 1, outs: 1, hundreds: 0, fifties: 0, highest: 1, balls: 180, wickets: 1, bowlAvg: 127, fiveWickets: 0, bestWickets: 1, bestRuns: 20 });
    const [c] = withFullRecord([batOdi], record({ odi: agrees }), "male");
    expect(c).toMatchObject({ runs: batOdi.runs, batAvg: batOdi.batAvg, outs: batOdi.outs, wickets: 1, bowlBalls: 180, bowlAvg: 127 });
    expect(c.partial?.has("batSr") ?? false).toBe(false);
    expect(bowlingTotal([c])).toMatchObject({ wickets: 1, balls: 180, average: 127 });
    // No balls bowled is no record, and a side we already have stays ours.
    expect(withFullRecord([batOdi], record({ odi: { ...agrees, balls: 0, wickets: 0 } }), "male")).toEqual([batOdi]);
    expect(withFullRecord([batOdi], record({ odi: { ...agrees, status: "behind" } }), "male")).toEqual([batOdi]);
  });

  it("adds a format we keep no record of", () => {
    const rows = withFullRecord([batOdi], record({ test: figures({ status: "only", matches: 2, runs: 30, batAvg: 10, outs: 3, hundreds: 0, fifties: 0, highest: 20 }) }), "male");
    expect(rows.map((c) => c.formatKey)).toEqual(["test-m", "odi-m"]);
    expect(battingTotal(rows)).toMatchObject({ formats: ["test", "odi"], matches: 323, runs: 15357, innings: 310, outs: 265 });
    expect(battingTotal(rows)!.strikeRate).toBeCloseTo((100 * 15327) / 16180, 10);
  });

  it("keeps ours where the sources disagree, or the article is behind or contradicts itself", () => {
    for (const status of ["agrees", "behind", "differs", "conflict", "unusable"] as const) {
      expect(withFullRecord([batT20], record({ t20i: { ...fullT20, status } }), "male")).toEqual([batT20]);
    }
    expect(withFullRecord([batT20], null, "male")).toEqual([batT20]);
  });

  it("works bowling rates out from balls, wickets and the average, as far as those settle them", () => {
    const own = { ...bowlT20, bowlAvg: 16.56, bowlEcon: 6.36, bowlSr: 15.6 };
    const [t20] = withFullRecord([own], record({ t20i: figures({ matches: 15, runs: 5, highest: 5, balls: 290, wickets: 20, bowlAvg: 15.5, fiveWickets: 1, bestWickets: 5, bestRuns: 9 }) }), "male");
    // 20 wickets at 15.50 is 310 runs and no other whole number.
    expect(t20).toMatchObject({ wickets: 20, bowlBalls: 290, runsConceded: 310, bowlEcon: 6.41, bowlSr: 14.5, fiveWkts: 1, best: { wickets: 5, runs: 9 } });
    expect(t20.partial!.has("runsConceded")).toBe(false);
    expect(t20.partial!.has("maidens") && t20.partial!.has("fourWkts")).toBe(true);
    const t = bowlingTotal([bowlTest, t20])!;
    expect(t).toMatchObject({ wickets: 261, conceded: 4863 + 310, fiveWkts: 17 });
    expect(t.average).toBeCloseTo((4863 + 310) / 261, 2);
  });

  it("combines rounded bowling averages, and falls back on our matches where an article has none", () => {
    const many = figures({ matches: 160, balls: 30000, wickets: 700, bowlAvg: 26.45, bestWickets: 7, bestRuns: 42 });
    const rows = withFullRecord([{ ...bowlTest }], record({ test: many, t20i: figures({ status: "only", matches: 19, balls: 422, wickets: 18, bowlAvg: 30.67 }) }), "male");
    const t = bowlingTotal(rows)!;
    expect(rows[0].runsConceded).toBe(4863);
    expect(rows[0].partial!.has("runsConceded")).toBe(true);
    expect(Math.abs(t.average! - (700 * 26.45 + 18 * 30.67) / 718)).toBeLessThan(0.01);
    expect(t.partial.has("conceded")).toBe(true);
    // No wicket, so no average: the runs conceded in those matches are not known, and leaving them out would flatter the bowler.
    const none = withFullRecord([bowlTest], record({ t20i: figures({ status: "only", matches: 9, balls: 60, wickets: 0 }) }), "male");
    const fallback = bowlingTotal(none)!;
    expect(fallback.wickets).toBe(bowlTest.wickets);
    expect(fallback.average).toBeCloseTo(bowlTest.runsConceded! / bowlTest.wickets!, 10);
    expect(fallback.partial.has("average") && fallback.partial.has("economy")).toBe(true);
  });

  it("raises only the match count when that is all Wikipedia has more of", () => {
    const none = Object.fromEntries(Object.keys(figures({})).map((k) => [k, null]));
    const only = { ...none, status: "mixed", matches: 330, highestNotOut: false, differs: ["runs"] } as ReturnType<typeof figures>;
    const [odi] = withFullRecord([batOdi], record({ odi: only }), "male");
    expect(odi.matches).toBe(330);
    expect([odi.runs, odi.batAvg, odi.hundreds, odi.highest]).toEqual([batOdi.runs, batOdi.batAvg, batOdi.hundreds, batOdi.highest]);
    expect(odi.partial!.has("runs")).toBe(true);
  });

  it("rounds an average the article cut off", () => {
    // 5254 runs at 150 dismissals is 35.0267, which some articles give as 35.02.
    const [odi] = withFullRecord([batOdi], record({ odi: figures({ matches: 330, runs: 5254, batAvg: 35.02, outs: 150 }) }), "male");
    expect(odi.batAvg).toBe(35.03);
  });

  it("says where the figures come from", () => {
    expect(careerCover([batTest, batOdi, batT20], record({
      test: figures({ status: "agrees", matches: 5 }), odi: figures({ status: "differs", matches: 321, differs: ["runs"] }), t20i: fullT20,
    }))).toEqual({
      full: [{ format: "t20i", matches: 9, held: 7 }], mixed: [],
      disagree: [{ format: "odi", matches: [321, 321], figures: ["runs"] }],
      agree: ["test"], behind: [],
    });
  });
});
