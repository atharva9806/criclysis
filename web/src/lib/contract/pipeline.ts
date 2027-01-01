/**
 * Types for the pipeline's output files under data/out/ (schemaVersion 2).
 *
 * This is a contract shared by the pipeline (A), the importer and data layer
 * (B) and the replay engine (C). Change it only in a contract PR; see
 * docs/ARCHITECTURE.md §1 and §5.0.
 */

export type Gender = "male" | "female";
export type G = "m" | "w";
export type Fmt = "test" | "odi" | "t20i";
export type FormatKey = `${Fmt}-${G}`;
/** Cricsheet registry id (8 hex characters); equals players.source_id. */
export type PersonId = string;
/** `${slug(teamName)}-${G}`, e.g. "india-w". */
export type TeamId = string;
/** Cricsheet file stem, e.g. "1384439". */
export type MatchId = string;
/** Ground name before the first comma, with "|<city>" for ambiguous names. */
export type VenueKey = string;

export const FORMAT_KEYS: FormatKey[] = ["test-m", "odi-m", "t20i-m", "test-w", "odi-w", "t20i-w"];

export function formatKey(format: Fmt, gender: Gender): FormatKey {
  return `${format}-${gender === "female" ? "w" : "m"}`;
}

type Rec<T> = Record<string, T>;

// ---------------------------------------------------------------- manifest

export type Manifest = {
  schemaVersion: 2;
  buildId: string;
  generated: string;
  fingerprint: string;
  playerCount: number;
  matchCount: number;
  formats: Partial<
    Record<
      FormatKey,
      {
        formatKey: FormatKey;
        format: Fmt;
        gender: Gender;
        label: string;
        archive: string;
        innings_limit: number;
        balls_per_innings: number | null;
        white_ball: boolean;
        matches: number;
        deliveries: number;
        players: number;
        venues: number;
        bowlersMissingStyle: number;
        firstDate: string;
        lastDate: string;
      }
    >
  >;
  phases: Record<Fmt, { key: string; from: number; to: number; label: string }[]>;
  bowlingTypes: Record<
    string,
    { label: string; family: "pace" | "spin"; arm: string; swing?: string; turn?: string }
  >;
  thresholds: Thresholds;
  sources: Record<string, { name: string; base: string; licence: string; role: string; bulk: boolean }>;
  provenance: {
    sources: { id: string; used: boolean; note: string }[];
    enrichment: Record<string, number | boolean>;
    dataset: "live" | "demo";
    identity: { ambiguousNames: number; stylesSkippedAmbiguous: number };
  };
  quality?: Quality; // the fact check, absent from older builds
};

export type Thresholds = {
  minBallsSplit: number;
  minBallsClaim: number;
  minBallsCohort: number;
  minBallsBowledSplit: number;
  minBallsBowledClaim: number;
  minBallsBowledCohort: number;
  strengthPercentile: number;
  weaknessPercentile: number;
  teamMinMatches: number;
  venueMinInnings: number;
};

export type Fingerprint = {
  archives: Record<string, { files: number; sha256: string }>;
  combined: string;
};

// ----------------------------------------------------------------- players

export type BatSplit = {
  balls: number;
  runs: number;
  outs: number;
  fours: number;
  sixes: number;
  dots: number;
  innings: number;
  avg: number | null;
  sr: number;
  bpd: number | null;
  dotPct: number;
  bdryPct: number;
  bdryRunsPct: number;
};

export type BowlSplit = {
  balls: number;
  runs: number;
  wickets: number;
  dots: number;
  fours: number;
  sixes: number;
  innings: number;
  overs: number;
  econ: number;
  avg: number | null;
  sr: number | null;
  dotPct: number;
  bdryPct: number;
};

export type Claim = {
  id: string;
  kind: "strength" | "weakness";
  discipline: "batting" | "bowling";
  dimension: string;
  dimensionKey: string;
  subject: string;
  subjectKey: string;
  metric: string;
  metricLabel: string;
  value: number;
  baseline: number | null;
  cohortMedian: number;
  percentile: number;
  balls: number;
  sampleNote: string;
  confidence: "high" | "medium" | "low";
  text: string;
  higherIsBetter: boolean;
};

