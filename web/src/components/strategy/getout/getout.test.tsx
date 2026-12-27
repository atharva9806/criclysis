import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { GetOutRecord } from "@/lib/contract/db";
import type { LabelContext } from "@/lib/format";
import { headline } from "./GetOutMode";
import { LadderBoard } from "./LadderBoard";
import { MomentChart, startOf } from "./MomentChart";
import { PlanSteps, planNote, othersText } from "./PlanSteps";
import { familyShares, getOutView, inSentence, othersThere, rowsBy } from "./model";

vi.mock("@/db", () => ({ db: {} }));

const t = (balls: number, runs: number, outs: number) => ({ balls, runs, outs });
const labels: LabelContext = {
  bowlingTypes: { rf: { label: "Right-arm fast", family: "pace" }, ob: { label: "Off break", family: "spin" }, sla: { label: "Slow left-arm orthodox", family: "spin" } },
  phases: [{ key: "powerplay", label: "Powerplay (1-10)" }, { key: "death", label: "Death (41-50)" }],
};
/** Made-up figures: 50 a wicket and a wicket every 100 balls while facing, with four run-outs at the other end on top. */
const record = (batting: Partial<NonNullable<GetOutRecord["batting"]>> = {}) =>
  ({
    player: { slug: "a-batter", name: "Anna Batter", scorecardName: "AB Batter" },
    formatKey: "odi-w",
    careers: [],
    career: { balls: 10_000, runs: 5_000, outs: 104, matches: 90 },
    batting: {
      usual: t(10_000, 5_000, 100),
      every: t(10_000, 5_000, 104),
      parts: {
        type: { rf: t(4000, 1500, 50), ob: t(6000, 3500, 50) },
        groundAssist: { pace: t(6000, 2400, 64), spin: t(4000, 2600, 40) },
        ballsFaced: { "101+": t(3000, 1700, 28), "1-10": t(1000, 300, 14), "11-20": t(1000, 500, 16), "21-30": t(5000, 2500, 42) },
      },
      how: { caught: 60, bowled: 25, lbw: 15, "run out": 4 },
      familyHow: { "pace|caught": 30, "pace|caught and bowled": 2, "pace|lbw": 8, "spin|stumped": 5, "spin|bowled": 5 },
      group: "top",
      typical: { splits: { type: { rf: t(40_000, 12_000, 500), ob: t(60_000, 24_000, 500) } }, how: { caught: 700, bowled: 200, lbw: 100 } },
      ...batting,
    },
    hunters: [{ slug: "b", name: "Bea Bowler", team: "England", bowlingType: "ob", balls: 300, runs: 100, outs: 7 }],
  }) as unknown as GetOutRecord;
const view = (batting?: Parameters<typeof record>[0]) => getOutView(record(batting), labels)!;

describe("getOutView", () => {
  it("sets grounds against every dismissal and bowling against those while facing", () => {
    const v = view();
    expect(v.grounds[0].usual).toEqual(t(10_000, 5_000, 104));
    expect(v.bowling[0].usual).toEqual(t(10_000, 5_000, 100));
    expect(v.steps.find((s) => s.id === "ground")!.why).toContain("against 48.1 overall");
    expect(v.steps.find((s) => s.id === "bowling")!.why).toContain("against 50.0 overall");
  });

  it("puts the stages of an innings in order and leaves out what the data does not have", () => {
    const v = view();
    expect(v.moments.map((m) => m.id)).toEqual(["ballsFaced"]);
    expect(v.moments[0].items.map((x) => x.key)).toEqual(["1-10", "11-20", "21-30", "101+"]);
    expect(view({ parts: {} }).moments).toEqual([]);
    expect(view({ parts: {} }).grounds).toEqual([]);
  });

  it("asks for enough batting before it plans anything", () => {
    expect(view().enough).toBe(true);
    expect(view({ usual: t(59, 40, 6) }).enough).toBe(false);
    expect(view({ usual: t(400, 300, 4) }).enough).toBe(false);
    expect(getOutView({ ...record(), batting: null }, labels)).toBeNull();
  });

  it("gives a step the figures behind it, and similar batters against their own usual", () => {
    const step = view().steps.find((s) => s.id === "bowling")!;
    expect(step.text).toBe("Bowl right-arm fast");
    expect(step.figures.map((f) => [f.label, f.text])).toEqual([["Against it", "30.0"], ["Batter overall", "50.0"], ["Similar batters, against it", "24.0"]]);
    expect(step.others).toBe("hard"); // 24 there, 36 overall
  });
});

describe("pace and spin in the plan", () => {
  const said = (parts: Record<string, Record<string, ReturnType<typeof t>>>) => view({ parts }).steps.filter((s) => s.id === "bowling" || s.id === "avoid").map((s) => s.text);
  it("may name the whole kind when that is the clearer gap", () => {
    expect(said({ type: { rf: t(5000, 2100, 50), ob: t(2500, 1500, 24), sla: t(2500, 1500, 24) }, family: { pace: t(5000, 2100, 50), spin: t(5000, 3000, 40) } })[1]).toBe("Do not rely on spin");
  });
  it("never says to bowl a kind of spin and not to rely on spin", () => {
    const texts = said({ type: { ob: t(1000, 400, 14), sla: t(4000, 2600, 30) }, family: { pace: t(5000, 2500, 50), spin: t(5000, 3000, 44) } });
    expect(texts).toEqual(["Bowl off breaks", "Do not rely on slow left-arm orthodox"]);
  });
});

