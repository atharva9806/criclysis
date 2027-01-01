import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProfileAxisRow } from "@/lib/contract/db";
import { PercentileCard, PercentileTable, byDiscipline } from "./Percentiles";

vi.mock("@/db", () => ({ db: {} }));

const axis = (key: string, discipline: "batting" | "bowling", percentile = 50): ProfileAxisRow => ({ axis: key, label: key, discipline, value: 41.256, percentile, balls: 1200 });
const axes = [axis("runScoring", "batting"), axis("control", "bowling"), axis("tempo", "batting"), axis("average", "bowling")];

describe("byDiscipline", () => {
  const keys = (rows: ProfileAxisRow[], lead: "batting" | "bowling" | null) => byDiscipline(rows, lead).map((g) => [g.d, ...g.axes.map((a) => a.axis)]);

  it("never mixes batting with bowling, and starts with the player's own", () => {
    expect(keys(axes, "batting")).toEqual([["batting", "runScoring", "tempo"], ["bowling", "control", "average"]]);
    expect(keys(axes, "bowling")).toEqual([["bowling", "control", "average"], ["batting", "runScoring", "tempo"]]);
    expect(keys(axes, null)[0][0]).toBe("batting");
  });

  it("leaves out a discipline without measures", () => {
    expect(keys([axis("runScoring", "batting")], "bowling")).toEqual([["batting", "runScoring"]]);
    expect(keys([], "batting")).toEqual([]);
  });
});

describe("the percentiles", () => {
  it("names each measure with its own rank", () => {
    const html = renderToStaticMarkup(<PercentileCard d="bowling" axes={[axis("control", "bowling", 92), axis("average", "bowling", 13)]} name="Bumrah" color="#1d4fa3" />);
    expect([...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, li]) => [li.replace(/<[^>]+>/g, " ").trim().split(/\s{2,}/).join(" "), /width:(\d+)%/.exec(li)?.[1]])).toEqual([["Economy rate 92nd", "92"], ["Bowling average 13th", "13"]]);
    expect(html).toContain("balls bowled.");
  });

  it("keeps the value, the percentile and the balls apart in the table", () => {
    const html = renderToStaticMarkup(<PercentileTable d="batting" axes={[axis("runScoring", "batting", 87)]} format="ODI" />);
    expect([...html.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, c]) => c)).toEqual(["41.26", "87", "1,200"]);
  });

  it("says why a high average can rank low, only beside the averages it is about", () => {
    const text = (d: "batting" | "bowling", keys: string[]) => renderToStaticMarkup(<PercentileTable d={d} axes={keys.map((k) => axis(k, d))} format="ODI" />).replace(/<[^>]+>/g, " ");
    expect(text("batting", ["runScoring", "vsSpin"])).toContain("The ranks against pace and spin allow for the number of balls");
    expect(text("bowling", ["vsLeft"])).toContain("The ranks to right- and left-handers allow for the number of balls");
    expect(text("batting", ["runScoring", "tempo"])).not.toContain("allow for");
  });
});