export type ProfileAxis = {
  label: string;
  value: number;
  percentile: number;
  discipline: "batting" | "bowling";
  balls: number;
};

export type BattingInnings = {
  m: MatchId;
  d: string;
  vs: string;
  g: string;
  c: string;
  r: number;
  b: number;
  f4: number;
  f6: number;
  out: boolean;
  pos: number;
  inn: number;
  chase: boolean;
  how: string;
  by: string;
  byId?: PersonId | "";
};

export type BowlingInnings = {
  m: MatchId;
  d: string;
  vs: string;
  g: string;
  c: string;
  b: number;
  r: number;
  w: number;
  md: number;
  /** The innings of the match, 1 to 4. */
  inn: number;
};

/** One innings of a batter against one bowler: [match id, innings, runs, balls, dots, fours, sixes, how the bowler got them out or ""]. */
export type Meeting = [matchId: string, inningsNo: number, runs: number, balls: number, dots: number, fours: number, sixes: number, out: string];
/** A bowler against one batter, added up: [innings, runs, balls, dots, fours, sixes, wickets]. */
export type BowledTo = [innings: number, runs: number, balls: number, dots: number, fours: number, sixes: number, wickets: number];

/** Everyone the player faced or bowled to in one format, by person id, most balls first. Meetings are oldest first. */
export type Duels = { faced: Record<PersonId, Meeting[]>; bowledTo: Record<PersonId, BowledTo> };

/** What the scorecards credit a player with in the field (pipeline/fielding.py). Nothing a substitute did is in it. */
export type Fielding = {
  /** Innings their side bowled in while they were in the XI. */
  innings: number;
  /** Caught and bowled included. */
  catches: number;
  caughtBowled: number;
  stumpings: number;
  /** Dismissals they are named in, alone or with others. */
  runOuts: number;
  /** Most catches and stumpings in one innings. */
  most: number;
  /** A wicketkeeper by listed role, or by a stumping when no role is listed. */
  keeper: boolean;
  /** Catches per innings (with stumpings for a keeper) among players who do the same job; null below the sample gate, and for those who did both jobs. */
  rank: { percentile: number; median: number; players: number } | null;
};

