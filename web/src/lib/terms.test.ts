import { describe, expect, it } from "vitest";
import { axisTerm, byAxis, dimensionTerm, metricTerm } from "./terms";

describe("cricket terms", () => {
  it("names the profile measures by their standard term", () => {
    expect(axisTerm({ axis: "tempo", label: "Scoring rate", discipline: "batting" }).term).toBe("Strike rate");
    expect(axisTerm({ axis: "wicketTaking", label: "Wicket taking", discipline: "bowling" }).term).toBe("Bowling strike rate");
  });
  it("lists the profile measures in one order, whatever the database returns", () => {
    const sorted = ["vsLeft", "new", "vsSpin", "control", "runScoring", "vsPace"].map((axis) => ({ axis })).sort(byAxis);
    expect(sorted.map((a) => a.axis)).toEqual(["runScoring", "vsPace", "vsSpin", "control", "vsLeft", "new"]);
  });
  it("tells batting and bowling measures apart", () => {
    expect(metricTerm({ discipline: "batting", metric: "average", metricLabel: "average" })).toBe("Batting average");
    expect(metricTerm({ discipline: "bowling", metric: "average", metricLabel: "average" })).toBe("Bowling average");
  });
  it("says which country a split is about", () => {
    expect(dimensionTerm({ dimensionKey: "country", dimension: "Country" })).toBe("Host country");
    expect(dimensionTerm({ dimensionKey: "opposition", dimension: "Opposition" })).toBe("Opposition");
  });
  it("keeps the stored label for a measure it doesn't know", () => {
    expect(axisTerm({ axis: "new", label: "New measure", discipline: "batting" }).term).toBe("New measure");
    expect(metricTerm({ discipline: "bowling", metric: "dot_pct", metricLabel: "dot ball %" })).toBe("dot ball %");
  });
});
