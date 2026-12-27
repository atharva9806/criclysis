import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FinalRow, TeamAbout } from "@/lib/contract/db";
import type { TeamBio } from "@/lib/contract/pipeline";
import { AboutTeam, captainText, teamFacts } from "./AboutTeam";

vi.mock("@/db", () => ({ db: {} }));

const source = { title: "A team", url: "https://en.wikipedia.org/wiki/A_team", revision: 1, checked: "2026-01-01" };
const bio = (more: Partial<TeamBio>): TeamBio => ({ source, ...more });

describe("captainText", () => {
  it("names one captain of every format once", () => {
    expect(captainText({ all: "Heather Knight" })).toBe("Heather Knight");
    expect(captainText({ test: "Pat Cummins", odi: "Pat Cummins", t20i: "Pat Cummins" })).toBe("Pat Cummins");
  });

  it("says which formats when there are several captains", () => {
    expect(captainText({ test: "Shubman Gill", odi: "Shubman Gill", t20i: "Suryakumar Yadav" })).toBe("Shubman Gill (Test, ODI); Suryakumar Yadav (T20I)");
    expect(captainText({ t20i: "A", odi: "B", test: "C" })).toBe("C (Test); B (ODI); A (T20I)");
  });

  it("claims only the formats the article names", () => {
    expect(captainText({ odi: "Paul Stirling", t20i: "Paul Stirling" })).toBe("Paul Stirling (ODI, T20I)");
    expect(captainText({ t20i: "Paul Stirling" })).toBe("Paul Stirling (T20I)");
    expect(captainText({})).toBe("");
  });
});

describe("teamFacts", () => {
  it("leaves out every line without a value", () => {
    expect(teamFacts(null)).toEqual([]);
    expect(teamFacts(bio({}))).toEqual([]);
    expect(teamFacts(bio({ captains: {}, nicknames: [], coach: "A Coach" }))).toEqual([{ key: "coach", label: "Coach", value: "A Coach" }]);
  });

  it("words one and several, and says since when only where it is known", () => {
    const of = (b: Partial<TeamBio>) => teamFacts(bio(b)).map((f) => [f.label, f.value, f.note]);
    expect(of({ nicknames: ["Men in Blue"], captains: { all: "A" }, iccStatus: "Full member", iccSince: 1926, testSince: 1932 })).toEqual([
      ["Nickname", "Men in Blue", undefined], ["Captain", "A", undefined], ["ICC status", "Full member", "since 1926"], ["Test status", "Since 1932", undefined],
    ]);
    expect(of({ nicknames: ["Baggy Greens", "Aussies"], captains: { test: "A", odi: "B" }, iccStatus: "Associate member" })).toEqual([
      ["Nicknames", "Baggy Greens, Aussies", undefined], ["Captains", "A (Test); B (ODI)", undefined], ["ICC status", "Associate member", undefined],
    ]);
  });
});

describe("AboutTeam", () => {
  const final = (id: string, outcome: FinalRow["outcome"], matchIds = [id]): FinalRow => ({ event: `Cup ${id}`, season: "2023", date: "2023-11-19", format: "odi", opponent: "Australia", outcome, matchIds });
  const render = (about: Partial<TeamAbout>, since: string | null = "2002-01-01") => renderToStaticMarkup(<AboutTeam about={{ bio: null, finals: [], playerOfMatch: [], ...about }} name="India" gender="male" since={since} />);
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("counts titles only for tournaments won, and never a lost final as one", () => {
    const html = text(render({
      bio: bio({
        tournaments: {
          "World Cup": { entries: 13, best: "Champions", result: "won", years: [1983, 2011] },
          "T20 World Cup": { entries: 1, best: "Champions", result: "won", years: [2007] },
          "World Test Championship": { entries: 3, best: "Runners-up", result: "final", years: [2021, 2023] },
        },
      }),
    }));
    expect(html).toContain("World Cup 2 titles 1983, 2011 Played in 13 tournaments");
    expect(html).toContain("T20 World Cup 1 title 2007 Played in 1 tournament ");
    expect(html).toContain("World Test Championship Runners-up best finish 2021, 2023 Played in 3 tournaments");
  });

  it("does not say in how many tournaments it played when that is not known", () => {
    const html = text(render({ bio: bio({ tournaments: { "T20 World Cup": { best: "Champions", result: "won", years: [2021] }, "World Test Championship": { best: "8th place" } } }) }));
    expect(html).toContain("T20 World Cup 1 title 2021 World Test Championship 8th place best finish");
    expect(html).not.toContain("Played in");
  });

  it("counts the finals won, says from when, and opens a best-of-three at its last match", () => {
    const html = render({ finals: [final("9", "won", ["8", "9"]), final("5", "lost"), final("3", "none")] });
    expect(text(html)).toContain("3 finals in our data, 1 won. Our data starts on 1 Jan 2002, so older finals are missing.");
    expect([...html.matchAll(/href="\/matches\/(\d+)"/g)].map(([, id]) => id)).toEqual(["9", "5", "3"]);
    expect([...text(html).matchAll(/(Won|Lost|No winner) Cup (\d)/g)].map((m) => m.slice(1))).toEqual([["Won", "9"], ["Lost", "5"], ["No winner", "3"]]);
  });

  it("keeps every final when there are many", () => {
    const html = render({ finals: Array.from({ length: 11 }, (_, i) => final(String(i), "won")) });
    expect(html).toContain("Show 3 older");
    expect(html.match(/href="\/matches\//g)).toHaveLength(11);
  });

  it("is nothing for a team we know nothing about", () => {
    expect(render({})).toBe("");
    expect(render({ bio: bio({}) })).toBe("");
  });
});