export type FormatPayload = {
  format: Fmt;
  formatLabel: string;
  formatKey?: FormatKey; // v2
  gender?: Gender; // v2
  matches?: number; // v2
  strengths: Claim[];
  weaknesses: Claim[];
  profile: Record<string, ProfileAxis>;
  duels?: Duels; // absent in builds from before the match-ups
  fielding?: Fielding; // absent in builds from before fielding
  batting?: {
    overall: BatSplit;
    milestones: {
      fifties: number;
      hundreds: number;
      oneFifties: number;
      doubleHundreds: number;
      notOuts: number;
      highest: number;
      highestNotOut: boolean;
    };
    byType: Rec<BatSplit>;
    byFamily: Rec<BatSplit>;
    byPhase: Rec<BatSplit>;
    /** Over of the innings: "1" to "20" in a T20I, "1-5" to "46-50" in an ODI, "1-10" to "71-80" and "81+" in a Test. Every ball is there. */
    byOver?: Rec<BatSplit>;
    byEntry: Rec<BatSplit>;
    byTypePhase: Rec<BatSplit>;
    byOpposition: Rec<BatSplit>;
    byCountry: Rec<BatSplit>;
    byVenue: Rec<BatSplit>;
    /** By GroundAssist and GroundScoring: how the grounds have played. Absent in builds from before ground ratings. */
    byGroundAssist?: Rec<BatSplit>;
    byGroundScoring?: Rec<BatSplit>;
    byHome: Rec<BatSplit>;
    byInningsNo: Rec<BatSplit>;
    byChase: Rec<BatSplit>;
    byPosition: Rec<BatSplit>;
    byYear: Rec<BatSplit>;
    dismissals: Rec<number>;
    dismissedByType: Rec<number>;
    /** The moments of an innings; only for a batter with 300 balls or more, and then every ball is in each. */
    byBallInOver?: Rec<BatSplit>; // "1" to "6"
    byBallsFaced?: Rec<BatSplit>; // "1-10", "11-20", "21-30", "31-50", "51-100", "101+"
    byBallBefore?: Rec<BatSplit>; // "first" | "dot" | "dots" (three or more in a row) | "run" | "boundary"
    dismissedHow?: Rec<number>; // "pace|caught", for dismissals while facing
    vsBowler: Record<string, BatSplit & { name?: string }>;
    innings: BattingInnings[];
  };
  bowling?: {
    overall: BowlSplit;
    milestones: {
      best: { wickets: number; runs: number } | null;
      fiveWickets: number;
      fourWickets: number;
    };
    byHand: Rec<BowlSplit>;
    /** "<hand>|<phase>", e.g. "left|new_ball". This and the next four are absent in builds from before ground ratings. */
    byHandPhase?: Rec<BowlSplit>;
    /** By BatOrder: the position of the batter facing. */
    byBatOrder?: Rec<BowlSplit>;
    byVenue?: Rec<BowlSplit>;
    byGroundAssist?: Rec<BowlSplit>;
    byGroundScoring?: Rec<BowlSplit>;
    byPhase: Rec<BowlSplit>;
    byOver?: Rec<BowlSplit>;
    byOpposition: Rec<BowlSplit>;
    byCountry: Rec<BowlSplit>;
    byHome: Rec<BowlSplit>;
    byInningsNo: Rec<BowlSplit>;
    byYear: Rec<BowlSplit>;
    wicketKinds: Rec<number>;
    /** How long the batter had been in, in the bands of byBallsFaced; only for a bowler with 300 balls or more, and then every ball is there. */
    byBatterIn?: Rec<BowlSplit>;
    wicketsHow?: Rec<number>; // "left|caught"
    vsBatter: Record<string, BowlSplit & { name?: string }>;
    innings: BowlingInnings[];
  };
};

/**
 * A freely licensed photo from Wikimedia Commons, found through Wikidata
 * (pipeline/photos.py). Only CC0, public domain, CC BY, CC BY-SA and GODL-India files;
 * the credit "Photo: {author}, {license}" must be shown with the image.
 */
export type PlayerPhoto = {
  /** A 480px-wide thumbnail: https://upload.wikimedia.org/... or https://thumb.wikimedia.org/wikipedia/commons/..., or commons.wikimedia.org /w/thumb.php or /wiki/Special:FilePath/...?width=480. */
  thumbUrl: string;
  /** The file's description page on commons.wikimedia.org. */
  pageUrl: string;
  /** Commons' Artist field as plain text; "Unknown author" when empty. */
  author: string;
  /** Commons' LicenseShortName, e.g. "CC BY-SA 4.0" or "Public domain". */
  license: string;
  /** null when Commons gives no licence page (public domain, usually). */
  licenseUrl: string | null;
  /** Width over height of the image; missing when Commons did not say. */
  ratio?: number | null;
};

/**
 * How the record on Wikipedia compares with ours for one format
 * (pipeline/records.py):
 * - `agrees`: as many matches, and every figure the same;
 * - `fuller`: more matches than ours and nothing lower, so it is shown as the career record;
 * - `only`: we keep no record of this format, so it is shown too;
 * - `mixed`: each has matches the other lacks, so the figures are the higher of the two: null
 *   where that is ours (see settle in pipeline/records.py);
 * - `behind`: fewer matches than ours, an article not yet updated;
 * - `differs`, `conflict`: the two disagree, and ours is shown;
 * - `unusable`: its own figures contradict each other.
 */
export type RecordStatus = "agrees" | "fuller" | "only" | "mixed" | "behind" | "differs" | "conflict" | "unusable";

