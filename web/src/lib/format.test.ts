import { describe, expect, it } from "vitest";
import { DASH, dateTimeUtc, decided, identityNote, planUnavailable, record, splitLabel, tossWinPcts, winPct } from "./format";

const r5 = (matches: number, won: number, lost: number, tied = 0, drawn = 0) => {
  const d = won + lost + tied + drawn;
  return { matches, won, lost, tied, drawn, noResult: matches - d, winPct: d ? (100 * won) / d : null };
};

describe("win percentages are gated on decided matches", () => {
  it("leaves no-results out of the decided count", () => {
    expect(decided(r5(5, 1, 0))).toBe(1);
    expect(decided(r5(6, 2, 1, 1, 1))).toBe(5);
  });

  it("hides 100% from 1 decided match out of 5 played (four no-results)", () => {
    const oneDecided = r5(5, 1, 0);
    expect(oneDecided.winPct).toBe(100);
    expect(winPct(oneDecided, 5)).toBe(DASH);
    expect(record(oneDecided, 5)).toBe("won 1 of 5");
  });

  it("shows the percentage from the threshold of decided matches", () => {
    const fiveDecided = r5(7, 3, 2);
    expect(winPct(fiveDecided, 5)).toBe("60.0%");
    expect(record(fiveDecided, 5)).toBe("won 3 of 5 completed matches (60.0%)");
    expect(winPct(r5(7, 3, 1), 5)).toBe(DASH);
  });

  it("gates toss win percentages on the decided matches behind each", () => {
    const toss = (won: number, lost: number, bat: ReturnType<typeof r5>, field: ReturnType<typeof r5>) => ({
      won, lost, winPctWonToss: 50, winPctLostToss: 40, decisions: { bat, field },
    });
    // 10 matches: won 6 tosses (decided 4 + 2 = 6), lost 4 (decided 10 - 6 - 0 = 4, below 5).
    const overall = r5(10, 5, 5);
    expect(tossWinPcts(toss(6, 4, r5(4, 2, 2), r5(2, 1, 1)), overall, 5)).toEqual({ won: "50.0%", lost: DASH });
    // Won-toss matches are mostly no-results: 6 tosses but only 2 decided.
    expect(tossWinPcts(toss(6, 4, r5(4, 1, 0), r5(2, 1, 0)), r5(10, 6, 2), 5).won).toBe(DASH);
    // Lost-toss decided count can't be derived when tosses don't cover every match.
    expect(tossWinPcts(toss(3, 2, r5(2, 1, 1), r5(1, 0, 1)), r5(20, 10, 10), 5).lost).toBe(DASH);
    expect(tossWinPcts(toss(3, 17, r5(2, 1, 1), r5(1, 0, 1)), r5(20, 10, 10), 5)).toEqual({ won: DASH, lost: "40.0%" });
  });
});

describe("planUnavailable", () => {
  const india = { label: "India Women", gender: "female", formats: { odi: {}, t20i: {} } };
  const australia = { label: "Australia Women", gender: "female", formats: { odi: {} } };
  const indiaMen = { label: "India", gender: "male", formats: { odi: {}, t20i: {} } };

  it("allows a pairing that both teams have records for", () => {
    expect(planUnavailable(india, australia, "odi")).toBeNull();
  });

  it("names the team without the requested format instead of falling back", () => {
    expect(planUnavailable(india, australia, "t20i")).toBe("No T20I data for this pairing: Australia Women has no T20I matches in the data.");
    expect(planUnavailable(australia, { ...australia, label: "England Women" }, "test")).toBe(
      "No Test data for this pairing: Australia Women and England Women have no Test matches in the data.",
    );
  });

  it("refuses mixed genders, the same team twice and unknown teams", () => {
    expect(planUnavailable(india, indiaMen, "odi")).toMatch(/same gender/);
    expect(planUnavailable(india, india, "odi")).toBe("Choose two different teams.");
    expect(planUnavailable(undefined, india, "odi")).toMatch(/not in the data/);
  });
});

describe("identityNote", () => {
  const note = (ambiguousNames: number, stylesSkippedAmbiguous: number) => identityNote({ ambiguousNames, stylesSkippedAmbiguous });

  it("says so when no name is shared", () => {
    expect(note(0, 0)).toBe("In this build, no name belongs to more than one person.");
  });

  it("words the shared names for 1 and many", () => {
    expect(note(1, 0)).toMatch(/^In this build, 1 name belongs to more than one person;/);
    expect(note(68, 0)).toMatch(/^In this build, 68 names belong to more than one person;/);
    expect(note(1234, 0)).toMatch(/^In this build, 1,234 names belong to more than one person;/);
  });

  it.each([1, 68])("words the players without a style for 0, 1 and many (%i shared)", (names) => {
    expect(note(names, 0)).toMatch(/; bowling styles are not matched by name for such players, though none of them is left without a style as a result\.$/);
    expect(note(names, 1)).toMatch(/ for 1 player with such a name, so that player appears without a style rather than with a guessed one\.$/);
    expect(note(names, 2)).toMatch(/ for 2 players with such names, so they appear without a style rather than with a guessed one\.$/);
  });

  it("reads correctly for the live counts: 68 shared names, 1 player without a style", () => {
    expect(note(68, 1)).toBe(
      "In this build, 68 names belong to more than one person; bowling styles are not matched by name for 1 player with such a name, so that player appears without a style rather than with a guessed one.",
    );
  });
});

describe("splitLabel", () => {
  it("names when a ball came: in the over, in the innings and after which ball", () => {
    const label = (dimension: string, subject: string) => splitLabel(dimension, subject, null, { bowlingTypes: {}, phases: [] });
    expect(label("ballInOver", "6")).toBe("Ball 6 of the over");
    expect(label("ballsFaced", "101+")).toBe("Balls 101+");
    expect(["first", "dot", "dots", "run", "boundary"].map((s) => label("ballBefore", s))).toEqual([
      "First ball faced",
      "After one or two balls without scoring",
      "After three or more balls without scoring",
      "After runs without a boundary",
      "After a boundary",
    ]);
  });
});

describe("dateTimeUtc", () => {
  it("gives the UTC day and time whatever zone the stamp is in", () => {
    expect(dateTimeUtc("2026-12-30T23:35:06.8+00:00")).toBe("30 Dec 2026, 23:35 UTC");
    expect(dateTimeUtc("2026-12-31T05:05:06+05:30")).toBe("30 Dec 2026, 23:35 UTC");
    expect(dateTimeUtc(null)).toBe(DASH);
  });
});
