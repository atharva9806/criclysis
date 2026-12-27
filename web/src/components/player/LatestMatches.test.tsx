import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PlayerMatchRow } from "@/lib/contract/db";
import { LatestMatches, battingLine, bowlingLine } from "./LatestMatches";

vi.mock("@/db", () => ({ db: {} }));

const bat = (runs: number | null, balls: number | null, out: boolean | null = true) => ({ runs, balls, out });
const bowl = (wickets: number | null, runs: number | null, balls: number | null) => ({ wickets, runs, balls });
const match = (more: Partial<PlayerMatchRow>): PlayerMatchRow => ({ matchId: "1", format: "odi", playedOn: "2025-03-09", side: "India", opponent: "Australia", venue: null, result: null, batting: [], bowling: [], ...more });

describe("battingLine", () => {
  it("gives both innings of a Test, each with its own not out", () => {
    expect(battingLine(match({ batting: [bat(46, 90), bat(12, 20, false)] }))).toBe("46 & 12*");
    expect(battingLine(match({ batting: [bat(107, 90, false)] }))).toBe("107*");
  });

  it("tells a nought from an innings that was not played, and from an unknown score", () => {
    expect(battingLine(match({ batting: [bat(0, 1)] }))).toBe("0");
    expect(battingLine(match({ batting: [] }))).toBeNull();
    expect(battingLine(match({ batting: [bat(null, null)] }))).toBe("–");
  });

  it("claims no not out when it is unknown whether the batter was out", () => {
    expect(battingLine(match({ batting: [bat(30, 25, null)] }))).toBe("30");
  });
});

describe("bowlingLine", () => {
  it("gives wickets for runs, over both innings of a Test", () => {
    expect(bowlingLine(match({ bowling: [bowl(2, 34, 60)] }))).toBe("2/34");
    expect(bowlingLine(match({ bowling: [bowl(5, 67, 150), bowl(1, 20, 42)] }))).toBe("5/67 & 1/20");
  });

  it("tells no wickets from not having bowled, and from unknown figures", () => {
    expect(bowlingLine(match({ bowling: [bowl(0, 41, 60)] }))).toBe("0/41");
    expect(bowlingLine(match({ bowling: [] }))).toBeNull();
    expect(bowlingLine(match({ bowling: [bowl(null, 41, 60)] }))).toBe("–/41");
  });
});

describe("LatestMatches", () => {
  const cards = (...rows: PlayerMatchRow[]) =>
    [...renderToStaticMarkup(<LatestMatches rows={rows} gender="male" />).matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, li]) => ({ href: /href="([^"]*)"/.exec(li)![1], text: li.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") }));

  it("opens each match, and leaves out what the player did not do", () => {
    const [first, second] = cards(match({ matchId: "11", batting: [bat(46, 50)] }), match({ matchId: "22", format: "t20i", bowling: [bowl(2, 34, 23)] }));
    expect([first.href, second.href]).toEqual(["/matches/11", "/matches/22"]);
    expect(first.text).toContain("46 runs off 50 balls");
    expect(first.text).not.toContain("bowling");
    expect(second.text).toContain("2/34 bowling in 3.5 overs");
    expect(second.text).not.toContain("runs");
  });

  it("names the side the player turned out for in that match", () => {
    const [xi, unknown] = cards(match({ side: "ICC World XI", opponent: "West Indies" }), match({ matchId: "2", side: null }));
    expect(xi.text).toContain("ICC World XI v West Indies");
    expect(unknown.text).toContain(" v Australia");
  });

  it("says ball and over for one", () => {
    const [duck, over, pair, part] = cards(
      match({ batting: [bat(0, 1)] }),
      match({ matchId: "2", bowling: [bowl(0, 9, 6)] }),
      match({ matchId: "3", batting: [bat(46, 90), bat(0, 1)] }),
      match({ matchId: "4", bowling: [bowl(0, 9, 5)] }),
    );
    expect(duck.text).toContain("off 1 ball ");
    expect(over.text).toContain("in 1 over ");
    expect(pair.text).toContain("off 90 and 1 ball ");
    expect(part.text).toContain("in 0.5 overs ");
  });

  it("gives the balls of both innings or of neither, so they are never read as those of all the runs", () => {
    const [both, one, overs] = cards(
      match({ batting: [bat(46, 90), bat(12, 20)] }),
      match({ matchId: "2", batting: [bat(46, null), bat(12, 20)] }),
      match({ matchId: "3", bowling: [bowl(5, 67, null), bowl(1, 20, 42)] }),
    );
    expect(both.text).toContain("off 90 and 20 balls");
    expect(one.text).toContain("46 &amp; 12 runs");
    expect(one.text).not.toContain("off");
    expect(overs.text).not.toContain("overs");
  });

  it("is nothing without a match", () => {
    expect(renderToStaticMarkup(<LatestMatches rows={[]} gender="male" />)).toBe("");
  });
});