/** One format's career figures from the infobox of a Wikipedia article; null where it gives none. */
export type RecordFigures = {
  status: RecordStatus;
  matches: number | null;
  runs: number | null;
  batAvg: number | null;
  /** Dismissals that runs and average allow, when only one number does. */
  outs: number | null;
  hundreds: number | null;
  fifties: number | null;
  highest: number | null;
  highestNotOut: boolean;
  balls: number | null;
  wickets: number | null;
  bowlAvg: number | null;
  fiveWickets: number | null;
  bestWickets: number | null;
  bestRuns: number | null;
  catches: number | null;
  stumpings: number | null;
  /** `differs`, `conflict` and `mixed`: which figures disagree. */
  differs?: string[];
  /** `mixed`: Wikipedia's own figure for each of them, and its matches. */
  theirs?: Record<string, number>;
  /** `unusable`: why. */
  reasons?: string[];
};

/** A player's career record on the English Wikipedia (CC BY-SA 4.0). */
export type CareerRecord = {
  source: "wikipedia";
  title: string;
  url: string;
  revision: number;
  /** The day it was read. */
  checked: string;
  /** The date the article gives for its figures, when it gives one. */
  asOf: string | null;
  formats: Partial<Record<Fmt, RecordFigures>>;
};

/** The article a biodata block was read from (CC BY-SA 4.0). */
export type BioSource = { title: string; url: string; revision: number; checked: string };
/** `against` is "" when the article's opponent cannot be right. */
type Appearance = { date: string; against: string };

/** Who a player is, from their English Wikipedia article; awards are Wikidata's. Only what it says and our matches do not contradict. */
export type PlayerBio = {
  source: BioSource;
  fullName?: string;
  born?: string;
  birthPlace?: string;
  died?: string;
  heightCm?: number;
  nicknames?: string[];
  role?: string;
  batting?: string;
  bowling?: string;
  /** "2008–present". */
  span?: string;
  debuts?: Partial<Record<Fmt, Appearance & { cap?: number }>>;
  last?: Partial<Record<Fmt, Appearance>>;
  clubs?: { name: string; years: string }[];
  awards?: { name: string; years: number[] }[];
};

export type Tournament = "World Cup" | "T20 World Cup" | "World Test Championship";

/** Who a national side is and its best at the world tournaments, from its article; titles are checked against our finals. */
export type TeamBio = {
  source: BioSource;
  nicknames?: string[];
  association?: string;
  coach?: string;
  /** `all` when the article names one captain for every format. */
  captains?: Partial<Record<Fmt | "all", string>>;
  iccStatus?: string;
  iccSince?: number;
  testSince?: number;
  /** `years` are the titles when `result` is "won", the lost finals when it is "final"; no `entries` when the article's count is behind our matches. */
  tournaments?: Partial<Record<Tournament, { entries?: number; best: string; result?: "won" | "final"; years?: number[] }>>;
};

/** One of the checks of a finished build (pipeline/audit.py). */
export type QualityCheck = {
  key: string;
  label: string;
  /** `arithmetic` must never fail; `source` checks may find a few slips in Cricsheet's own files. */
  kind: "arithmetic" | "source" | "records";
  checked: number;
  failed: number;
  examples: { detail: string; slug?: string; name?: string; format?: Fmt; match?: MatchId; date?: string; team?: TeamId }[];
};

/** Official matches between the first and last we hold, from Cricsheet's match numbers. */
export type QualityCoverage = {
  held: number;
  official: number;
  firstNumber: number;
  lastNumber: number;
  firstDate: string;
  lastDate: string;
  unnumbered: number;
};

export type RecordDisagreement = {
  slug: string;
  name: string;
  gender: Gender;
  format: Fmt;
  status: "differs" | "conflict" | "mixed";
  url: string;
  /** Figure -> [ours, Wikipedia's]. */
  figures: Record<string, [number, number]>;
  matches: [number, number];
};

/** The fact check of a build. Every part is optional: older builds have none. */
export type Quality = {
  checkedAt?: string;
  checks?: QualityCheck[];
  coverage?: Partial<Record<FormatKey, QualityCoverage>>;
  records?: {
    players: number;
    formats: Partial<Record<Fmt, Partial<Record<RecordStatus, number>>>>;
    disagreements: RecordDisagreement[];
  };
};

