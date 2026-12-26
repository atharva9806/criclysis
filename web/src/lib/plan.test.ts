import { describe, expect, it } from "vitest";
import type { CareerRow, PlayerDossier, SplitRow, TraitRow } from "@/lib/contract/db";
import { toSplitRow } from "@/lib/metrics";
import { bannerStats, mainSide, mapVerdict, planSide, signedPct, type PlanContext } from "./plan";

const claim = (over: Partial<TraitRow>): TraitRow => ({
  kind: "weakness",
  rank: 1,
  discipline: "batting",
  dimension: "Match phase",
  dimensionKey: "phase_avg",
  subject: "Death (41-50)",
  subjectKey: "death",
  metric: "average",
  metricLabel: "average",
  value: 35.02,
  baseline: 59.41,
  cohortMedian: 29.96,
  percentile: 0.4,
  balls: 1104,
  confidence: "high",
  higherIsBetter: true,
  text: "stored sentence",
  ...over,
});

// Shaped like V Kohli in men's ODIs: the death overs cut both ways.
const deathAvg = claim({ rank: 1 });
const england = claim({ rank: 2, dimensionKey: "opposition", subject: "England", subjectKey: "England", value: 41.6, percentile: 2.5, balls: 1715 });
const ppAvg = claim({ rank: 3, subject: "Powerplay (1-10)", subjectKey: "powerplay", value: 41.3, percentile: 4.5, balls: 3060, cohortMedian: 45 });
const ppSr = claim({ rank: 4, dimensionKey: "phase", subject: "Powerplay (1-10)", subjectKey: "powerplay", metric: "strike_rate", value: 74.3, baseline: 94.7, percentile: 8, balls: 3060, cohortMedian: 74.3 });
const deathSr = claim({ kind: "strength", rank: 1, dimensionKey: "phase", metric: "strike_rate", value: 149.1, baseline: 94.7, percentile: 96, cohortMedian: 150.2 });
const medium = claim({ kind: "strength", rank: 2, dimensionKey: "vs_type", subject: "Right-arm medium", subjectKey: "rm", value: 95.2, percentile: 86, balls: 1075, cohortMedian: 60 });

const split = (dimension: string, subject: string, balls: number, runs: number, outs: number, dots = 0): SplitRow =>
  toSplitRow({ discipline: "batting", dimension, subject, label: null, balls, runs, outs, wickets: null, dots, fours: 0, sixes: 0, innings: null });

const career = { balls: 300, runs: 270, fours: 24, sixes: 6, batSr: 90, bowlBalls: 0, matches: 10, hundreds: 1 } as CareerRow;
const phases = [split("phase", "death", 50, 75, 3, 10), split("phase", "powerplay", 100, 70, 2, 60), split("phase", "middle", 150, 125, 0, 50)];

const dossier = (over: Partial<PlayerDossier> = {}, batting: Partial<NonNullable<PlayerDossier["batting"]>> = {}): PlayerDossier =>
  ({
    player: {},
    formatKey: "odi-m",
    career,
    batting: { attack: [deathAvg, england, ppAvg, ppSr], avoid: [deathSr, medium], splits: { type: [split("type", "rm", 90, 80, 1)], phase: phases }, ...batting },
    bowling: null,
    grounds: {},
    ...over,
  }) as PlayerDossier;

const ctx = (name = "Kohli"): PlanContext => ({ name, label: (r) => r.subject, phaseOrder: ["powerplay", "middle", "death"], gates: { batting: 150, bowling: 240 } });
const plan = (d = dossier()) => planSide(d, "batting", ctx())!;

describe("planSide claims", () => {
  it("works out the change from the player's own overall figure and puts the biggest first", () => {
    const p = plan();
    expect(p.attack.map((c) => [c.situation, signedPct(c.change!)])).toEqual([
      ["At the death (overs 41-50)", "−41%"],
      ["In the powerplay (overs 1-10)", "−30%"],
      ["Against England", "−30%"],
      ["In the powerplay (overs 1-10)", "−22%"],
    ]);
    expect(p.groups).toEqual(["phase", "bowling", "place"]);
  });

  it("marks a situation that is both a strength and a weakness", () => {
    const p = plan();
    expect(p.attack[0].mixed).toBe("Cuts both ways: here, Kohli also scores faster (strike rate 149.1 against 94.7 overall).");
    expect(p.avoid.find((c) => c.situation.startsWith("At the death"))!.mixed).toContain("Kohli also gets out more cheaply (batting average 35.0 against 59.4 overall)");
    expect(p.attack[1].mixed).toBeNull();
  });

  it("says when a weakness still beats the typical player, and the reverse", () => {
    const p = plan();
    expect(p.attack[0].context).toBe("Even so, this is still better than the typical comparable batter here (30.0).");
    expect(p.avoid.find((c) => c.metric === "strikeRate")!.context).toBe("Even so, the typical comparable batter does better here (150.2).");
    // Worse than usual and no better than typical: nothing to add.
    expect(p.attack.find((c) => c.situation.startsWith("In the powerplay") && c.metric === "average")!.context).toBeNull();
    expect(p.attack.find((c) => c.metric === "strikeRate")!.context).toBeNull();
  });

  it("shows no change without an overall figure", () => {
    expect(plan(dossier({}, { attack: [{ ...england, baseline: null }], avoid: [] })).attack[0].change).toBeNull();
  });
});

