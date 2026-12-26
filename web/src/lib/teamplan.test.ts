import { describe, expect, it } from "vitest";
import type { MatchupPlan, MatchupSide, TraitRow } from "@/lib/contract/db";
import type { PhaseRow, Record5, TeamTypeRow } from "@/lib/contract/pipeline";
import { assistSituations, batterLines, bowlerLines, findings, orderSituations, phasePairs, placeSituations, readable, scoringSituations, thinPeriod, typeBattle, versusUsual, weakSpots, windowLabel, type PlanThresholds } from "./teamplan";

const min: PlanThresholds = { minBallsSplit: 60, minBallsBowledClaim: 240, teamMinMatches: 5, venueMinInnings: 3 };
const type = (k: string) => ({ sla: "Slow left-arm orthodox", rf: "Right-arm fast", lb: "Leg break" })[k] ?? k;

const rec = (won: number, lost: number, other: Partial<Record5> = {}): Record5 => {
  const r = { won, lost, tied: 0, drawn: 0, noResult: 0, ...other };
  const n = r.won + r.lost + r.tied + r.drawn;
  return { ...r, matches: n + r.noResult, winPct: n ? (100 * won) / n : null };
};
const phase = (key: string, label: string, balls: number, runs: number, wickets: number): PhaseRow => ({
  phase: key, label, innings: Math.ceil(balls / 60), balls, runs, wickets,
  dots: Math.round(balls * 0.4), fours: Math.round(balls * 0.08), sixes: Math.round(balls * 0.02),
});
const byType = (t: string, balls: number, runs: number, wickets: number): TeamTypeRow => ({ type: t, innings: 20, balls, runs, wickets, dots: Math.round(balls / 2), fours: 10, sixes: 5 });

/** Even in every respect until a test changes something. */
function side(name: string, over: Partial<NonNullable<MatchupSide["figures"]>> = {}): MatchupSide {
  const level = [phase("powerplay", "Powerplay (1-10)", 2400, 2000, 60), phase("middle", "Middle (11-40)", 6000, 5200, 130), phase("death", "Death (41-50)", 1500, 1800, 80)];
  return {
    id: `${name.toLowerCase()}-m`,
    name,
    label: name,
    form: [],
    figures: {
      record: rec(20, 20),
      first: "2024-12-21",
      last: "2026-12-21",
      headToHead: [],
      venueType: { home: rec(10, 5), away: rec(5, 10), neutral: rec(5, 5), unknown: rec(0, 0) },
      batFirstChase: { battingFirst: rec(10, 10), chasing: rec(10, 10) },
      toss: { won: 20, lost: 20, winPctWonToss: 50, winPctLostToss: 50, decisions: { bat: rec(5, 5), field: rec(5, 5) } },
      phases: { batting: level, bowling: level },
      topBatters: [],
      topBowlers: [],
      ...over,
    },
  };
}
const plan = (team: MatchupSide, opponent: MatchupSide, over: Partial<MatchupPlan> = {}): MatchupPlan => ({
  formatKey: "odi-m", period: "recent", hasRecent: true, window: { months: 24, from: "2024-12-21", to: "2026-12-21" },
  team, opponent, headToHead: { recent: null, all: null }, meetings: [], people: {}, ...over,
});
const bowling = (rows: PhaseRow[]) => ({ phases: { batting: side("X").figures!.phases.batting, bowling: rows } });
const batting = (rows: PhaseRow[]) => ({ phases: { bowling: side("X").figures!.phases.bowling, batting: rows } });