export type PlayerFile = {
  id: PersonId;
  slug: string;
  /** The name to show ("Joe Root"). */
  name: string;
  /** The name on Cricsheet's scorecards ("JE Root"); absent in builds from before the two were told apart. */
  scorecardName?: string;
  gender?: Gender; // v2; v1 files are men's only
  meta: {
    bowlingType: string;
    battingHand: string;
    role: string;
    country: string;
    cricinfoId: string;
    fullName: string;
    born: string;
    teams: string[];
    teamIds?: TeamId[];
    debut: string;
    lastPlayed: string;
    gender?: Gender;
    photo?: PlayerPhoto; // optional enrichment, absent when there is none
  };
  formats: Partial<Record<Fmt, FormatPayload>>;
  record?: CareerRecord; // optional, absent when none was found
  bio?: PlayerBio; // the same
};

export type PlayersIndexRow = {
  id: PersonId;
  slug: string;
  name: string;
  scorecardName?: string;
  fullName: string;
  gender?: Gender;
  teams: string[];
  teamIds?: TeamId[];
  country: string;
  role: string;
  battingHand: string;
  bowlingType: string;
  bowlingLabel: string;
  born: string;
  debut: string;
  lastPlayed: string;
  cricinfoId: string;
  sampleBalls?: number;
  photo?: PlayerPhoto; // the same object as the player file's meta.photo
  formats: Partial<
    Record<
      Fmt,
      {
        matches?: number;
        bat?: {
          inns: number;
          runs: number;
          balls: number;
          avg: number | null;
          sr: number;
          hs: number;
          "100s": number;
          "50s": number;
        };
        bowl?: {
          inns: number;
          wkts: number;
          balls: number;
          runs: number;
          avg: number | null;
          econ: number;
          sr: number | null;
          "5w": number;
        };
        strengths: number;
        weaknesses: number;
      }
    >
  >;
};

export type PlayersIndex = { players: PlayersIndexRow[] };

// ------------------------------------------------------- cohorts and venues

export type CohortMetric =
  | "batting.average"
  | "batting.strike_rate"
  | "batting.dot_pct"
  | "batting.boundary_pct"
  | "batting.balls_per_dismissal"
  | "bowling.average"
  | "bowling.economy"
  | "bowling.strike_rate"
  | "bowling.dot_pct";

export type Cohorts = Partial<
  Record<FormatKey, Partial<Record<CohortMetric, { n: number; p10: number; p25: number; p50: number; p75: number; p90: number }>>>
>;

/** Which bowling has done better at a ground than it usually does in the format. */
export type GroundAssist = "pace" | "spin" | "even";
/** How freely runs have come at a ground, against what the same teams usually make in the same years. */
export type GroundScoring = "high" | "par" | "low";
/** Position of the batter facing: 1-3, 4-7, 8-11. */
export type BatOrder = "top" | "middle" | "tail";

/**
 * How a ground has played in one formatKey, worked out from the balls bowled
 * there. Cricsheet records nothing about pitches, so this is a rating of
 * results, not a pitch report. A label and its index are null together: below
 * the sample gate, or where ratings did not hold up in testing (women's Tests
 * and ODIs; assist in women's T20Is; scoring in men's Tests). ARCHITECTURE.md §1.10.
 */
export type GroundRating = {
  pace: { balls: number; runs: number; wickets: number };
  spin: { balls: number; runs: number; wickets: number };
  assist: GroundAssist | null;
  scoring: GroundScoring | null;
  /** Shrunk ratios to the norm behind the labels; 1 = the norm. assistIndex above 1 favours spin, scoringIndex above 1 means more runs. */
  assistIndex: number | null;
  scoringIndex: number | null;
};

export type Venues = {
  venues: Record<
    VenueKey,
    {
      key: VenueKey;
      name: string;
      city: string;
      country: string;
      formats: Partial<
        Record<
          FormatKey,
          {
            matches: number;
            runsPerOver: number;
            ballsPerWicket: number | null;
            firstInnings: { n: number; avg: number | null };
            ground?: GroundRating;
          }
        >
      >;
    }
  >;
};

// ----------------------------------------------------------------- matches

