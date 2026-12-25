import { describe, expect, it } from "vitest";
import type { TraitRow } from "@/lib/contract/db";
import { claimSituation, plainClaim } from "./claims";

// V Kohli, men's ODIs, 21 Dec 2026 build (the live player page).
const kohliDeathSR: TraitRow = {
  kind: "strength",
  rank: 1,
  discipline: "batting",
  dimension: "Match phase",
  dimensionKey: "phase",
  subject: "Death (41-50)",
  subjectKey: "death",
  metric: "strike_rate",
  metricLabel: "strike rate",
  value: 149.09,
  baseline: 94.73,
  cohortMedian: 104.01,
  percentile: 96.2,
  balls: 1104,
  confidence: "high",
  higherIsBetter: true,
  text: "Death (41-50): strike rate of 149.1, 54.4 above their strike rate of 94.7 on all balls faced (+57%) ...",
};

const kohliDeathAvg: TraitRow = {
  ...kohliDeathSR,
  kind: "weakness",
  dimensionKey: "phase_avg",
  metric: "average",
  metricLabel: "average",
  value: 35.02,
  baseline: 59.41,
  cohortMedian: 29.96,
  percentile: 0.4,
};

const bowler = (over: Partial<TraitRow>): TraitRow => ({
  ...kohliDeathSR,
  discipline: "bowling",
  higherIsBetter: false,
  ...over,
});

describe("plain-language claims", () => {
  it("writes a batting strength from the claim's own numbers", () => {
    expect(plainClaim(kohliDeathSR, "Kohli")).toBe(
      "At the death (overs 41-50), Kohli scores faster: 149.1 runs per 100 balls, against 94.7 overall. " +
        "That gain is bigger than 96% of comparable batters make here.",
    );
  });

  it("writes a batting weakness, never claiming more than the percentile", () => {
    expect(plainClaim(kohliDeathAvg, "Kohli")).toBe(
      "At the death (overs 41-50), Kohli gets out more cheaply: 35.0 runs per dismissal, against 59.4 overall. " +
        "That drop is bigger than 99% of comparable batters show here.",
    );
  });

  it("rounds the share down", () => {
    expect(plainClaim({ ...kohliDeathSR, percentile: 70.9 }, "Kohli")).toContain("bigger than 70% of");
    expect(plainClaim({ ...kohliDeathAvg, percentile: 29.5 }, "Kohli")).toContain("bigger than 70% of");
  });

  it("uses bowling words, where a lower figure is better", () => {
    const econ = bowler({ dimensionKey: "vs_hand_econ", subject: "Left-handed batters", subjectKey: "left", metric: "economy", value: 4.123, baseline: 5.1, percentile: 88 });
    expect(plainClaim(econ, "Bumrah")).toBe(
      "To left-handed batters, Bumrah gives away fewer runs: 4.12 runs per over, against 5.10 overall. " +
        "That gain is bigger than 88% of comparable bowlers make here.",
    );
    const sr = bowler({ kind: "weakness", dimensionKey: "phase_sr", subject: "Powerplay (1-6)", subjectKey: "powerplay", metric: "strike_rate", value: 40, baseline: 30, percentile: 12 });
    expect(plainClaim(sr, "Bumrah")).toBe(
      "In the powerplay (overs 1-6), Bumrah takes wickets less often: a wicket every 40.0 balls, against 30.0 overall. " +
        "That drop is bigger than 88% of comparable bowlers show here.",
    );
  });

  it("gives balls per dismissal one decimal, so a small gap still shows", () => {
    // JJ Bumrah, men's ODIs, same build: 12.83 against 14.33, 24th percentile.
    const entry = { ...kohliDeathAvg, dimensionKey: "entry", subject: "New at the crease (first 15 balls)", subjectKey: "new", metric: "balls_per_dismissal", value: 12.83, baseline: 14.33, percentile: 24 };
    expect(plainClaim(entry, "Bumrah")).toBe(
      "When new at the crease (first 15 balls), Bumrah gets out sooner: 12.8 balls per dismissal, against 14.3 overall. " +
        "That drop is bigger than 76% of comparable batters show here.",
    );
  });

  it("names every kind of situation in plain words", () => {
    const s = (dimensionKey: string, subject: string, subjectKey: string) => claimSituation({ dimensionKey, subject, subjectKey });
    expect(s("vs_type", "Slow left-arm orthodox", "sla")).toBe("Against slow left-arm orthodox bowling");
    expect(s("vs_family", "Spin", "spin")).toBe("Against spin");
    expect(s("phase", "Second new ball (81+)", "second_new")).toBe("With the second new ball (overs 81+)");
    expect(s("entry", "New at the crease (first 15 balls)", "new")).toBe("When new at the crease (first 15 balls)");
    expect(s("home", "Away from home", "away")).toBe("Away from home");
    expect(s("chase", "Batting first", "setting")).toBe("When batting first");
    expect(s("country", "Australia", "Australia")).toBe("In Australia");
    expect(s("opposition", "England", "England")).toBe("Against England");
    expect(s("something_new", "A label", "x")).toBe("A label");
  });

  it("leaves out the overall figure when there is none", () => {
    expect(plainClaim({ ...kohliDeathSR, baseline: null }, "Kohli")).toBe(
      "At the death (overs 41-50), Kohli scores faster: 149.1 runs per 100 balls. That gain is bigger than 96% of comparable batters make here.",
    );
  });

  it("keeps the stored sentence for a metric it doesn't know", () => {
    expect(plainClaim({ ...kohliDeathSR, metric: "dot_ball_pct" }, "Kohli")).toBe(kohliDeathSR.text);
  });
});
