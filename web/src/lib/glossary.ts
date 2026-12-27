/** One-line meanings of the cricket terms used on the site, shown by <Term>. */
export const GLOSSARY = {
  battingAverage: { term: "Batting average", meaning: "Runs scored per dismissal. Higher is better." },
  strikeRate: { term: "Strike rate", meaning: "Batting: runs scored per 100 balls faced. Higher means faster scoring." },
  ballsPerDismissal: { term: "Balls per dismissal", meaning: "How many balls a batter faces, on average, before getting out." },
  bowlingAverage: { term: "Bowling average", meaning: "Runs conceded per wicket taken. Lower is better." },
  economy: { term: "Economy rate", meaning: "Runs a bowler concedes per over. Lower is better." },
  bowlingStrikeRate: { term: "Bowling strike rate", meaning: "Balls bowled per wicket taken. Lower means wickets come more often." },
  dotBallPct: { term: "Dot-ball %", meaning: "The share of balls that no run is scored from." },
  boundaryPct: { term: "Boundary %", meaning: "The share of balls hit for four or six." },
  runRate: { term: "Run rate", meaning: "Runs a team scores per over." },
  ballsPerWicket: { term: "Balls per wicket", meaning: "Balls bowled, on average, between wickets. High is good for the side batting, low for the side bowling." },
  winPct: { term: "Win %", meaning: "Matches won as a share of those won, lost, tied or drawn. Matches with no result are left out." },
  firstInningsScore: { term: "First-innings score", meaning: "The average total of the side that bats first, over completed first innings." },
  neutralGround: { term: "Neutral ground", meaning: "A ground in neither side's own country." },
  notOut: { term: "Not out", meaning: "An innings that ends without the batter being dismissed." },
  bestFigures: { term: "Best figures", meaning: "The most wickets in an innings, for the fewest runs: 5/27 is five wickets for 27 runs." },
  fiveWickets: { term: "Five-wicket haul", meaning: "Five or more wickets in one innings." },
  maiden: { term: "Maiden", meaning: "An over in which the bowler concedes no runs." },
  powerplay: { term: "Powerplay", meaning: "The opening overs, when only two fielders may stand outside the inner circle: 1-10 in an ODI, 1-6 in a T20I." },
  middleOvers: { term: "Middle overs", meaning: "Between the powerplay and the death: overs 11-40 in an ODI, 7-15 in a T20I." },
  deathOvers: { term: "Death overs", meaning: "The last overs of an innings, when batters attack most: 41-50 in an ODI, 16-20 in a T20I." },
  newBall: { term: "New ball", meaning: "The first 20 overs of a Test innings, when the ball is hard and moves most for fast bowlers." },
  oldBall: { term: "Old ball", meaning: "Overs 21-80 of a Test innings, when the ball is worn and spin usually has a bigger part." },
  secondNewBall: { term: "Second new ball", meaning: "From over 81 of a Test innings, when the bowling side may take a new ball." },
  pace: { term: "Pace", meaning: "Fast, fast-medium and medium bowling." },
  spin: { term: "Spin", meaning: "Slow bowling that turns off the pitch." },
  offBreak: { term: "Off break", meaning: "Right-arm finger spin. It turns into a right-handed batter." },
  legBreak: { term: "Leg break", meaning: "Right-arm wrist spin. It turns away from a right-handed batter." },
  leftArmOrthodox: { term: "Slow left-arm orthodox", meaning: "Left-arm finger spin. It turns away from a right-handed batter." },
  leftArmWristSpin: { term: "Left-arm wrist spin", meaning: "It turns into a right-handed batter." },
  topOrder: { term: "Top order", meaning: "Batters at numbers 1 to 3." },
  middleOrder: { term: "Middle order", meaning: "Batters at numbers 4 to 7." },
  lowerOrder: { term: "Lower order", meaning: "Batters at numbers 8 to 11, mostly bowlers." },
  paceFriendly: { term: "Pace-friendly ground", meaning: "Pace has done better there, against spin, than is usual in the format. Worked out from results, not from a pitch report." },
  spinFriendly: { term: "Spin-friendly ground", meaning: "Spin has done better there, against pace, than is usual in the format. Worked out from results, not from a pitch report." },
  highScoring: { term: "High-scoring ground", meaning: "Runs have come more easily there than is usual in the format." },
  lowScoring: { term: "Low-scoring ground", meaning: "Runs have been harder to get there than is usual in the format." },
  toss: { term: "Toss", meaning: "The captain who wins the coin toss chooses to bat or field first." },
  chasing: { term: "Chasing", meaning: "Batting second, with a target to reach." },
  faceToFace: { term: "Face to face", meaning: "One batter against one bowler: only the balls that bowler bowled to that batter. Runs are off the bat, and run-outs are not counted." },
  ballFaced: { term: "Ball faced", meaning: "Any ball bowled to the batter except a wide. A no-ball counts." },
  expectedDismissals: { term: "Expected dismissals", meaning: "How often the bowler should have got the batter out for the runs scored, going by both players' records in the format." },
  percentile: { term: "Percentile", meaning: "Where a player ranks among comparable players, from 0 to 100. 50 is the middle, and higher is always better." },
} as const satisfies Record<string, { term: string; meaning: string }>;

export type TermKey = keyof typeof GLOSSARY;

/** The glossary entry for a batting or bowling metric of a split or claim. */
export function metricTerm(discipline: "batting" | "bowling", metric: string): TermKey | null {
  const bat: Record<string, TermKey> = { average: "battingAverage", strike_rate: "strikeRate", balls_per_dismissal: "ballsPerDismissal" };
  const bowl: Record<string, TermKey> = { average: "bowlingAverage", strike_rate: "bowlingStrikeRate", economy: "economy" };
  return (discipline === "batting" ? bat : bowl)[metric] ?? null;
}