export type MatchResult = {
  type: "win" | "tie" | "draw" | "noResult";
  winner: string | null;
  winnerId: TeamId | null;
  by: { runs?: number; wickets?: number; innings?: number };
  method: string | null;
  eliminator: string | null;
  text: string;
};

export type MatchInnings = {
  team: string;
  teamId: TeamId;
  runs: number;
  wickets: number;
  balls: number;
  overs: string;
  declared: boolean;
  target: { runs: number; overs: number | null } | null;
  penaltyRuns: number;
};

export type Match = {
  id: MatchId;
  gender: Gender;
  format: Fmt;
  formatKey: FormatKey;
  matchTypeNumber: number | null;
  startDate: string;
  endDate: string;
  season: string;
  event: { name: string | null; stage: string | null; matchNumber: number | null; group: string | null };
  venue: string;
  venueKey: VenueKey;
  city: string | null;
  country: string | null;
  teams: [{ id: TeamId; name: string }, { id: TeamId; name: string }];
  toss: { winner: string | null; decision: "bat" | "field" | null };
  result: MatchResult;
  playerOfMatch: { id: PersonId | null; name: string }[];
  scheduledOvers: number | null;
  innings: MatchInnings[];
  missing: string[];
  hasReplay: boolean;
  featuredRank: number | null;
};

export type MatchesFile = { schemaVersion: 2; matches: Match[] };

// ------------------------------------------------------------------- teams

export type Record5 = {
  matches: number;
  won: number;
  lost: number;
  tied: number;
  drawn: number;
  noResult: number;
  winPct: number | null;
};

export type PhaseRow = {
  phase: string;
  label: string;
  innings: number;
  balls: number;
  runs: number;
  wickets: number;
  dots: number;
  fours: number;
  sixes: number;
};

/** A team's batting against, or bowling with, one bowling type (a key of manifest.bowlingTypes). */
export type TeamTypeRow = { type: string; innings: number; balls: number; runs: number; wickets: number; dots: number; fours: number; sixes: number };

/** The sections that also exist for recent matches only (TeamFormat.recent). */
export type TeamSections = Pick<TeamFormat, "headToHead" | "venueType" | "batFirstChase" | "toss" | "phases" | "topBatters" | "topBowlers"> & {
  /** Balls by bowlers whose type is known; runs are the batter's (batting) or the bowler's (bowling), wickets are credited to the bowler. */
  battingVsType: TeamTypeRow[];
  bowlingByType: TeamTypeRow[];
  groundAssist: Record<GroundAssist, Record5>;
  groundScoring: Record<GroundScoring, Record5>;
  /** Completed first innings: this team's own when batting first, and what it conceded when bowling first. */
  firstInnings: { scored: { n: number; avg: number | null }; conceded: { n: number; avg: number | null } };
};

/** The team's last `months` months, counted back from the newest match in the whole dataset. */
export type TeamRecent = TeamSections & { months: number; from: string; to: string; record: Record5 };

export type TeamFormat = {
  formatKey: FormatKey;
  span: { first: string; last: string };
  record: Record5;
  byYear: Array<{ year: string } & Record5>;
  headToHead: Array<{ opponentId: TeamId; opponent: string; lastMatchId: MatchId; lastDate: string } & Record5>;
  venueType: { home: Record5; away: Record5; neutral: Record5; unknown: Record5 };
  batFirstChase: { battingFirst: Record5; chasing: Record5 };
  toss: {
    won: number;
    lost: number;
    winPctWonToss: number | null;
    winPctLostToss: number | null;
    decisions: { bat: Record5; field: Record5 };
  };
  venues: Array<{
    venueKey: VenueKey;
    name: string;
    city: string;
    country: string;
    firstInnings: { n: number; avg: number | null };
    teamFirstInnings: { n: number; avg: number | null };
    record: Record5;
  }>;
  phases: { batting: PhaseRow[]; bowling: PhaseRow[] };
  topBatters: Array<{
    playerId: PersonId;
    name: string;
    slug: string | null;
    innings: number;
    runs: number;
    balls: number;
    outs: number;
    hundreds: number;
    fifties: number;
    highest: number;
  }>;
  topBowlers: Array<{
    playerId: PersonId;
    name: string;
    slug: string | null;
    innings: number;
    balls: number;
    runsConceded: number;
    wickets: number;
    fiveWickets: number;
  }>;
  recentMatchIds: MatchId[];
  /** All-time figures for the sections added with `recent`. Absent in builds from before it. */
  battingVsType?: TeamTypeRow[];
  bowlingByType?: TeamTypeRow[];
  groundAssist?: Record<GroundAssist, Record5>;
  groundScoring?: Record<GroundScoring, Record5>;
  firstInnings?: TeamSections["firstInnings"];
  /** null when the team has not played in the window. */
  recent?: TeamRecent | null;
};

