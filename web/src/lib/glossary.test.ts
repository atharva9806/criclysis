import { describe, expect, it } from "vitest";
import { GLOSSARY, metricTerm } from "./glossary";

describe("GLOSSARY", () => {
  it("gives every term a one-line meaning", () => {
    for (const [key, { term, meaning }] of Object.entries(GLOSSARY)) {
      expect(term, key).toBeTruthy();
      expect(meaning.length, key).toBeLessThanOrEqual(150);
      expect(meaning.endsWith("."), key).toBe(true);
    }
  });
});

describe("face to face", () => {
  it("says which balls and which dismissals count", () => {
    expect(GLOSSARY.ballFaced.meaning).toMatch(/except a wide.*no-ball counts/);
    expect(GLOSSARY.faceToFace.meaning).toMatch(/run-outs are not counted/);
  });
});

describe("metricTerm", () => {
  it("tells a batting strike rate from a bowling one", () => {
    expect(metricTerm("batting", "strike_rate")).toBe("strikeRate");
    expect(metricTerm("bowling", "strike_rate")).toBe("bowlingStrikeRate");
    expect(metricTerm("batting", "economy")).toBeNull();
  });
});