describe("findings", () => {
  it("finds nothing between two even sides", () => {
    expect(findings(plan(side("India"), side("Australia")), min, type)).toEqual([]);
  });

  it("finds nothing when a side has not played in the period", () => {
    expect(findings(plan(side("India"), { ...side("Kenya"), figures: null }), min, type)).toEqual([]);
  });

  it("compares the same overs, so the death is not picked just for being the death", () => {
    const opp = side("Australia", bowling([phase("powerplay", "Powerplay (1-10)", 2400, 2600, 60), phase("death", "Death (41-50)", 1500, 1800, 80)]));
    const [f, ...rest] = findings(plan(side("India"), opp), min, type);
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ kind: "score", title: "In the powerplay", detail: "overs 1-10", term: "economy" });
    expect(f.bars.map((b) => [b.label, b.text, b.tone])).toEqual([["Australia bowling", "6.50", "worse"], ["India bowling", "5.00", "plain"]]);
    expect(f.sample).toBe("2,400 balls by Australia, 2,400 balls by India");
  });

  it("needs enough balls on both sides", () => {
    const few = side("Nepal", bowling([phase("powerplay", "Powerplay (1-10)", 290, 500, 5)]));
    expect(findings(plan(side("India"), few), min, type)).toEqual([]);
    expect(findings(plan(few, side("India")), min, type)).toEqual([]);
  });

  it("drops a wide gap that rests on too few wickets to be more than chance", () => {
    const at = (w: number, balls: number) => side("Australia", batting([phase("middle", "Middle (11-40)", balls, balls, w)]));
    // 33% more often in both, on 13 wickets and on 173.
    expect(findings(plan(side("India"), at(13, 450)), min, type)).toEqual([]);
    expect(findings(plan(side("India"), at(173, 6000)), min, type)).toMatchObject([{ kind: "wickets", title: "In the middle overs", confidence: "medium" }]);
  });

  describe("bowling types", () => {
    const opp = side("Australia", { battingVsType: [byType("sla", 1200, 800, 40), byType("rf", 6000, 5400, 120)] });
    const mine = (sla: number) => side("India", { bowlingByType: [byType("sla", sla, 400, 20), byType("rf", 1000, 900, 30)], topBowlers: [{ playerId: "j", name: "RA Jadeja", slug: null, innings: 10, balls: 500, runsConceded: 400, wickets: 20, fiveWickets: 0 }] });
    const people = { j: { bowlingType: "sla", weakness: {} } };

    it("names the type the opponent averages least against, and who bowls it", () => {
      const [f] = findings(plan(mine(1000), opp, { people }), min, type);
      expect(f).toMatchObject({ kind: "type", title: "Slow left-arm orthodox", detail: "50% of the balls India bowl, led by RA Jadeja" });
      expect(f.bars.map((b) => b.text)).toEqual(["20.0", "38.8"]);
      expect(f.sample).toBe("40 wickets in 1,200 balls of this type");
    });

    it("skips a type this team hardly bowls", () => {
      expect(findings(plan(mine(40), opp, { people }), min, type)).toEqual([]);
    });
  });

  describe("batting first or chasing", () => {
    const order = (first: Record5, second: Record5) => ({ batFirstChase: { battingFirst: first, chasing: second } });

    it("needs both records to point the same way", () => {
      const [f] = findings(plan(side("India", order(rec(5, 15), rec(16, 4))), side("Australia", order(rec(6, 14), rec(13, 7)))), min, type);
      expect(f).toMatchObject({ kind: "order", title: "Chase", summary: "India have won more often chasing than batting first, and Australia have won less often batting first than chasing." });
      expect(f.bars.map((b) => [b.label, b.text])).toEqual([["India chasing", "80.0%"], ["India batting first", "25.0%"], ["Australia batting first", "30.0%"], ["Australia chasing", "65.0%"]]);
      expect(findings(plan(side("India", order(rec(5, 15), rec(16, 4))), side("Australia", order(rec(13, 7), rec(6, 14)))), min, type)).toEqual([]);
    });

    it("does not count a side whose record is level as pointing anywhere", () => {
      expect(findings(plan(side("India", order(rec(50, 50), rec(52, 48))), side("Australia", order(rec(20, 80), rec(70, 30)))), min, type)).toEqual([]);
    });

    it("needs the team threshold of decided matches in all four records", () => {
      const thin = rec(0, 4, { noResult: 9 });
      expect(findings(plan(side("India", order(rec(5, 15), rec(16, 4))), side("Australia", order(thin, rec(13, 7)))), min, type)).toEqual([]);
    });

    it("says batting second in a Test, where nobody chases from the start", () => {
      const p = plan(side("India", order(rec(3, 17), rec(16, 4))), side("Australia", order(rec(5, 15), rec(13, 7))), { formatKey: "test-m" });
      expect(findings(p, min, type)[0]).toMatchObject({ label: "Bat first or second", title: "Bat second" });
    });
  });

  describe("all-time findings behind a quiet last two years", () => {
    const sla = (balls: number, runs: number, wickets: number) => [byType("sla", balls, runs, wickets), byType("rf", 6000, 5400, 120)];
    const bowlers = (name: string) => [{ playerId: name, name, slug: null, innings: 10, balls: 500, runsConceded: 400, wickets: 20, fiveWickets: 0 }];
    const own = (types: TeamTypeRow[], name: string) => side("India", { bowlingByType: types, topBowlers: bowlers(name) });
    const older = plan(own([byType("sla", 1000, 400, 20), byType("rf", 1000, 900, 30)], "Old"), side("Australia", { battingVsType: sla(1200, 800, 40) }), { period: "all", people: { Old: { bowlingType: "sla", weakness: {} } } });
    const now = (facing: TeamTypeRow[], bowled = [byType("sla", 300, 240, 8), byType("rf", 900, 800, 30)]) => plan(own(bowled, "New"), side("Australia", { battingVsType: facing }), { people: { New: { bowlingType: "sla", weakness: {} } } });

    it("names who bowls the type now, not who did", () => {
      expect(findings(older, min, type)[0].detail).toBe("50% of the balls India have bowled, led by Old");
      expect(findings(older, min, type, now(sla(200, 130, 6)))[0].detail).toBe("25% of the balls India have bowled in the last 2 years, led by New");
    });

    it("drops one that the last two years contradict, and keeps one they are too short to judge", () => {
      expect(findings(older, min, type, now(sla(200, 400, 6)))).toEqual([]);
      expect(findings(older, min, type, now(sla(200, 400, 4)))).toHaveLength(1);
      expect(findings(older, min, type, { ...now([]), opponent: { ...side("Australia"), figures: null } })).toHaveLength(1);
    });

    it("drops a type this team no longer bowls", () => {
      expect(findings(older, min, type, now(sla(200, 130, 6), [byType("rf", 900, 800, 30)]))).toEqual([]);
    });

    it("checks overs, batting order and grounds in the same way", () => {
      const weak = (runs: number) => side("Australia", bowling([phase("powerplay", "Powerplay (1-10)", 2400, runs, 60)]));
      const long = plan(side("India"), weak(2600), { period: "all" });
      expect(findings(long, min, type, plan(side("India"), weak(2400)))).toHaveLength(1);
      expect(findings(long, min, type, plan(side("India"), weak(1800)))).toEqual([]);
      const order = (a: Record5, b: Record5) => ({ batFirstChase: { battingFirst: a, chasing: b } });
      const chase = plan(side("India", order(rec(5, 15), rec(16, 4))), side("Australia", order(rec(6, 14), rec(13, 7))), { period: "all" });
      expect(findings(chase, min, type, plan(side("India", order(rec(8, 2), rec(5, 5))), side("Australia")))).toEqual([]);
      expect(findings(chase, min, type, plan(side("India", order(rec(3, 0), rec(0, 3))), side("Australia")))).toHaveLength(1);
      const spin = (r: Record5) => ({ groundAssist: { pace: rec(5, 5), spin: r, even: rec(5, 5) } });
      const turn = plan(side("India", spin(rec(14, 2))), side("Australia", spin(rec(3, 9))), { period: "all" });
      expect(findings(turn, min, type, plan(side("India", spin(rec(1, 5))), side("Australia", spin(rec(5, 1)))))).toEqual([]);
      expect(findings(turn, min, type, plan(side("India"), side("Australia")))).toHaveLength(1);
    });
  });

  it("finds the kind of ground where this team gains more than the opponent, and never an ordinary one", () => {
    const grounds = (pace: Record5, spin: Record5, even: Record5) => ({ groundAssist: { pace, spin, even } });
    const p = plan(side("India", grounds(rec(4, 6), rec(14, 2), rec(9, 0))), side("Australia", grounds(rec(5, 5), rec(3, 9), rec(0, 9))));
    expect(findings(p, min, type)).toMatchObject([{ kind: "ground", title: "Spin-friendly grounds", summary: "India have won more often there than overall, and Australia less often." }]);
  });

  it("shows at most three: with the bat, with the ball and for the match", () => {
    const team = side("India", { batFirstChase: { battingFirst: rec(4, 16), chasing: rec(16, 4) }, groundAssist: { pace: rec(5, 5), spin: rec(14, 2), even: rec(5, 5) } });
    const opp = side("Australia", {
      phases: { bowling: [phase("death", "Death (41-50)", 1500, 2600, 80)], batting: [phase("powerplay", "Powerplay (1-10)", 2400, 2000, 130)] },
      batFirstChase: { battingFirst: rec(6, 14), chasing: rec(14, 6) },
      groundAssist: { pace: rec(5, 5), spin: rec(3, 9), even: rec(5, 5) },
    });
    const found = findings(plan(team, opp), min, type);
    expect(found.map((f) => f.kind)).toHaveLength(3);
    expect(found.slice(0, 2).map((f) => f.kind)).toEqual(["score", "wickets"]);
    expect(["order", "ground"]).toContain(found[2].kind);
  });
});

