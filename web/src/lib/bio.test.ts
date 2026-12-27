import { describe, expect, it } from "vitest";
import { awardText, careerFacts, fullName, height, personFacts, playerOfMatch, sentence, type Fact } from "./bio";
import type { PlayerHeader } from "./contract/db";
import type { PlayerBio } from "./contract/pipeline";

const source = { title: "A Batter", url: "https://en.wikipedia.org/wiki/A_Batter", revision: 1, checked: "2026-01-01" };
const none = { batting: null, bowling: null };
const player = (bio: Partial<PlayerBio> | null, more: Partial<PlayerHeader> = {}) =>
  ({ slug: "a-batter", name: "A Batter", fullName: null, born: null, role: null, battingHand: null, bowlingType: null, bio: bio && { source, ...bio }, ...more }) as PlayerHeader;
const of = (facts: Fact[], key: string) => facts.find((f) => f.key === key);

describe("fullName", () => {
  const name = (ours: string | null, article?: string) => fullName(player(article ? { fullName: article } : {}, { fullName: ours }));

  it("takes the article's name before Cricsheet's", () => {
    expect(name("JO Holder", "Jason Omar Holder")).toBe("Jason Omar Holder");
    expect(name("Joseph Root", "Joseph Edward Root")).toBe("Joseph Edward Root");
  });

  it("does not call a scorecard's initials a full name", () => {
    for (const ours of ["JO Holder", "V Kohli", "AB de Villiers", "WPUJC Vaas"]) expect(name(ours), ours).toBeNull();
  });

  it("keeps Cricsheet's name when it is written out, and has none without either", () => {
    for (const ours of ["Rashid Khan", "Mohammad Nabi", "Sikandar"]) expect(name(ours), ours).toBe(ours);
    expect(name(null)).toBeNull();
    expect(fullName(player(null, { fullName: "Rashid Khan" }))).toBe("Rashid Khan");
  });
});

describe("personFacts", () => {
  const born = (day: string, today: string) => of(personFacts(player({ born: day }), none, today), "born");

  it("counts a birthday on the day itself, not before", () => {
    expect(born("1988-11-05", "2026-11-04")).toMatchObject({ value: "5 Nov 1988", note: "37 years old" });
    expect(born("1988-11-05", "2026-11-05")).toMatchObject({ note: "38 years old" });
    expect(born("1988-11-05", "2026-11-06")).toMatchObject({ note: "38 years old" });
    expect(born("1988-11-05", "2026-12-01")).toMatchObject({ note: "38 years old" });
    expect(born("1988-11-05", "2026-01-31")).toMatchObject({ note: "37 years old" });
  });

  it("ages someone born on 29 February on 1 March in other years", () => {
    expect(born("2000-02-29", "2026-02-28")?.note).toBe("25 years old");
    expect(born("2000-02-29", "2026-03-01")?.note).toBe("26 years old");
  });

  it("gives the age at death, and never an age as if still alive", () => {
    const facts = personFacts(player({ born: "1969-10-13", died: "2022-03-04" }), none, "2026-06-01");
    expect(of(facts, "born")).toEqual({ key: "born", label: "Born", value: "13 Oct 1969", note: undefined });
    expect(of(facts, "died")).toEqual({ key: "died", label: "Died", value: "4 Mar 2022", note: "aged 52" });
    expect(JSON.stringify(facts)).not.toContain("years old");
  });

  it("gives no age when only the year of birth is known: it could be one out", () => {
    expect(of(personFacts(player(null, { born: "1988" }), none, "2026-06-01"), "born")).toEqual({ key: "born", label: "Born", value: "1988", note: undefined });
    expect(of(personFacts(player({ died: "2022-03-04" }, { born: "1969" }), none, "2026-06-01"), "died")?.note).toBeUndefined();
  });

  it("leaves out every line without a value", () => {
    expect(personFacts(player(null), none, "2026-06-01")).toEqual([]);
    expect(personFacts(player({}), none, "2026-06-01")).toEqual([]);
    expect(personFacts(player({ birthPlace: "Delhi, India", nicknames: [] }), none, "2026-06-01").map((f) => f.key)).toEqual(["birthPlace"]);
  });

  it("uses our own data only where the article gives none", () => {
    const ours = { batting: "left-handed", bowling: "Off break" };
    const facts = personFacts(player({ batting: "Right-handed" }, { fullName: "Anand Batter", born: "1990-01-01", role: "Bowling Allrounder" }), ours, "2026-06-01");
    expect(facts.map((f) => [f.key, f.value])).toEqual([["fullName", "Anand Batter"], ["born", "1 Jan 1990"], ["role", "Bowling allrounder"], ["batting", "Right-handed"], ["bowling", "Off break"]]);
  });

  it("leaves out the full name when all we hold is initials", () => {
    expect(of(personFacts(player(null, { fullName: "JO Holder" }), none, "2026-06-01"), "fullName")).toBeUndefined();
    expect(of(personFacts(player(null, { fullName: "Rashid Khan" }), none, "2026-06-01"), "fullName")?.value).toBe("Rashid Khan");
  });

  it("says nickname for one and nicknames for more", () => {
    const names = (nicknames: string[]) => of(personFacts(player({ nicknames }), none, "2026-06-01"), "nicknames");
    expect(names(["The Wall"])).toMatchObject({ label: "Nickname", value: "The Wall" });
    expect(names(["King", "Cheeku"])).toMatchObject({ label: "Nicknames", value: "King, Cheeku" });
  });
});

