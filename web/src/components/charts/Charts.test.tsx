import { describe, expect, it } from "vitest";
import { axisTerm } from "@/lib/terms";
import { twoLines } from "./Charts";

const AXES = ["runScoring", "tempo", "vsPace", "vsSpin", "durability", "boundaries", "rotation", "wicketTaking", "control", "average", "vsRight", "vsLeft", "dots"];

describe("twoLines", () => {
  it("cuts a long label where its longer line is shortest", () => {
    expect(["Batting average", "Bowling strike rate", "Average v right-handers", "Balls per dismissal"].map(twoLines)).toEqual([
      ["Batting", "average"], ["Bowling", "strike rate"], ["Average v", "right-handers"], ["Balls per", "dismissal"],
    ]);
  });

  it("leaves a short label, and a word that cannot be cut, on one line", () => {
    expect(["Economy", "Four %", "Partnerships", ""].map(twoLines)).toEqual([["Economy"], ["Four %"], ["Partnerships"], [""]]);
  });

  it("loses no word of any measure on the percentile charts", () => {
    for (const axis of AXES) {
      const { term } = axisTerm({ axis, label: "unknown", discipline: "batting" });
      expect(term).not.toBe("unknown");
      const lines = twoLines(term);
      expect(lines.join(" ")).toBe(term);
      expect(lines.length).toBeLessThanOrEqual(2);
      expect(lines.every(Boolean), term).toBe(true);
    }
  });
});