describe("chart rows", () => {
  it("pairs one side's batting with the other's bowling and blanks a phase below the ball threshold", () => {
    const thin = side("Nepal", bowling([phase("powerplay", "Powerplay (1-10)", 600, 500, 12), phase("death", "Death (41-50)", 30, 60, 3)]));
    const rows = phasePairs(side("India"), thin, [{ key: "powerplay", label: "Powerplay (1-10)" }, { key: "death", label: "Death (41-50)" }], 60);
    expect(rows.map((r) => r.key)).toEqual(["powerplay", "death"]);
    expect(rows[0].bowl).toMatchObject({ runRate: 5, ballsPerWicket: 50 });
    expect(rows[1].bowl).toBeNull();
    expect(rows[1].bat).not.toBeNull();
  });

  it("puts how a side bats against a type beside how much of it the other bowls", () => {
    const bat = side("Australia", { battingVsType: [byType("sla", 600, 400, 20), byType("lb", 50, 60, 0), byType("rf", 1000, 900, 20)] });
    const bowl = side("India", { bowlingByType: [byType("sla", 300, 240, 8), byType("rf", 900, 800, 30)] });
    const b = typeBattle(bat, bowl, {}, 60, type)!;
    expect(b.rows.map((r) => [r.key, r.bat.average, r.bowl?.share])).toEqual([["rf", 45, 75], ["sla", 20, 25]]);
    expect(b.usual.average).toBe(34);
    expect(b.few).toEqual(["Leg break"]);
    expect(typeBattle(side("Australia"), bowl, {}, 60, type)).toBeNull();
  });

  it("leaves out situations neither side has played, and the newer ones when the build lacks them", () => {
    const at = (home: Record5) => ({ venueType: { home, away: rec(2, 3), neutral: rec(0, 0), unknown: rec(0, 0) } });
    expect(placeSituations(plan(side("India", at(rec(3, 1))), side("Australia", at(rec(0, 0))))).map((r) => r.key)).toEqual(["home", "away"]);
    expect(assistSituations(plan(side("India"), side("Australia")))).toEqual([]);
    expect(orderSituations(plan(side("India"), side("Australia"), { formatKey: "test-m" })).map((r) => r.label)).toEqual(["Batting first", "Batting second"]);
  });

  it("drops ground cards that only have ordinary grounds, and rows too thin for a win %", () => {
    const none = rec(0, 0);
    const p = plan(side("India", { groundAssist: { pace: none, spin: none, even: rec(5, 2) }, groundScoring: { high: rec(1, 2), par: rec(5, 2), low: none } }), side("Australia"));
    expect(assistSituations(p)).toEqual([]);
    expect(scoringSituations(p).map((r) => r.key)).toEqual(["high", "par"]);
    expect(readable(scoringSituations(p), 5)).toBe(true);
    expect(readable(scoringSituations(p).slice(0, 1), 5)).toBe(false);
  });

  it("calls figures within 5% of the usual one level", () => {
    expect(versusUsual(27.1, 27.5, true)).toBe(0);
    expect(versusUsual(18, 20, true)).toBe(-1);
    expect(versusUsual(45, 50, false)).toBe(1);
    expect(versusUsual(45, null, true)).toBe(0);
  });
});

