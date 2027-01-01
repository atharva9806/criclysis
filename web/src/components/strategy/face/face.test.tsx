import { describe, expect, it } from "vitest";
import type { BowlingRecord } from "@/lib/contract/db";
import { stageHeadline } from "./StageBoard";
import { faceView } from "./model";

const s = (balls: number, runs: number, outs: number) => ({ balls, runs, outs, dots: Math.round(balls / 2), fours: Math.round(runs / 10), sixes: 0 });
const labels = { bowlingTypes: {}, phases: [{ key: "powerplay", label: "Powerplay (1-10)" }, { key: "middle", label: "Middle overs (11-40)" }, { key: "death", label: "Death (41-50)" }] };
const bowling = (over: Partial<BowlingRecord> = {}): BowlingRecord => ({
  usual: s(9000, 7600, 210),
  parts: { phase: { powerplay: s(3000, 2300, 70), middle: s(4000, 2900, 70), death: s(2000, 2400, 70) }, batterIn: { "1-10": s(3000, 2000, 90), "11-20": s(2000, 1700, 50), "21-30": s(4000, 3900, 70) }, hand: { left: s(3000, 3000, 60), right: s(6000, 4600, 150) } },
  how: { bowled: 90, caught: 120 }, handHow: { "left|caught": 30, "left|bowled": 30, "right|caught": 90, "right|lbw": 60 }, family: "pace", bowlingType: "rf",
  typical: { splits: { phase: { powerplay: s(1e5, 8e4, 2000), middle: s(1e5, 8e4, 2000), death: s(1e5, 11e4, 4000) }, batterIn: { "1-10": s(1e5, 7e4, 3500), "11-20": s(1e5, 8e4, 3000), "21-30": s(1e5, 9e4, 2000) } }, how: { bowled: 300, caught: 700 } },
  ...over,
});
const view = (b: BowlingRecord | null) => faceView({ player: { scorecardName: "MA Starc" }, formatKey: "odi-m", bowling: b, masters: [] }, labels);

describe("faceView", () => {
  it("plans from what every bowler of the kind does and from what this one does", () => {
    const v = view(bowling())!;
    expect(v.steps[0]).toMatchObject({ text: "Get through your first 20 balls", tone: "hard", aside: "It holds for this kind of bowler in general, not only for Starc." });
    expect(v.steps.map((x) => x.text)).toContain("Guard the stumps");
    expect(v.byHand.map((h) => [h.label, h.all])).toEqual([["Right-handers", 150], ["Left-handers", 60]]);
    expect(v.stages.map((x) => [x.id, x.judged])).toEqual([["phase", true], ["batterIn", false]]);
  });
  it("never calls a bowler of unknown style a pace bowler, and sets them beside all bowlers", () => {
    const v = view(bowling({ family: "all", bowlingType: null }))!;
    const said = JSON.stringify(v.steps);
    expect(v.family).toBe("all");
    expect(v.steps[0]).toMatchObject({ text: "Get through your first 20 balls", why: expect.stringMatching(/^Bowlers in men's ODIs take a wicket every /), aside: "It holds for bowlers in general, not only for Starc." });
    expect(said).toContain("All bowlers, first 20");
    expect(said).toContain("for all bowlers.");
    expect(said).not.toMatch(/pace|spin|similar bowlers/i);
    expect(stageHeadline(v.stages[1], "wickets", "Starc", "bowlers")).toMatch(/^When the wickets come is much the same for all bowlers, /);
  });
  it("never marks when wickets come, because bowlers do not differ there", () => {
    const v = view(bowling({ parts: { ...bowling().parts, batterIn: { "1-10": s(3000, 2000, 200), "11-20": s(2000, 1700, 5), "21-30": s(4000, 3900, 5) } } }))!;
    expect(v.stages[1].items.every((x) => !x.clear && x.scoring === "even")).toBe(true);
    expect(stageHeadline(v.stages[1], "wickets", "Starc", "pace bowlers")).toBe("When the wickets come is much the same for all pace bowlers, so no column is marked. They strike most often here: the batter's balls 1-10, one every 29 balls.");
    expect(stageHeadline(v.stages[0], "runs", "Starc", "pace bowlers")).toMatch(/^(Nothing stands out|More runs|Fewer runs)/);
  });
  it("has nothing to say without a record, and says when there is too little", () => {
    expect(view(null)).toBeNull();
    expect(view(bowling({ usual: s(90, 80, 3), parts: {}, how: { caught: 3 } }))).toMatchObject({ enough: false });
  });
});
