import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Rival } from "@/lib/data/duels";
import { MIN_BALLS } from "@/lib/duel";
import { RivalTable, RivalsSection, duelHref } from "./Rivals";

vi.mock("@/db", () => ({ db: {} }));

const rival = (slug: string, balls: number, runs = 40, outs = 2): Rival => ({
  slug, name: slug.toUpperCase(), team: "Australia", photo: null, bowlingType: null, formats: ["test", "odi"],
  tally: { innings: 5, runs, balls, dots: balls / 2, fours: 3, sixes: 1, outs },
});
const section = (bowlers: Rival[], batters: Rival[], lead: "batting" | "bowling" | null) => renderToStaticMarkup(<RivalsSection slug="me" who="Kohli" rivals={{ bowlers, batters }} lead={lead} />);
const titles = (html: string) => [...html.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map(([, t]) => t);
const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map(([, h]) => h.replaceAll("&amp;", "&"));
const FACED = "Bowlers Kohli has faced most";
const BOWLED = "Batters Kohli has bowled to most";

describe("RivalsSection", () => {
  it("puts a bowler's own list first, and a batter's first otherwise", () => {
    const [bowlers, batters] = [[rival("starc", 300)], [rival("smith", 400)]];
    expect(titles(section(bowlers, batters, "bowling"))).toEqual([BOWLED, FACED]);
    expect(titles(section(bowlers, batters, "batting"))).toEqual([FACED, BOWLED]);
    expect(titles(section(bowlers, batters, null))).toEqual([FACED, BOWLED]);
  });

  it("leaves out the lesser side when no pair met for long enough to judge", () => {
    expect(titles(section([rival("starc", 300)], [rival("smith", MIN_BALLS - 1)], "batting"))).toEqual([FACED]);
    expect(titles(section([rival("starc", 300)], [rival("smith", MIN_BALLS)], "batting"))).toEqual([FACED, BOWLED]);
    expect(titles(section([rival("starc", MIN_BALLS - 1)], [rival("smith", 400)], "bowling"))).toEqual([BOWLED]);
  });

  it("shows the other side alone when the main one is empty, and nothing without either", () => {
    expect(titles(section([rival("starc", 300)], [], "bowling"))).toEqual([FACED]);
    expect(section([], [], "batting")).toBe("");
  });

  it("opens the face to face of the two players", () => {
    expect(hrefs(section([rival("starc", 300), rival("cummins", 200)], [], "batting"))).toEqual(["/compare?a=me&b=starc#face-to-face", "/compare?a=me&b=cummins#face-to-face"]);
    expect(duelHref("me", "starc", "odi")).toBe("/compare?a=me&b=starc&f=odi#face-to-face");
  });

  it("says who scored off whom, with one wicket or more", () => {
    expect(section([rival("starc", 300, 151, 1)], [], "batting")).toContain(": Kohli scored 151 runs off 300 balls, out 1 time.");
    expect(section([], [rival("smith", 300, 1, 0)], "bowling")).toContain(": scored 1 run off 300 balls, out 0 times.");
  });
});

describe("RivalTable", () => {
  const cells = (r: Rival) => [...renderToStaticMarkup(<RivalTable slug="me" fmt="odi" rows={[r]} side="bowler" caption="x" />).matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, c]) => c);

  it("gives the figures of that format, and links to it", () => {
    expect(cells(rival("starc", 80, 60, 3))).toEqual(["5", "80", "60", "3", "20.00", "75.00", "50.0%", "3", "1"]);
    expect(hrefs(renderToStaticMarkup(<RivalTable slug="me" fmt="odi" rows={[rival("starc", 80)]} side="bowler" caption="x" />))).toEqual(["/compare?a=me&b=starc&f=odi#face-to-face"]);
  });

  it("has no average without a wicket, rather than a nought", () => {
    expect(cells(rival("starc", 80, 60, 0)).slice(3, 5)).toEqual(["0", "–"]);
  });
});
