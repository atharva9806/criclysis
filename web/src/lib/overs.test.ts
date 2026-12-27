import { describe, expect, it } from "vitest";
import type { SplitRow } from "@/lib/contract/db";
import { OVER_BANDS, heatRows, inOvers, overHeadline, overMap } from "./overs";

const row = (discipline: "batting" | "bowling", subject: string, balls: number, runs: number, n: number) => ({ discipline, dimension: "over", subject, balls, runs, outs: discipline === "batting" ? n : null, wickets: discipline === "bowling" ? n : null }) as unknown as SplitRow;

describe("the columns", () => {
  it("are those of the pipeline", () => {
    expect(OVER_BANDS.odi).toEqual(["1-5", "6-10", "11-15", "16-20", "21-25", "26-30", "31-35", "36-40", "41-45", "46-50"]);
    expect(OVER_BANDS.test.at(0)).toBe("1-10");
    expect(OVER_BANDS.test.slice(-2)).toEqual(["71-80", "81+"]);
    expect(OVER_BANDS.t20i).toHaveLength(20);
  });
});

describe("overMap", () => {
  const rows = [row("batting", "46-50", 100, 150, 6), row("batting", "1-5", 300, 200, 3), row("batting", "6-10", 10, 30, 1), row("bowling", "1-5", 60, 40, 2)];
  const m = overMap(rows, "batting", "odi")!;
  it("adds up to the player's own totals, in the order of an innings", () => {
    expect([m.balls, m.runs, m.outs]).toEqual([410, 380, 10]);
    expect(m.cells).toHaveLength(10);
    expect(m.cells[0]).toMatchObject({ band: "1-5", runs: 200, share: { outs: 30 }, few: false });
    expect(m.cells[2]).toMatchObject({ balls: 0, rate: null });
    expect(m.cells.reduce((n, c) => n + c.share.runs, 0)).toBeCloseTo(100);
  });
  it("is nothing without a ball or before the first count", () => {
    expect(overMap([], "batting", "odi")).toBeNull();
    expect(overMap(rows, "bowling", "odi")!.cells[0]).toMatchObject({ outs: 2, rate: 4 });
  });
  it("colours shares up to the most, and no rate from a handful of balls", () => {
    const [runs, rate, outs] = heatRows(m);
    expect(runs.heat[0]).toBe(1);
    expect(runs.text.slice(0, 3)).toEqual(["53%", "8%", "–"]);
    expect(rate.heat[1]).toBeNull(); // 10 balls
    expect(rate.heat[9]).toBe(1);
    expect(rate.text[9]).toBe("150");
    expect(outs.text[9]).toBe("60%");
  });
  it("says it in words", () => {
    expect(overHeadline(m, "Kohli")).toBe("Kohli has made the most runs in overs 1-5: 53% of them all. Most dismissals came in overs 46-50 (6 of 10), and the scoring was fastest in overs 46-50 (150 runs per 100 balls).");
    expect(overHeadline(overMap([row("bowling", "19", 40, 50, 1)], "bowling", "t20i")!, "Bumrah")).toBe("Bumrah has bowled the most in over 19: 100% of all balls.");
    expect(overHeadline(overMap([row("batting", "81+", 4, 0, 1)], "batting", "test")!, "X")).toBe("X has not scored a run here.");
    expect([inOvers("81+"), inOvers("19"), inOvers("1-5")]).toEqual(["after over 80", "in over 19", "in overs 1-5"]);
  });
});
