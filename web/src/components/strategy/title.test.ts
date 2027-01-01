import { describe, expect, it } from "vitest";
import { planTitle } from "./title";

describe("planTitle", () => {
  it("names the player or the teams", () => {
    expect(planTitle("out", { player: "Steve Smith" })).toBe("Get Steve Smith out");
    expect(planTitle("face", { player: "Jasprit Bumrah" })).toBe("Face Jasprit Bumrah");
    expect(planTitle("player", { player: "Joe Root" })).toBe("Plan for Joe Root");
    expect(planTitle("beat", { opp: "India Women" })).toBe("Beat India Women");
    expect(planTitle("team", { team: "India", opp: "Australia" })).toBe("India v Australia: match plan");
  });

  it("falls back to the kind of plan, as the menu calls it", () => {
    expect((["out", "face", "player", "beat", "team"] as const).map((m) => planTitle(m, {}))).toEqual(["Get a player out", "Face a bowler", "Plan for a player", "Beat a team", "Plan for a match"]);
    expect(planTitle("team", { team: "India" })).toBe("Plan for a match");
    expect(planTitle(null, {})).toBe("Strategy");
    // An old link without a mode is a plan for the player.
    expect(planTitle(null, { player: "Joe Root" })).toBe("Plan for Joe Root");
  });
});
