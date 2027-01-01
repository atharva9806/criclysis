import { describe, expect, it } from "vitest";
import type { FieldingRow } from "./contract/db";
import type { CareerRecord } from "./contract/pipeline";
import { fieldingTotal, jobOf, perInnings, verdict, wholeCareer } from "./fielding";

const row = (over: Partial<FieldingRow> = {}): FieldingRow => ({
  format: "odi", matches: 60, innings: 60, catches: 30, caughtBowled: 2, stumpings: 0, runOuts: 5, most: 3, keeper: false, rank: { percentile: 50, median: 0.4, players: 200 }, ...over,
});
const record = (odi: object) => ({ formats: { odi: { status: "fuller", matches: 100, catches: 50, stumpings: 0, ...odi } } }) as unknown as CareerRecord;

describe("jobOf", () => {
  it("goes by the listed role, then by a stumping", () => {
    expect(jobOf("Wicketkeeper batter", [])).toBe("keeper");
    expect(jobOf(null, [row({ keeper: true, stumpings: 1 })])).toBe("keeper");
    expect(jobOf("Batter", [row({ stumpings: 1 })])).toBe("both");
    expect(jobOf("Batter", [row()])).toBe("fielder");
  });
});

describe("rates", () => {
  it("counts stumpings for keepers only", () => {
    expect(perInnings(row({ stumpings: 6 }))).toBe(0.5);
    expect(perInnings(row({ stumpings: 6, keeper: true }))).toBe(0.6);
    expect(perInnings(row({ innings: 0 }))).toBeNull();
  });

  it("adds the formats up, but not the best innings", () => {
    expect(fieldingTotal([row(), row({ format: "test", catches: 10, most: 4 })])).toMatchObject({ matches: 120, catches: 40, runOuts: 10, most: 4 });
    expect(fieldingTotal([]).most).toBe(0);
  });
});

describe("verdict", () => {
  it("is the top and bottom three in ten, and nothing below the sample gate", () => {
    const at = (percentile: number) => verdict(row({ rank: { percentile, median: 0.4, players: 200 } }));
    expect([at(70), at(69), at(31), at(30)]).toEqual(["more", "usual", "usual", "fewer"]);
    expect(verdict(row({ rank: null }))).toBeNull();
  });
});

describe("wholeCareer", () => {
  it("gives the fuller record only where it is shown and says more", () => {
    expect(wholeCareer(record({}), [row()])).toEqual([{ format: "odi", matches: 100, catches: 50, stumpings: 0 }]);
    expect(wholeCareer(record({ catches: 30 }), [row()])).toEqual([]);
    expect(wholeCareer(record({ catches: null }), [row()])).toEqual([]);
    expect(wholeCareer(record({ status: "differs" }), [row()])).toEqual([]);
    expect(wholeCareer(null, [row()])).toEqual([]);
  });
});
