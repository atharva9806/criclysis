import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SideMeetings, SidePlayer, SideRecord } from "@/lib/contract/db";
import { MeetingTable } from "./MeetingTable";
import { PlayerCards } from "./PlayerCards";
import { isBowler, meetingGrid, sideView } from "./model";

vi.mock("@/db", () => ({ db: {} }));

const t = (balls: number, runs: number, outs: number) => ({ balls, runs, outs });
const s = (balls: number, runs: number, outs: number) => ({ ...t(balls, runs, outs), dots: Math.round(balls / 2), fours: Math.round(runs / 10), sixes: 0 });
const labels = { bowlingTypes: { lfm: { label: "Left-arm fast-medium", family: "pace" }, rfm: { label: "Right-arm fast-medium", family: "pace" }, ob: { label: "Off break", family: "spin" } }, phases: [{ key: "powerplay", label: "Powerplay (1-10)" }, { key: "death", label: "Death (41-50)" }] };

const player = (name: string, position: number | null, over: Partial<SidePlayer> = {}): SidePlayer => ({
  slug: name.toLowerCase().replaceAll(" ", "-"), sourceId: name, name, scorecardName: name, photo: null, battingHand: "right", bowlingType: null, played: 8, lastSeen: 1, position,
  recent: { bat: t(900, 800, 20), bowl: t(0, 0, 0) },
  batting: { usual: t(6000, 5600, 120), every: t(6000, 5600, 125), parts: { type: { lfm: t(1000, 600, 30), rfm: t(3000, 3000, 60), ob: t(2000, 2000, 30) }, family: { pace: t(4000, 3600, 90), spin: t(2000, 2000, 30) } }, how: { caught: 100, bowled: 25 }, familyHow: {}, group: "top" },
  bowling: null,
  ...over,
});
const bowler = player("A Bowler", 10, {
  bowlingType: "ob",
  recent: { bat: t(20, 9, 2), bowl: t(600, 500, 18) },
  bowling: { usual: s(4000, 3200, 100), parts: { phase: { powerplay: s(2000, 1200, 50), death: s(2000, 2000, 50) }, hand: { left: s(1500, 1500, 25), right: s(2500, 1700, 75) } }, how: { bowled: 50, caught: 50 }, handHow: {}, family: "spin", bowlingType: "ob" },
});
const side: SideRecord = {
  team: { id: "india-m", name: "India", label: "India" }, formatKey: "odi-m", from: "2026-01-01", to: "2026-12-01", matches: 10,
  players: [player("Late", 6), player("Opener", 1), player("Third", 3), bowler],
  typical: { batting: { top: { splits: { family: { pace: t(1e5, 9e4, 3000), spin: t(1e5, 9e4, 2400) }, type: { lfm: t(1e4, 9e3, 300), rfm: t(1e4, 9e3, 300), ob: t(1e4, 9e3, 300) } }, how: { caught: 800, bowled: 200 } } }, bowling: { spin: { splits: { phase: { powerplay: t(1e5, 8e4, 2000), death: t(1e5, 1e5, 3000) } }, how: { bowled: 300, caught: 700 } } } },
};

describe("sideView", () => {
  const v = sideView(side, null, "recent", labels);
  it("lists batters in batting order and only regular bowlers", () => {
    expect(v.batters.map((c) => c.player.name)).toEqual(["Opener", "Third", "Late", "A Bowler"]);
    expect(v.bowlers.map((c) => c.player.name)).toEqual(["A Bowler"]);
    expect(isBowler(side.players[0])).toBe(false);
  });
  it("makes one plan for the whole side, from what each player's own record would suggest", () => {
    expect(v.steps[0]).toMatchObject({ text: "Bowl left-arm fast-medium at them", clear: true, tone: "hard" });
    expect(v.steps[0].why).toMatch(/^India's batters average 20\.0 against it, from 120 dismissals\. Their own records suggest 4\d\.\d\.$/);
    expect(v.steps.map((x) => x.id)).toContain("guard");
  });
  it("names no result without a team record", () => {
    expect(v.results).toEqual([]);
    expect(v.steps.some((x) => x.id === "order")).toBe(false);
  });
  it("leaves what holds against every bowler off the cards", () => {
    expect(v.bowlers[0].steps.some((x) => x.id === "settle")).toBe(false);
    expect(v.bowlers[0].steps.length).toBeLessThanOrEqual(3);
  });
  it("shows a card without a plan as one", () => {
    const html = renderToStaticMarkup(<PlayerCards cards={[{ player: player("New Boy", 4, { recent: { bat: t(0, 0, 0), bowl: t(0, 0, 0) } }), short: "Boy", steps: [], few: true }]} kind="out" fmt="odi" team="India" matches={10} typeLabel={(x) => x} />);
    expect(html).toContain("Too few balls in our data for a plan against Boy.");
    expect(html).toContain("Has not batted");
  });
});

describe("meetingGrid", () => {
  const m: SideMeetings = { everyone: t(1e6, 9e5, 3e4), batters: { Opener: t(6000, 5600, 120) }, bowlers: { "A Bowler": t(4000, 3200, 100) }, met: { Opener: { "A Bowler": [9, 60, 120, 60, 5, 1, 9] }, Third: { "A Bowler": [1, 10, 12, 5, 1, 0, 0] } } };
  const grid = meetingGrid(side.players.slice(0, 3), [bowler], m, "odi");
  it("judges a pair by both players' records, and not before 60 balls", () => {
    const of = (name: string) => grid.rows.find((r) => r.batter.name === name)!.cells[0];
    expect(of("Opener")).toMatchObject({ outs: 9, v: { kind: "bowler", clear: true } });
    expect(of("Third")).toMatchObject({ v: { kind: "few" } });
    expect(of("Late")).toBeNull();
    expect(grid.told).toBe(1);
  });
  it("says in words who is ahead", () => {
    const html = renderToStaticMarkup(<MeetingTable grid={grid} fmt="odi" caption="x" />);
    expect(html).toContain("bowler ahead, a clear gap");
    expect(html).toContain("never met");
    expect(html).toContain("too few balls to say");
  });
});