describe("players", () => {
  const trait = (over: Partial<TraitRow>): TraitRow => ({
    kind: "weakness", rank: 1, discipline: "batting", dimension: "Bowling type", dimensionKey: "vs_type", subject: "Slow left-arm orthodox", subjectKey: "sla", metric: "average", metricLabel: "average",
    value: 20, baseline: 40, cohortMedian: 38, percentile: 4, balls: 300, confidence: "medium", higherIsBetter: true, text: "", ...over,
  });

  it("works out averages and strike rates from counts, with no figure where there is no dismissal or wicket", () => {
    expect(batterLines([{ playerId: "a", name: "A", slug: null, innings: 3, runs: 90, balls: 100, outs: 0, hundreds: 0, fifties: 1, highest: 60 }], 8)[0]).toMatchObject({ average: null, strikeRate: 90 });
    expect(bowlerLines([{ playerId: "b", name: "B", slug: null, innings: 3, balls: 120, runsConceded: 100, wickets: 4, fiveWickets: 0 }], 8, { b: { bowlingType: "lb", weakness: {} } }, type)[0]).toMatchObject({ average: 25, economy: 5, strikeRate: 30, type: "Leg break" });
  });

  it("matches a batter's weakness against a type to this team's bowlers of it", () => {
    const team = side("India", { topBowlers: [{ playerId: "j", name: "RA Jadeja", slug: null, innings: 10, balls: 500, runsConceded: 400, wickets: 20, fiveWickets: 0 }] });
    const opp = side("Australia", { topBatters: [{ playerId: "s", name: "SPD Smith", slug: "s", innings: 1, runs: 1, balls: 2, outs: 1, hundreds: 0, fifties: 0, highest: 1 }] });
    const people = { j: { bowlingType: "sla", weakness: {} }, s: { bowlingType: null, weakness: { batting: trait({}) } } };
    expect(weakSpots(plan(team, opp, { people }), 6).batters).toEqual([
      { id: "s", name: "SPD Smith", slug: "s", weakness: { situation: "Against slow left-arm orthodox bowling", measure: "Batting average", here: "20.0", usual: "40.0", change: -50, balls: 300, bowlers: ["RA Jadeja"] } },
    ]);
  });
});

describe("period", () => {
  it("names the window", () => {
    expect([windowLabel(24), windowLabel(12), windowLabel(18)]).toEqual(["Last 2 years", "Last 12 months", "Last 18 months"]);
  });

  it("says when the recent figures are missing or thin, and never for all time", () => {
    const p = plan(side("India"), { ...side("Kenya"), figures: null });
    expect(thinPeriod(p, 5, "ODIs")).toBe("Kenya played no ODIs in this period.");
    expect(thinPeriod(plan(side("Nepal", { record: rec(1, 2, { noResult: 3 }) }), side("India")), 5, "ODIs")).toBe("Nepal had only 3 matches with a result.");
    expect(thinPeriod(plan(side("England", { record: rec(0, 2) }), side("India", { record: rec(1, 0, { drawn: 2 }) })), 5, "Tests")).toBe("England had only 2 matches with a result and India only 3.");
    expect(thinPeriod(plan(side("India"), side("Australia")), 5, "ODIs")).toBeNull();
    expect(thinPeriod({ ...p, period: "all" }, 5, "ODIs")).toBeNull();
  });
});
