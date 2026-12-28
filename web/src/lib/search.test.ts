import { describe, expect, it } from "vitest";
import { distance, nearness, wordsOf } from "./fuzzy";
import { namesPage, matchList, matchPages, matchTeams, readQuery, teamsNamed, type TeamName } from "./search";

const team = (name: string, code: string, matches: number, gender: TeamName["gender"] = "male"): TeamName => ({ id: `${name}-${gender}`, name, label: gender === "female" ? `${name} Women` : name, gender, matches, code });
const TEAMS = [team("India", "IND", 900), team("India", "IND", 300, "female"), team("Australia", "AUS", 950), team("Austria", "AUT", 60), team("New Zealand", "NZ", 700), team("South Africa", "SA", 700), team("Indonesia", "INA", 80), team("Isle of Man", "IOM", 40)];

describe("spelling", () => {
  it("counts slips, a swap as one", () => {
    expect([distance("kholi", "kohli", 2), distance("root", "root", 2), distance("bhumra", "bumrah", 2), distance("smith", "zampa", 2)]).toEqual([1, 0, 2, 3]);
  });
  it("needs every typed word to be near the name", () => {
    expect(nearness(["virat", "kholi"], wordsOf("Virat Kohli"))).toBe(1);
    expect(nearness(["virat", "smith"], wordsOf("Virat Kohli"))).toBeNull();
    expect(nearness(["ali"], wordsOf("Alia Bhatt"))).toBeNull(); // too short for a slip
  });
  it("ignores accents and apostrophes", () => {
    expect(wordsOf("Will O'Rourke, São")).toEqual(["will", "orourke", "sao"]);
  });
});

describe("readQuery", () => {
  it("takes out the format, the year and men or women", () => {
    expect(readQuery("India v Australia Women's ODI 2023")).toEqual({ words: ["india", "australia"], gender: "female", format: "odi", year: 2023 });
    expect(readQuery("the match")).toEqual({ words: [] });
  });
});

describe("teams", () => {
  it("knows teams by name and by code", () => {
    expect(teamsNamed(["ind", "new", "zealand", "final"], TEAMS)).toEqual({ names: ["India", "New Zealand"], rest: ["final"] });
  });
  it("finds a team while it is being typed, the busiest first", () => {
    expect(matchTeams(readQuery("ind"), TEAMS, 5).teams.map((t) => t.label)).toEqual(["India", "India Women", "Indonesia"]);
    expect(matchTeams(readQuery("nz"), TEAMS, 5).teams.map((t) => t.label)).toEqual(["New Zealand"]);
    expect(matchTeams(readQuery("india women"), TEAMS, 5).teams.map((t) => t.label)).toEqual(["India Women"]);
  });
  it("forgives a slip only when nothing else fits", () => {
    expect(matchTeams(readQuery("austrlia"), TEAMS, 5)).toMatchObject({ loose: true, teams: [{ name: "Australia" }, { name: "Austria" }] });
    expect(matchTeams(readQuery("kohli"), TEAMS, 5)).toEqual({ teams: [], loose: false });
    expect(matchTeams(readQuery(""), TEAMS, 5)).toEqual({ teams: [], loose: false });
  });
});

describe("matchPages", () => {
  it("finds a page by its name or what it is about", () => {
    expect(matchPages("compare", 3).map((p) => p.href)).toEqual(["/compare"]);
    expect(matchPages("strategy", 9)).toHaveLength(5);
    expect(matchPages("beat a team", 3).map((p) => p.title)).toEqual(["Beat a team"]);
    expect(matchPages("zzz", 3)).toEqual([]);
  });
});

describe("matchList", () => {
  it("filters the match list as the search asked", () => {
    expect(matchList(readQuery("india 2024"), TEAMS[0])).toMatchObject({ title: "Every India match in 2024", href: "/matches?team=India-male&year=2024" });
    expect(matchList(readQuery("women odi"), null)).toMatchObject({ title: "Every women's ODI", href: "/matches?gender=women&format=odi" });
    expect(matchList(readQuery("kohli"), null)).toBeNull();
  });
  it("knows grounds by their letters", () => {
    expect(readQuery("MCG final").words).toEqual(["melbourne", "cricket", "ground", "final"]);
  });
});

describe("namesPage", () => {
  it("knows the name of a page, also half typed, but not a player's", () => {
    expect(["beat a team", "Beat a", "fact check", "compare"].map(namesPage)).toEqual([true, true, true, true]);
    expect(["kohli", "beaton", "all", "sam curran"].map(namesPage)).toEqual([false, false, false, false]);
  });
});
