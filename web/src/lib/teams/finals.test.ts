import { describe, expect, it } from "vitest";
import type { MatchRow } from "@/lib/contract/db";
import { groupFinals } from "./finals";

const final = (id: string, endDate: string, eventName: string, winner: string | null, more: Partial<MatchRow> & { eliminator?: string } = {}) => {
  const { eliminator = null, ...rest } = more;
  return {
    id, endDate, eventName, season: endDate.slice(0, 4), format: "odi", formatKey: "odi-m",
    team1Id: "india-m", team1: "India", team2Id: "australia-m", team2: "Australia",
    result: { type: winner ? "win" : "tie", winnerId: winner, winner: null, by: {}, method: null, eliminator, text: "" },
    ...rest,
  } as unknown as MatchRow;
};

describe("groupFinals", () => {
  it("counts a best-of-three once, for the side ahead in it", () => {
    const rows = [
      final("1", "2008-03-02", "Commonwealth Bank Series", "india-m"),
      final("2", "2008-03-04", "Commonwealth Bank Series", "india-m"),
      final("3", "2003-03-23", "ICC World Cup", "australia-m"),
    ];
    expect(groupFinals(rows, "india-m")).toEqual([
      { event: "Commonwealth Bank Series", season: "2008", date: "2008-03-04", format: "odi", opponent: "Australia", outcome: "won", matchIds: ["1", "2"] },
      { event: "ICC World Cup", season: "2003", date: "2003-03-23", format: "odi", opponent: "Australia", outcome: "lost", matchIds: ["3"] },
    ]);
    expect(groupFinals(rows, "australia-m").map((f) => f.outcome)).toEqual(["lost", "won"]);
  });

  it("keeps the same cup in two years apart", () => {
    const rows = [final("1", "2016-03-06", "Asia Cup", "india-m"), final("2", "2018-09-28", "Asia Cup", "india-m")];
    expect(groupFinals(rows, "india-m")).toHaveLength(2);
  });

  it("names the final when it was not just the Final", () => {
    const named = (eventStage: string) => groupFinals([final("1", "2015-12-05", "ICC Qualifier", "india-m", { eventStage })], "india-m")[0].event;
    expect([named("Final"), named("Trophy Final")]).toEqual(["ICC Qualifier", "ICC Qualifier (Trophy Final)"]);
  });

  it("gives a tie to the side that won the Super Over, and a washed-out final to neither", () => {
    expect(groupFinals([final("1", "2019-07-14", "ICC World Cup", null, { eliminator: "Australia" })], "australia-m")[0].outcome).toBe("won");
    expect(groupFinals([final("1", "2002-09-30", "ICC Champions Trophy", null)], "india-m")[0].outcome).toBe("none");
  });
});
