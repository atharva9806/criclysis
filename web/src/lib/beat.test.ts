import { describe, expect, it } from "vitest";
import type { Record5 } from "@/lib/contract/pipeline";
import { battersAgainst, bowlersAgainst, chance, pickEasy, pickHard, pickPhase, runsByPhase, shareOf, worstOf } from "./beat";
import type { SpellPart } from "./face";

const t = (balls: number, runs: number, outs: number) => ({ balls, runs, outs });
const same = (key: string) => key;

describe("battersAgainst", () => {
  it("compares each batter with their own record, so who faces what does not matter", () => {
    // The good batter meets mostly spin, the poor one mostly pace; neither is any worse against either.
    const rows = battersAgainst([{ pace: t(500, 500, 10), spin: t(5000, 5000, 100) }, { pace: t(5000, 1000, 100), spin: t(500, 100, 10) }], same);
    expect(rows.map((r) => [r.key, Math.round(r.expected), r.clear])).toEqual([["pace", 110, false], ["spin", 110, false]]);
    expect(Math.round(rows.find((r) => r.key === "pace")!.average!)).toBe(14); // one pot would call pace the weakness
    expect(pickHard(rows)).toBeUndefined();
  });

  it("finds what the whole side is weak against", () => {
    const batter = { lfm: t(1000, 600, 30), rfm: t(5000, 5000, 90) };
    const rows = battersAgainst([batter, batter, batter, undefined, { lfm: t(10, 0, 0) }], same);
    expect(pickHard(rows)).toMatchObject({ key: "lfm", outs: 90, average: 20, clear: true });
    expect(pickEasy(rows)).toMatchObject({ key: "rfm" });
    expect(battersAgainst([{ a: t(100, 90, 3), b: t(900, 700, 20) }], same).find((r) => r.key === "a")).toMatchObject({ few: true, clear: false });
  });
});

const spell = (key: string, balls: number, runs: number, outs: number): SpellPart => ({ key, label: key, balls, runs, outs, dots: 0, fours: Math.round(runs / 10), sixes: 0 });

describe("the side's bowlers", () => {
  it("adds up what each concedes beyond their own record", () => {
    const one = { parts: [spell("middle", 3000, 2300, 60), spell("death", 1000, 1500, 30)], typical: { middle: t(1e5, 8e4, 2000), death: t(1e5, 12e4, 4000) } };
    const phases = runsByPhase([one, one], [{ key: "middle", label: "Middle" }, { key: "death", label: "Death" }, { key: "powerplay", label: "Powerplay" }]);
    expect(phases.map((p) => [p.key, p.balls])).toEqual([["middle", 6000], ["death", 2000]]);
    expect(phases[1].economy).toBe(9);
    expect(phases[1].expected).toBeCloseTo((6 * (3800 * 1200)) / 3600 / 1000);
    expect(pickPhase(phases, true)?.key).toBe("death");
    expect(pickPhase(phases, false)?.key).toBe("middle");
  });
  it("knows which hand they find harder", () => {
    const b = { parts: [spell("right", 4000, 3000, 120), spell("left", 3000, 2600, 60)], typical: undefined };
    expect(pickEasy(bowlersAgainst([b, b], same))).toMatchObject({ key: "left", outs: 120, clear: true });
  });
});

describe("shares and results", () => {
  it("expects of each player what similar players do", () => {
    const players: Parameters<typeof shareOf>[0] = [{ how: { bowled: 30, caught: 70 }, typical: { bowled: 200, caught: 800 } }, { how: { lbw: 5, caught: 15 }, typical: { lbw: 10, caught: 90 } }, { how: { bowled: 9 }, typical: undefined }];
    expect(shareOf(players, ["bowled", "lbw"])).toEqual({ count: 35, all: 120, expected: 22 });
  });

  const rec = (won: number, lost: number): Record5 => ({ matches: won + lost, won, lost, tied: 0, drawn: 0, noResult: 0, winPct: (100 * won) / (won + lost) });
  it("says where a side wins least, when there is enough to go by", () => {
    expect(worstOf([{ label: "Batting first", r: rec(5, 7) }, { label: "Chasing", r: rec(15, 3) }])).toMatchObject({ bad: { label: "Batting first" }, good: { label: "Chasing" }, clear: true });
    expect(worstOf([{ label: "a", r: rec(5, 5) }, { label: "b", r: rec(6, 4) }])).toMatchObject({ clear: false });
    expect(worstOf([{ label: "a", r: rec(50, 50) }, { label: "b", r: rec(55, 45) }])).toBeNull();
    expect(worstOf([{ label: "a", r: rec(0, 5) }, { label: "b", r: rec(9, 1) }])).toBeNull();
    expect(worstOf([{ label: "a", r: null }, { label: "b", r: rec(9, 1) }])).toBeNull();
  });

  it("uses the normal form for large counts, close to the exact one", () => {
    expect(chance(299, 330)).toBeCloseTo(chance(301, 332), 2);
    expect(chance(0, 5)).toBe(1);
    expect(chance(500, 500)).toBeGreaterThan(0.4);
  });
});