describe("overall figures", () => {
  const overall = (p: ReturnType<typeof plan>) => Object.fromEntries(p.metrics.map((m) => [m.key, m.overall]));
  const noClaims = { attack: [], avoid: [] };

  it("come from the record, and from splits only when they cover the whole career", () => {
    expect(overall(plan())).toEqual({ average: 59.41, strikeRate: 90, boundaryPct: 10, dotPct: 40 });
    expect(overall(plan(dossier({}, noClaims))).average).toBe(54);
    // The middle overs fell below the sample gate, so the rest can't stand for the career.
    const partial = { ...noClaims, splits: { phase: phases.slice(0, 2) } };
    expect(overall(plan(dossier({}, partial)))).toEqual({ average: null, strikeRate: 90, boundaryPct: 10, dotPct: null });
    // Another cut of the record that does cover it will do for the dot balls. Its dismissals include those at the other end, so not for the average.
    const country = [split("country", "India", 300, 270, 6, 150)];
    expect(overall(plan(dossier({}, { ...noClaims, splits: { phase: phases.slice(0, 2), country } })))).toMatchObject({ average: null, dotPct: 50 });
    expect(overall(plan(dossier({ career: { ...career, batAvg: 43.2 } }, partial))).average).toBe(43.2);
  });

  it("compares grounds, countries and opponents with the career average", () => {
    const p = plan(dossier({ career: { ...career, batAvg: 43.2, batInnings: 12, notOuts: 2 } }));
    expect(p.metrics[0].overall).toBe(59.41);
    expect(p.match.metrics[0].overall).toBe(43.2);
    expect(p.match.metrics.slice(1)).toEqual(p.metrics.slice(1));
    expect(p.match.overall).toMatchObject({ outs: 10, values: { average: 43.2 } });
    // A claim about an opponent never sets the average for the ball splits.
    const only = plan(dossier({}, { attack: [{ ...england, metric: "average", baseline: 61 }], avoid: [], splits: {} }));
    expect(only.metrics[0].overall).toBeNull();
  });

  it("has no side without a claim or a split", () => {
    expect(planSide(dossier({}, { ...noClaims, splits: {} }), "batting", ctx())).toBeNull();
    expect(planSide(dossier(), "bowling", ctx())).toBeNull();
  });
});

describe("grounds", () => {
  it("says where a ground is and how it has played", () => {
    const venue = ["Lord's, London", "Eden Gardens", "Nehru Stadium|Kochi"].map((v) => split("venue", v, 200, 180, 4));
    const p = plan(
      dossier(
        {
          grounds: {
            "Lord's, London": { city: "London", country: "England", assist: "pace", scoring: "low" },
            "Eden Gardens": { city: "Kolkata", country: "India", assist: "even", scoring: "par" },
          },
        },
        { splits: { venue } },
      ),
    );
    expect(p.views.find((v) => v.key === "ground")!.venues.map((v) => v.sub)).toEqual(["England · pace-friendly, low-scoring", "Kolkata, India", "Kochi"]);
    expect(p.views.find((v) => v.key === "ground")!.venues[2].label).toBe("Nehru Stadium");
  });
});