describe("rowsBy", () => {
  it("ranks each measure by its own figures", () => {
    // Quick runs: a low average off few balls for one, many balls per wicket for the other.
    const rows = rowsBy([{ key: "slow", label: "Slow", ...t(5000, 1500, 50) }, { key: "fast", label: "Fast", ...t(2500, 3500, 50) }], t(7500, 5000, 100), undefined);
    expect(rows.average.map((r) => [r.key, r.level])).toEqual([["slow", "hard"], ["fast", "easy"]]);
    expect(rows.balls.map((r) => [r.key, r.level])).toEqual([["fast", "hard"], ["slow", "easy"]]);
    expect(rows.balls[0]).toMatchObject(t(2500, 3500, 50)); // the runs are kept
  });
});

describe("small rules", () => {
  it("adds ways out up to every dismissal by each kind of bowling", () => {
    const [pace, spin] = familyShares(record().batting!.familyHow);
    expect(pace.groups.map((g) => [g.label, g.count])).toEqual([["Caught", 32], ["Bowled or lbw", 8], ["Other", 0]]);
    expect(spin.groups.map((g) => g.share)).toEqual([0, 50, 50]);
    expect(familyShares({})).toEqual([]);
  });

  it("words a part for a sentence", () => {
    expect(["Off break", "Right-arm fast", "Grounds that favour neither"].map(inSentence)).toEqual(["off breaks", "right-arm fast", "grounds that favour neither pace nor spin"]);
  });

  it("says nothing about similar batters without figures for them", () => {
    expect(othersThere(null, t(1, 1, 1), "average")).toBeNull();
    expect(othersThere(t(100, 48, 1), t(100, 50, 1), "average")).toBe("even");
    expect(othersText({ id: "avoid", others: "easy" })).toMatch(/easier than usual too/);
    expect(othersText({ id: "bowling", others: "easy" })).toMatch(/easier than usual\.$/);
  });

  it("never lets a plan of lucky gaps sound certain", () => {
    expect(planNote([{ clear: false }, { clear: false }], "Batter")).toMatch(/Luck alone could have opened any of these gaps/);
    expect(planNote([{ clear: true }, { clear: false }], "Batter")).toMatch(/The step marked/);
    expect(planNote([{ clear: true }], "Batter")).toMatch(/Luck alone would seldom open gaps like these/);
  });
});

describe("the charts", () => {
  it("never mark a ball of the over or the ball before, where batters differ only by luck", () => {
    const parts = { ballInOver: { "1": { balls: 1000, runs: 500, outs: 90 }, "2": { balls: 1000, runs: 500, outs: 10 } }, ballsFaced: { "1-10": { balls: 1000, runs: 500, outs: 90 }, "11-20": { balls: 1000, runs: 500, outs: 10 } } };
    const [faced, over] = view({ parts }).moments;
    expect(faced.items.map((x) => x.clear)).toEqual([true, false]);
    expect(over.items.map((x) => x.clear)).toEqual([false, false]);
    expect(headline(over)).toMatch(/^Nothing to plan around\. .* from one ball of the over to another they differ only as much as luck/);
  });

  it("point at a stage of the innings only when it is clear", () => {
    const m = view().moments[0];
    expect(m.items.some((x) => x.clear)).toBe(false);
    expect(startOf(m.items)).toBe(0);
    expect(headline(m)).toMatch(/^Nothing stands out/);
    expect(headline(m, true)).toMatch(/^The first 20 balls together bring wickets more often: 1\.5 per 100 balls against 1\.0 overall\./);
    const late = { ...m, items: m.items.map((x) => (x.key === "101+" ? { ...x, clear: true, chance: 3 } : x)) };
    expect(startOf(late.items)).toBe(3);
    expect(headline(late)).toBe("Wickets come most often here: balls 101+, 3.0 per 100 balls against 1.0 overall.");
    expect(renderToStaticMarkup(<MomentChart m={m} name="Batter" headline="" table={null} />)).not.toContain("▼");
  });

  it("say hard or easy, and luck, in words as well as colour", () => {
    const html = renderToStaticMarkup(<LadderBoard ladders={view().bowling} name="Batter" group="top" columns="" />);
    expect(html).toContain("Hard for Batter");
    expect(html).toContain("Clear gap");
    expect(html.indexOf("Right-arm fast")).toBeLessThan(html.indexOf("Off break"));
  });

  it("only name a ladder in which no row can be ranked", () => {
    const small = view({ parts: { type: { rf: t(30, 10, 1) } } }).bowling;
    const html = renderToStaticMarkup(<LadderBoard ladders={small} name="Batter" group="top" columns="" />);
    expect(html).toContain("too few balls or dismissals");
    expect(html).not.toContain("<button");
  });

  it("say so when nothing stands out", () => {
    expect(renderToStaticMarkup(<PlanSteps steps={[]} name="Batter" inFormat="in women&#x27;s ODIs" />)).toContain("Nothing stands out.");
  });
});
