import { describe, expect, it } from "vitest";
import { displayName, possessive, shortName } from "./names";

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

describe("displayName", () => {
  it("spells out a single initial from the full name", () => {
    expect(displayName("V Kohli", "Virat Kohli")).toBe("Virat Kohli");
    expect(displayName("Q de Kock", "Quinton de Kock")).toBe("Quinton de Kock");
  });

  it("keeps the Cricsheet name when the full name is not what the player is called", () => {
    expect(displayName("KL Rahul", "Kannaur Lokesh Rahul")).toBe("KL Rahul");
    expect(displayName("AB de Villiers", "Abraham Benjamin de Villiers")).toBe("AB de Villiers");
    expect(displayName("Babar Azam", "Mohammad Babar Azam")).toBe("Babar Azam");
    expect(displayName("M Prasidh Krishna", "Muralikrishna Prasidh Krishna")).toBe("M Prasidh Krishna");
  });

  it("keeps the Cricsheet name when the full name is missing or doesn't match", () => {
    expect(displayName("V Kohli", null)).toBe("V Kohli");
    expect(displayName("V Kohli", "")).toBe("V Kohli");
    expect(displayName("V Kohli", "Rohit Sharma")).toBe("V Kohli");
    expect(displayName("V Kohli", "V Kohli")).toBe("V Kohli");
    expect(displayName("AM Smith (2)", null)).toBe("AM Smith");
  });
});

describe("possessive", () => {
  it("adds only an apostrophe after an s", () => {
    expect(possessive("Kohli")).toBe("Kohli's");
    expect(possessive("Stokes")).toBe("Stokes'");
  });
});