describe("the threat map", () => {
  // Overall 90 runs per 100 balls and 59.41 per dismissal.
  const types = [split("type", "fast", 100, 120, 1), split("type", "slow", 100, 60, 3), split("type", "swing", 100, 120, 3), split("type", "never", 80, 70, 0)];
  const judged = (d: PlayerDossier) => planSide(d, "batting", { ...ctx(), gates: { batting: 50, bowling: 50 } })!;

  it("puts better-on-both in the danger zone and worse-on-both in the attack zone", () => {
    const m = judged(dossier({}, { splits: { type: types } })).map!;
    expect(m.views.map((v) => v.label)).toEqual(["Type of bowling"]);
    expect(m.views[0].points.map((p) => [p.n, p.label, p.zone])).toEqual([
      [1, "fast", "avoid"],
      [2, "slow", "attack"],
      [3, "swing", "mixed"],
    ]);
    expect(m.views[0].missing).toEqual(["never"]);
    expect(m.views[0].small).toEqual([]);
  });

  it("says in words what a dot means", () => {
    const m = judged(dossier({}, { splits: { type: types } })).map!;
    const v = m.views[0];
    const [fast, slow, swing] = v.points;
    expect([fast, slow, swing].map((p) => mapVerdict(p, v, "Kohli", "batting"))).toEqual([
      "Kohli scores faster and makes more runs before getting out than usual.",
      "Kohli scores more slowly and gets out more cheaply than usual.",
      "Kohli scores faster but gets out more cheaply than usual.",
    ]);
    const level = { ...fast, x: v.x.overall!, y: v.y.overall! };
    expect(mapVerdict(level, v, "Kohli", "batting")).toBe("About the same as usual for Kohli.");
    expect(mapVerdict({ ...level, y: 20 }, v, "Kohli", "batting")).toBe("Kohli gets out more cheaply than usual.");
    const bowl = { x: { ...v.x, overall: 5, higherIsBetter: false }, y: { ...v.y, overall: 40, higherIsBetter: false } };
    expect(mapVerdict({ ...fast, x: 6, y: 30 }, bowl, "Bumrah", "bowling")).toBe("Bumrah gives away more runs but takes wickets more often than usual.");
  });

  it("keeps the phases in a view of their own", () => {
    const m = judged(dossier({}, { splits: { type: types, phase: phases } })).map!;
    expect(m.views.map((v) => [v.key, v.points.map((p) => p.label)])).toEqual([
      ["kind", ["fast", "slow", "swing"]],
      ["phase", ["powerplay", "death"]],
    ]);
  });

  it("is left out without a centre or enough points", () => {
    expect(judged(dossier({}, { splits: { type: types.slice(0, 1) } })).map).toBeNull();
    expect(judged(dossier({}, { attack: [], avoid: [], splits: { type: types } })).map).toBeNull();
  });

  it("leaves out what has too few balls to judge", () => {
    const m = judged(dossier({}, { splits: { type: [...types, split("type", "rare", 49, 70, 1)] } })).map!;
    expect([m.views[0].points.length, m.views[0].small]).toEqual([3, ["rare"]]);
    expect(planSide(dossier({}, { splits: { type: types } }), "batting", ctx())!.map).toBeNull();
  });
});

describe("bowling", () => {
  it("treats a lower figure as better", () => {
    const d = dossier({
      batting: null,
      career: { ...career, bowlBalls: 600, bowlEcon: 5, bowlAvg: 25, bowlSr: 30 } as CareerRow,
      bowling: {
        weaknesses: [claim({ discipline: "bowling", dimensionKey: "vs_hand_econ", subject: "Left-handed batters", subjectKey: "left", metric: "economy", value: 6, baseline: 5, cohortMedian: 6.5, higherIsBetter: false, percentile: 10 })],
        strengths: [],
        splits: {},
      },
    });
    const p = planSide(d, "bowling", ctx("Bumrah"))!;
    expect(p.attack[0]).toMatchObject({ situation: "To left-handed batters", does: "Gives away more runs", group: "batter", context: "Even so, this is still better than the typical comparable bowler here (6.50)." });
    expect(signedPct(p.attack[0].change!)).toBe("+20%");
    expect(p.views).toEqual([]);
    expect(p.metrics.every((m) => m.key === "dotPct" || !m.higherIsBetter)).toBe(true);
    expect(mainSide(d.career, null, p)).toBe("bowling");
  });
});

describe("small helpers", () => {
  it("signs percentages with a real minus and never shows -0", () => {
    expect([signedPct(57.4), signedPct(-41.05), signedPct(-0.3)]).toEqual(["+57%", "−41%", "0%"]);
  });

  it("opens on the side the player does more of", () => {
    const p = plan();
    expect(mainSide({ ...career, balls: 100, bowlBalls: 900 }, p, p)).toBe("bowling");
    expect(mainSide(career, p, p)).toBe("batting");
    expect(mainSide({ ...career, balls: 0, bowlBalls: 83 }, null, null)).toBe("bowling");
    expect(mainSide(null, null, null)).toBe("batting");
  });

  it("leaves the batting average out of the banner", () => {
    expect(bannerStats(career, "batting").map((s) => s.label)).toEqual(["Matches", "Runs", "Strike rate", "Hundreds"]);
    expect(bannerStats(null, "batting")).toEqual([]);
  });
});