/** team_summaries.detail: a TeamFormat without record and span. */
export type TeamFormatDetail = Omit<TeamFormat, "record" | "span">;

export type TeamsIndex = {
  schemaVersion: 2;
  teams: Array<{
    id: TeamId;
    name: string;
    gender: Gender;
    label: string;
    formats: Partial<Record<Fmt, Record5 & { first: string; last: string }>>;
  }>;
};

export type TeamFile = {
  schemaVersion: 2;
  id: TeamId;
  name: string;
  gender: Gender;
  label: string;
  formats: Partial<Record<Fmt, TeamFormat>>;
  bio?: TeamBio;
};

// ---------------------------------------------------------- win probability

export type ScoreSummary = {
  states: number;
  brier: number;
  baselineBrier: number;
  skill: number;
  logLoss: number;
  calibration: { bin: string; states: number; predicted: number | null; observed: number | null }[];
};

export type GoldenState = {
  ballsLeft: number;
  wickets: number;
  runs: number;
  need: number;
  chase: number;
  battingFirst: number;
  projected: [number, number, number];
};

export type WinModelJson = {
  /** v2; v1 files carry only `format` and are men's. */
  formatKey?: FormatKey;
  gender?: Gender;
  format: "odi" | "t20i";
  maxBalls: number;
  theta: number[];
  features: string[];
  resources: number[][];
  dispersion: number[];
  resourceParams: { z: number; b: number }[];
  firstInningsWin: number[];
  par: number;
  matches: number;
  halfLifeYears: number | null;
  validation: {
    trainMatches: number;
    testMatches: number;
    halfLifeSelection?: object[];
    firstInnings: ScoreSummary;
    chase: ScoreSummary;
  };
  venues: Record<VenueKey, { matches: number; averageFirstInnings: number; par: number }>;
  golden: GoldenState[];
};

/** v2 is keyed by FormatKey; v1 (fixtures/data-out-v1) is keyed by "odi" | "t20i". */
export type WinProbFile = {
  schemaVersion?: 2;
  generatedFrom: string;
  holdoutFrom: string;
  formats: Partial<Record<string, WinModelJson>>;
};

// ----------------------------------------------------------------- replays

/** Cricsheet's extras keys, in the order that picks a ball's `extraType`. */
export const EXTRA_KINDS = ["wides", "noballs", "byes", "legbyes", "penalty"] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];
export type ExtraType = ExtraKind | null;
/** Ball [9]: the delivery's Cricsheet `extras` object, kinds in EXTRA_KINDS order. */
export type ExtrasByKind = Partial<Record<ExtraKind, number>>;
/** An item of ball [10]: a wicket after the first one on the delivery. */
export type MoreWicket = [kind: string, playerOut: number | null];

/**
 * [over, batter, bowler, nonStriker, runsBat, extras, extraType, wicketKind, playerOut,
 *  extrasByKind?, moreWickets?] (docs/ARCHITECTURE.md §1.9).
 *
 * The first nine have always meant the same: `extras` is every extra run on
 * the ball, `extraType` the first kind present (a wide or no-ball always wins,
 * so it decides legality), and the wicket is the first one. The last two are
 * written only when needed, so most balls are nine long and old replays load
 * unchanged:
 * - [9] the extras by kind when there are two kinds, any penalty, or a value
 *   other than `extras`, e.g. `{ noballs: 1, byes: 4 }`; null if only [10] is needed;
 * - [10] every wicket after the first, e.g. `[["timed out", 9]]`; null if only [11] is needed;
 * - [11] 1 when four or six runs off the bat were run, or came with overthrows.
 * Read them with ballExtras and ballWickets rather than by position.
 */
