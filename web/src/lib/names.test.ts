import { describe, expect, it } from "vitest";
import { possessive, shortName } from "./names";

describe("shortName", () => {
  it.each([
    ["V Kohli", "Kohli"],
    ["RG Sharma", "Sharma"],
    ["BMAJ Mendis", "Mendis"],
    ["AB de Villiers", "de Villiers"],
    ["HE van der Dussen", "van der Dussen"],
    ["A I Thakur", "Thakur"],
    ["B Sai Sudharsan", "Sai Sudharsan"],
    ["Babar Azam", "Babar Azam"],
    ["Shakib Al Hasan", "Shakib Al Hasan"],
    ["Mahmudullah", "Mahmudullah"],
    ["AM Smith (2)", "Smith"],
    ["Mohammad Nawaz (3)", "Mohammad Nawaz"],
    ["Karan KC", "Karan KC"],
  ])("%s -> %s", (name, short) => {
    expect(shortName(name)).toBe(short);
  });
});

describe("possessive", () => {
  it("adds only an apostrophe after an s", () => {
    expect(possessive("Kohli")).toBe("Kohli's");
    expect(possessive("Stokes")).toBe("Stokes'");
  });
});
