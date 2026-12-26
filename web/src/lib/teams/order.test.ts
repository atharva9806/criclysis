import { describe, expect, it } from "vitest";
import { isCompositeSide, orderTeams, type SideCount } from "./order";

const n = (side: string, matches: number, lastPlayed = "2010-01-01"): SideCount => ({ side, matches, lastPlayed });

describe("isCompositeSide", () => {
  it("knows the composite sides from national ones", () => {
    for (const side of ["Asia XI", "Africa XI", "ICC World XI"]) expect(isCompositeSide(side), side).toBe(true);
    for (const side of ["Sri Lanka", "West Indies", "East Africa", "Ireland"]) expect(isCompositeSide(side), side).toBe(false);
  });
});

describe("orderTeams", () => {
  it("leads with the national side of a player who also played for composite sides", () => {
    const teams = ["Asia XI", "ICC World XI", "Sri Lanka"]; // the pipeline's alphabetical order
    expect(orderTeams(teams, [n("Asia XI", 4), n("ICC World XI", 3), n("Sri Lanka", 300)])).toEqual(["Sri Lanka", "Asia XI", "ICC World XI"]);
  });

  it("never leads with a composite side when there is a national one", () => {
    // More matches for the composite side in this format, or only that side in it.
    expect(orderTeams(["ICC World XI", "Nepal"], [n("ICC World XI", 3), n("Nepal", 1)])[0]).toBe("Nepal");
    expect(orderTeams(["ICC World XI", "Nepal"], [n("ICC World XI", 1)])[0]).toBe("Nepal");
    expect(orderTeams(["Africa XI", "Kenya"], [])[0]).toBe("Kenya");
  });

  it("leads with the national side represented most often, whatever the alphabet says", () => {
    const teams = ["Barbados", "West Indies"];
    expect(orderTeams(teams, [n("Barbados", 3, "2022-08-03"), n("West Indies", 90)])[0]).toBe("West Indies");
    // The counts are per format, so the same player can lead with another side in another format.
    expect(orderTeams(["England", "Ireland"], [n("England", 1), n("Ireland", 2)])[0]).toBe("Ireland");
    expect(orderTeams(["England", "Ireland"], [n("England", 7), n("Ireland", 2)])[0]).toBe("England");
  });

  it("breaks a tie by the most recent side", () => {
    expect(orderTeams(["Hong Kong", "New Zealand"], [n("Hong Kong", 5, "2015-11-26"), n("New Zealand", 5, "2024-01-01")])[0]).toBe("New Zealand");
  });

  it("keeps a composite side when it is all there is, and leaves its input alone", () => {
    expect(orderTeams(["Asia XI"], [n("Asia XI", 1)])).toEqual(["Asia XI"]);
    expect(orderTeams([], [])).toEqual([]);
    const teams = ["Asia XI", "India"];
    orderTeams(teams, []);
    expect(teams).toEqual(["Asia XI", "India"]);
  });
});
