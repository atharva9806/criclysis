import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FieldingRow } from "@/lib/contract/db";
import { FieldingSection } from "./Fielding";

vi.mock("@/db", () => ({ db: {} }));

const row = (over: Partial<FieldingRow> = {}): FieldingRow => ({
  format: "odi", matches: 60, innings: 58, catches: 30, caughtBowled: 0, stumpings: 0, runOuts: 5, most: 3, keeper: false, rank: { percentile: 82, median: 0.35, players: 200 }, ...over,
});
const html = (rows: FieldingRow[] | null, role: string | null = "Batter") =>
  renderToStaticMarkup(<FieldingSection rows={rows} role={role} record={null} gender="male" who="Kohli" />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("FieldingSection", () => {
  it("gives catches per match, with the matches, and the rank with its sample", () => {
    const text = html([row()]);
    expect(text).toContain("Catches per match 0.50 Over 60 matches");
    expect(text).toContain("Takes more catches than most");
    expect(text).toMatch(/82nd percentile of 200 men&#x27;s ODI fielders\. 0\.52 an innings; the middle one takes 0\.35\./);
    expect(text).not.toContain("Stumpings");
  });

  it("is about wicketkeeping for a keeper", () => {
    const text = html([row({ keeper: true, catches: 80, stumpings: 10 })], "Wicketkeeper batter");
    expect(text).toMatch(/^ ?Wicketkeeping/);
    expect(text).toContain("Dismissals per match 1.50");
    expect(text).toContain("ODI wicketkeepers");
  });

  it("says why someone is not ranked", () => {
    expect(html([row({ innings: 12, rank: null })])).toContain("that takes 50 innings in the field");
    expect(html([row({ stumpings: 1, rank: null })])).toContain("has kept wicket at times");
  });

  it("shows no figures before a refresh has stored any", () => {
    expect(html(null)).toContain("They come with the next refresh.");
    expect(html([])).toContain("No fielding record");
  });
});