describe("careerFacts", () => {
  it("gives debuts, then latest matches, in Test, ODI, T20I order", () => {
    const facts = careerFacts(player({
      span: "2008–present",
      debuts: { t20i: { date: "2010-06-12", against: "Zimbabwe" }, test: { date: "2011-06-20", against: "West Indies", cap: 269 } },
      last: { odi: { date: "2025-03-09", against: "New Zealand" } },
    }));
    expect(facts).toEqual([
      { key: "span", label: "International career", value: "2008–present" },
      { key: "debut-test", label: "Test debut", value: "20 Jun 2011", note: "v West Indies, cap 269" },
      { key: "debut-t20i", label: "T20I debut", value: "12 Jun 2010", note: "v Zimbabwe" },
      { key: "last-odi", label: "Latest ODI", value: "9 Mar 2025", note: "v New Zealand" },
    ]);
  });

  it("drops the opponent and cap when they are unknown, and everything without biodata", () => {
    const facts = careerFacts(player({ debuts: { odi: { date: "2008-08-18", against: "" }, t20i: { date: "2009-01-01", against: "", cap: 31 } }, last: { odi: { date: "2009-08-18", against: "" } } }));
    expect(facts.map((f) => f.note)).toEqual([undefined, "cap 31", undefined]);
    expect(careerFacts(player(null))).toEqual([]);
  });
});

describe("playerOfMatch", () => {
  it("adds the formats up and names only those with an award", () => {
    expect(playerOfMatch({ t20i: 16, test: 10, odi: 43 })).toEqual({ total: 69, text: "69 times: 10 in Tests, 43 in ODIs and 16 in T20Is" });
    expect(playerOfMatch({ test: 0, odi: 2, t20i: 1 })).toEqual({ total: 3, text: "3 times: 2 in ODIs and 1 in T20Is" });
    expect(playerOfMatch({ odi: 1 })).toEqual({ total: 1, text: "1 time: 1 in ODIs" });
  });

  it("is null, not a zero, when there is none", () => {
    expect(playerOfMatch({})).toBeNull();
    expect(playerOfMatch({ test: 0 })).toBeNull();
  });
});

describe("the wording", () => {
  it("gives heights in both units, never 12 inches", () => {
    expect([175, 183, 182, 198].map(height)).toEqual(["175 cm (5 ft 9 in)", "183 cm (6 ft 0 in)", "182 cm (6 ft 0 in)", "198 cm (6 ft 6 in)"]);
    for (let cm = 140; cm <= 220; cm++) expect(height(cm)).not.toContain("12 in");
  });

  it("lists the years of an award, or only its name", () => {
    expect(awardText({ name: "Wisden Cricketer of the Year", years: [1997] })).toBe("Wisden Cricketer of the Year (1997)");
    expect(awardText({ name: "ICC Cricketer of the Year", years: [2017, 2018] })).toBe("ICC Cricketer of the Year (2017, 2018)");
    expect(awardText({ name: "Arjuna Award", years: [] })).toBe("Arjuna Award");
  });

  it("writes in sentence case without touching abbreviations", () => {
    expect(["Top order Batter", "right-arm Off-Break", "Captain in ODI and T20I"].map(sentence)).toEqual(["Top order batter", "Right-arm off-break", "Captain in ODI and T20I"]);
  });
});