export type Ball = [
  over: number,
  batter: number,
  bowler: number,
  nonStriker: number,
  runsBat: number,
  extras: number,
  extraType: ExtraType,
  wicketKind: string | null,
  playerOut: number | null,
  extrasByKind?: ExtrasByKind | null,
  moreWickets?: MoreWicket[] | null,
  /** 1 when four or six runs off the bat were not a boundary. */
  allRun?: 1,
];

/** Runs of each extra kind on one ball. */
export type BallExtras = Record<ExtraKind, number>;
export type BallWicket = { kind: string; playerOut: number | null };

/** Extras by kind for any ball: a nine-element ball has one kind carrying all of [5]. */
export function ballExtras(b: Ball): BallExtras {
  const out: BallExtras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, penalty: 0 };
  const byKind = b[9];
  if (byKind != null) {
    for (const k of EXTRA_KINDS) out[k] += byKind[k] ?? 0;
  } else if (b[6]) {
    out[b[6]] += b[5];
  }
  return out;
}

/** Every wicket on a ball, in Cricsheet's order (retirements included). */
export function ballWickets(b: Ball): BallWicket[] {
  const out: BallWicket[] = b[7] ? [{ kind: b[7], playerOut: b[8] }] : [];
  for (const [kind, playerOut] of b[10] ?? []) out.push({ kind, playerOut });
  return out;
}

const isInt = (x: unknown): x is number => Number.isInteger(x);
const isIndex = (x: unknown) => x === null || isInt(x);

/** Whether a value is a well-formed Ball, nine to twelve elements long. */
export function isBall(x: unknown): x is Ball {
  if (!Array.isArray(x) || x.length < 9 || x.length > 12) return false;
  if (![0, 1, 2, 3, 4, 5].every((i) => isInt(x[i]))) return false;
  if (x[6] !== null && !(EXTRA_KINDS as readonly unknown[]).includes(x[6])) return false;
  if (x[7] !== null && typeof x[7] !== "string") return false;
  if (!isIndex(x[8])) return false;
  const byKind: unknown = x[9];
  if (byKind != null) {
    if (typeof byKind !== "object" || Array.isArray(byKind)) return false;
    for (const [k, v] of Object.entries(byKind)) {
      if (!(EXTRA_KINDS as readonly string[]).includes(k) || !isInt(v)) return false;
    }
  }
  if (x.length === 12 && (x[11] !== 1 || (x[4] !== 4 && x[4] !== 6))) return false;
  if (x.length === 11 || (x.length === 12 && x[10] !== null)) {
    const more: unknown = x[10];
    if (!Array.isArray(more) || !more.every((w) => Array.isArray(w) && w.length === 2 && typeof w[0] === "string" && isIndex(w[1]))) return false;
  }
  return true;
}

export type Replay = {
  schemaVersion?: 2;
  id: MatchId;
  format: Fmt;
  formatKey?: FormatKey;
  gender?: Gender;
  title: string;
  event: string;
  stage: string;
  date: string;
  venue: string;
  venueKey?: VenueKey;
  city: string;
  teams: string[];
  toss: { winner?: string; decision?: string };
  result: string;
  winner: string | null;
  scheduledOvers?: number | null;
  method?: string | null;
  people: Array<{ id: PersonId; name: string; team: string; bt?: string; bh?: "right" | "left" }>;
  innings: Array<{
    team: string;
    target: number | null;
    targetOvers?: number | null;
    penaltyRuns?: { pre: number; post: number };
    balls: Ball[];
  }>;
  credit: string;
};

export type ReplayIndexRow = {
  id: MatchId;
  format: Fmt;
  formatKey?: FormatKey;
  gender?: Gender;
  title: string;
  event: string;
  stage: string;
  date: string;
  venue: string;
  result: string;
};
