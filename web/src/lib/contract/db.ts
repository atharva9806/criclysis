/**
 * Row shapes returned by the server data layer (web/src/lib/data/*.ts).
 *
 * Contract between B (data layer) and C/E (pages and components); see
 * docs/ARCHITECTURE.md §4.3. B may add fields; renaming or removing one is
 * a contract change.
 */
import type {
  BowledTo,
  CareerRecord,
  Cohorts,
  Fmt,
  FormatKey,
  Gender,
  GroundAssist,
  GroundScoring,
  Manifest,
  MatchInnings,
  MatchResult,
  PersonId,
  PlayerBio,
  PlayerPhoto,
  Quality,
  Record5,
  TeamBio,
  TeamFormat,
  TeamFormatDetail,
  TeamId,
  TeamSections,
  Thresholds,
  VenueKey,
  WinModelJson,
} from "./pipeline";

export type MatchRow = {
  id: string;
  gender: Gender;
  format: Fmt;
  formatKey: FormatKey;
  startDate: string;
  endDate: string;
  season: string;
  eventName: string | null;
  eventStage: string | null;
  eventMatchNumber: number | null;
  /** Added by B: event.group, info.match_type_number and info.missing (§1.6). */
  eventGroup: string | null;
  matchTypeNumber: number | null;
  missing: string[];
  venue: string;
  venueKey: VenueKey;
  city: string | null;
  country: string | null;
  team1Id: TeamId;
  team1: string;
  team2Id: TeamId;
  team2: string;
  tossWinner: string | null;
  tossDecision: "bat" | "field" | null;
  result: MatchResult;
  playerOfMatch: { id: PersonId | null; name: string }[];
  innings: MatchInnings[];
  scheduledOvers: number | null;
  hasReplay: boolean;
  featuredRank: number | null;
};

export type TraitRow = {
  kind: "strength" | "weakness";
  rank: number;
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
  confidence: "high" | "medium" | "low";
  higherIsBetter: boolean;
  text: string;
};

/** A split with derived rates computed by lib/metrics.ts (not stored). */
export type SplitRow = {
  discipline: "batting" | "bowling";
  dimension: string;
  subject: string;
  label: string | null;
  balls: number;
  runs: number;
  outs: number | null;
  wickets: number | null;
  dots: number;
  fours: number;
  sixes: number;
  innings: number | null;
  average: number | null;
  strikeRate: number | null;
  economy: number | null;
  dotPct: number | null;
  boundaryPct: number | null;
};

export type DatasetMeta = {
  buildId: string;
  generatedAt: string;
  importedAt: string | null;
  schemaVersion: number;
  formats: Record<
    string,
    {
      matches: number;
      players: number;
      firstDate: string;
      lastDate: string;
      label: string;
      /** Added by B. */
      formatKey: FormatKey;
      format: Fmt;
      gender: Gender;
      deliveries: number;
    }
  >;
  thresholds: Thresholds;
  /** Added by B: the latest match date in the dataset ("data as of"). */
  dataAsOf: string;
  /** Added by B: Cricsheet source fingerprint of the build, when the pipeline wrote one. */
  fingerprint: string | null;
  phases: Manifest["phases"];
  bowlingTypes: Manifest["bowlingTypes"];
  sources: Manifest["sources"];
  provenance: Manifest["provenance"];
  cohorts: Cohorts | null;
  /** The fact check of this build; null for builds made before there was one. */
  quality: Quality | null;
};

export type ReplayContext = {
  formatKey: FormatKey;
  model: WinModelJson | null;
  datasetAsOf: string;
  thresholds: { minBallsSplit: number; minBallsBowledSplit: number };
  people: Array<{
    id: PersonId;
    name: string;
    team: string;
    player: { slug: string; bowlingType: string | null; battingHand: string | null } | null;
    traits: { strengths: TraitRow[]; weaknesses: TraitRow[] };
    batting: { vsType: SplitRow[]; vsTypePhase: SplitRow[]; vsBowler: SplitRow[] };
  }>;
};

// --------------------------------------------------------------- players (B2)

export type PlayerSort = "runs" | "wickets" | "batAvg" | "batSr" | "bowlAvg" | "econ" | "catches" | "stumpings" | "dismissals" | "name";
export type RoleFilter = "batter" | "bowler" | "allrounder" | "wicketkeeper";

/** One row of /players: career_stats for one formatKey, or summed over the filtered formatKeys. */
export type PlayerListRow = {
  slug: string;
  name: string;
  gender: Gender;
  country: string | null;
  /** The main side over these formats first (lib/teams/order.ts). */
  teams: string[];
  role: string | null;
  lastPlayed: string | null;
  photo: PlayerPhoto | null;
  formatKeys: FormatKey[];
  /** null when any summed format lacks the XI count (v1 data). */
  matches: number | null;
  batInnings: number | null;
  runs: number | null;
  balls: number | null;
  highest: number | null;
  hundreds: number | null;
  fifties: number | null;
  batAvg: number | null;
  batSr: number | null;
  wickets: number | null;
  bowlBalls: number | null;
  bowlAvg: number | null;
  econ: number | null;
  /** Null until a refresh has stored fielding. `dismissals` are catches and stumpings. */
  catches: number | null;
  stumpings: number | null;
  dismissals: number | null;
  /** Innings in the field in our matches, and catches and stumpings in one of them on average. */
  fieldInnings: number | null;
  dismissalsPerInnings: number | null;
  /** Some of it is the fuller record from Wikipedia; innings, balls and strike rate then cover only our matches. */
  fullRecord: boolean;
};

export type LeaderRow = {
  slug: string;
  name: string;
  country: string | null;
  value: number;
  matches: number | null;
  /** Innings and balls behind the value; null when it comes from the fuller record, which does not give them. */
  innings: number | null;
  balls: number | null;
};

export type PlayerHeader = {
  slug: string;
  sourceId: PersonId;
  /** The name to show ("Joe Root"). */
  name: string;
  /** The name on Cricsheet's scorecards ("JE Root"), which shortName (lib/names.ts) takes the surname from. */
  scorecardName: string;
  fullName: string | null;
  gender: Gender;
  country: string | null;
  /** The main side first (lib/teams/order.ts): in the format shown, or over every format for getPlayerHeader. `teamIds` is in the same order. */
  teams: string[];
  teamIds: TeamId[];
  role: string | null;
  battingHand: string | null;
  bowlingType: string | null;
  born: string | null;
  debut: string | null;
  lastPlayed: string | null;
  sampleBalls: number;
  photo: PlayerPhoto | null;
  /** The career record on Wikipedia, and how ours compares; null when none was found. */
  record: CareerRecord | null;
  /** Who the player is, from Wikipedia; null when the article gives none, or the build is from before biodata. */
  bio: PlayerBio | null;
};

/** career_stats for one formatKey; rates come from the pipeline's overall split. */
export type CareerRow = {
  formatKey: FormatKey;
  format: Fmt;
  matches: number | null;
  batInnings: number | null;
  notOuts: number | null;
  runs: number | null;
  balls: number | null;
  outs: number | null;
  highest: number | null;
  highestNotOut: boolean | null;
  hundreds: number | null;
  fifties: number | null;
  fours: number | null;
  sixes: number | null;
  batAvg: number | null;
  batSr: number | null;
  bowlInnings: number | null;
  bowlBalls: number | null;
  runsConceded: number | null;
  wickets: number | null;
  maidens: number | null;
  bowlAvg: number | null;
  bowlEcon: number | null;
  bowlSr: number | null;
  best: { wickets: number; runs: number } | null;
  fourWkts: number | null;
  fiveWkts: number | null;
  strengths: number | null;
  weaknesses: number | null;
};

/** Catches, stumpings and run-outs in one format, in our matches (pipeline/fielding.py). */
export type FieldingRow = {
  format: Fmt;
  matches: number;
  /** Innings their side bowled in. */
  innings: number;
  catches: number;
  caughtBowled: number;
  stumpings: number;
  runOuts: number;
  /** Most catches and stumpings in one innings. */
  most: number;
  keeper: boolean;
  /** Catches per innings (with stumpings for a keeper) among players who do the same job. */
  rank: { percentile: number; median: number; players: number } | null;
};

export type ProfileAxisRow = {
  axis: string;
  label: string;
  discipline: "batting" | "bowling";
  value: number;
  percentile: number;
  balls: number;
};

export type YearRow = {
  year: number;
  batInnings: number | null;
  runs: number | null;
  balls: number | null;
  outs: number | null;
  average: number | null;
  strikeRate: number | null;
  bowlInnings: number | null;
  bowlBalls: number | null;
  runsConceded: number | null;
  wickets: number | null;
  bowlAverage: number | null;
  economy: number | null;
};

/** One calendar year in one format, for the charts of the whole career. */
export type CareerYearRow = {
  format: Fmt;
  year: number;
  batInnings: number | null;
  runs: number | null;
  bowlInnings: number | null;
  wickets: number | null;
};

export type InningsRow = {
  discipline: "batting" | "bowling";
  matchId: string;
  playedOn: string;
  opponent: string;
  /** From the matches table; null when the match is not in the database. */
  venue: string | null;
  inningsNo: number | null;
  runs: number | null;
  ballsFaced: number | null;
  fours: number | null;
  sixes: number | null;
  position: number | null;
  out: boolean | null;
  dismissal: string | null;
  ballsBowled: number | null;
  runsConceded: number | null;
  wickets: number | null;
  maidens: number | null;
};

/** One match a player batted or bowled in, for the list of their latest matches in any format. */
export type PlayerMatchRow = {
  matchId: string;
  format: Fmt;
  playedOn: string;
  /** Who the player played for in this match, which can be a second country or an invited XI. */
  side: string | null;
  opponent: string;
  venue: string | null;
  result: string | null;
  /** In innings order; a Test can have two of each. */
  batting: { runs: number | null; balls: number | null; out: boolean | null }[];
  bowling: { wickets: number | null; runs: number | null; balls: number | null }[];
};

/** A player in a search list: enough to tell two players of the same name apart. */
export type PlayerHit = { slug: string; name: string; gender: Gender; team: string | null; role: string | null; photo: PlayerPhoto | null };

/** What the Compare page adds up for one player: splits, dismissals and awards in every format. */
export type PlayerBreakdown = {
  splits: (SplitRow & { format: Fmt })[];
  dismissals: (DismissalRow & { format: Fmt })[];
  playerOfMatch: Partial<Record<Fmt, number>>;
};

export type DismissalRow = { discipline: "batting" | "bowling"; kind: string; subject: string; count: number };

/** Runs and dismissals over the most recent innings, next to the career figures. */
export type FormSummary = {
  innings: number;
  runs: number;
  outs: number;
  balls: number;
  average: number | null;
  strikeRate: number | null;
  from: string;
  to: string;
};

export type PlayerProfile = {
  player: PlayerHeader;
  careers: CareerRow[];
  formatKey: FormatKey | null;
  strengths: TraitRow[];
  weaknesses: TraitRow[];
  profile: ProfileAxisRow[];
  splits: SplitRow[];
  yearly: YearRow[];
  recentBatting: InningsRow[];
  recentBowling: InningsRow[];
  form: { batting: FormSummary | null; bowling: { innings: number; wickets: number; runsConceded: number; balls: number; from: string; to: string } | null };
  dismissals: DismissalRow[];
};

export type PlayerSummary = {
  player: PlayerHeader;
  careers: CareerRow[];
  formatKey: FormatKey | null;
  profile: ProfileAxisRow[];
  strengths: TraitRow[];
  weaknesses: TraitRow[];
};

// ----------------------------------------------------------------- teams (B2)

export type TeamListRow = {
  id: TeamId;
  name: string;
  gender: Gender;
  label: string;
  firstMatch: string | null;
  lastMatch: string | null;
  matches: number;
  formats: Partial<Record<Fmt, Record5 & { first: string | null; last: string | null }>>;
};

export type TeamPage = {
  team: { id: TeamId; name: string; gender: Gender; label: string };
  formats: Fmt[];
  formatKey: FormatKey;
  span: { first: string | null; last: string | null };
  record: Record5;
  detail: TeamFormatDetail;
  recent: MatchRow[];
};

/** A tournament or series final in our data, best-of-three finals counted once. */
export type FinalRow = { event: string; season: string; date: string; format: Fmt; opponent: string; outcome: "won" | "lost" | "none"; matchIds: string[] };

/** Who a team is and what it has won, over every format. */
export type TeamAbout = {
  bio: TeamBio | null;
  /** Newest first. */
  finals: FinalRow[];
  /** The players named player of the match most often in the team's matches. */
  playerOfMatch: { slug: string; name: string; photo: PlayerPhoto | null; count: number }[];
};

export type H2HRow = TeamFormat["headToHead"][number];

// -------------------------------------------------------------- strategy (B2)

/** What the "get a player out" plan is made from, in one format (lib/data/getout.ts). */
export type GetOutRecord = {
  player: PlayerHeader;
  formatKey: FormatKey;
  careers: CareerRow[];
  career: CareerRow | null;
  batting: {
    /** Every ball faced, with the dismissals while facing. */
    usual: { balls: number; runs: number; outs: number };
    /** The same with every dismissal, a run-out at the other end included: what grounds, countries and opponents are counted by. */
    every: { balls: number; runs: number; outs: number };
    /** By split dimension and subject, as in SplitRow. */
    parts: Record<string, Record<string, { balls: number; runs: number; outs: number }>>;
    how: Record<string, number>;
    /** "pace|caught" */
    familyHow: Record<string, number>;
    /** Whom `typical` adds up: batters who mostly bat in the top seven, or those below. */
    group: "top" | "lower";
    typical: { splits: Record<string, Record<string, { balls: number; runs: number; outs: number }>>; how: Record<string, number> };
  } | null;
  /** The bowlers with the most wickets against the player. */
  hunters: { slug: string; name: string; team: string | null; bowlingType: string | null; balls: number; runs: number; outs: number }[];
};

type SpellTally = { balls: number; runs: number; outs: number; dots: number; fours: number; sixes: number };
export type BowlerGroup = "pace" | "spin" | "all";
/** One bowler's record in one format, for the plans against that bowler (lib/data/face.ts). `outs` are wickets, `runs` those conceded. */
export type BowlingRecord = {
  usual: SpellTally;
  /** By split dimension and subject, as in SplitRow. */
  parts: Record<string, Record<string, SpellTally>>;
  how: Record<string, number>;
  /** "left|caught": how the wickets of left- and right-handers came. */
  handHow: Record<string, number>;
  /** Whom `typical` adds up: pace bowlers, spinners, or every bowler when we don't know which this one is. */
  family: BowlerGroup;
  bowlingType: string | null;
  typical: { splits: Record<string, Record<string, { balls: number; runs: number; outs: number }>>; how: Record<string, number> };
};
/** What the "face a bowler" plan is made from, in one format. */
export type FaceRecord = {
  player: PlayerHeader;
  formatKey: FormatKey;
  careers: CareerRow[];
  career: CareerRow | null;
  bowling: BowlingRecord | null;
  /** The batters who did best against the bowler. */
  masters: { slug: string; name: string; team: string | null; hand: string | null; balls: number; runs: number; outs: number }[];
};

type Tally3 = { balls: number; runs: number; outs: number };
/** A player of a team's present side, for the "beat a team" plan (lib/data/beat.ts). */
export type SidePlayer = {
  slug: string;
  sourceId: PersonId;
  name: string;
  scorecardName: string;
  photo: PlayerPhoto | null;
  battingHand: string | null;
  bowlingType: string | null;
  /** How many of the side's last matches the player batted or bowled in, and how long ago the latest was (1 = the last match). */
  played: number;
  lastSeen: number;
  /** The usual place in the batting order in those matches; null when the player did not bat. */
  position: number | null;
  /** For this side in the last two years. `outs` are wickets for `bowl`. */
  recent: { bat: Tally3; bowl: Tally3 };
  /** The whole career in the format; `typical` is kept once per group in SideRecord. */
  batting: Omit<NonNullable<GetOutRecord["batting"]>, "typical"> | null;
  bowling: Omit<BowlingRecord, "typical"> | null;
};
export type SideRecord = {
  team: { id: TeamId; name: string; label: string };
  formatKey: FormatKey;
  /** The matches the side is taken from. */
  from: string;
  to: string;
  matches: number;
  players: SidePlayer[];
  typical: { batting: Partial<Record<"top" | "lower", NonNullable<GetOutRecord["batting"]>["typical"]>>; bowling: Partial<Record<BowlerGroup, BowlingRecord["typical"]>> };
};
/** One side's batters against the other side's bowlers: totals of every meeting, and what each did against everyone. */
export type SideMeetings = {
  everyone: Tally3;
  batters: Record<PersonId, Tally3>;
  bowlers: Record<PersonId, Tally3>;
  /** By batter, then bowler: innings, runs, balls, dots, fours, sixes, wickets. */
  met: Record<PersonId, Record<PersonId, BowledTo>>;
};

export type PlayerDossier = {
  player: PlayerHeader;
  formatKey: FormatKey;
  career: CareerRow | null;
  batting: { attack: TraitRow[]; avoid: TraitRow[]; splits: SplitsByDimension } | null;
  bowling: { strengths: TraitRow[]; weaknesses: TraitRow[]; splits: SplitsByDimension } | null;
  /** The grounds named in the `venue` splits: where they are, and how they have played when the build rates grounds. */
  grounds: Record<VenueKey, { city: string | null; country: string | null; assist: GroundAssist | null; scoring: GroundScoring | null }>;
  /** Whether this build rates any ground in this format: results don't tell enough in every format. */
  rated: { assist: boolean; scoring: boolean };
};

/** Splits by dimension ("type", "phase", "country", ...), most balls first. A dimension this build doesn't have is missing. */
export type SplitsByDimension = Partial<Record<string, SplitRow[]>>;

/** Which matches a fixture plan covers: the last two years, or everything in the data. */
export type PlanPeriod = "recent" | "all";

type NewTeamSections = "battingVsType" | "bowlingByType" | "groundAssist" | "groundScoring" | "firstInnings";

/** One side of a fixture plan. */
export type MatchupSide = {
  id: TeamId;
  /** "India", for sentences and charts. */
  name: string;
  /** "India Women", where the gender has to be clear. */
  label: string;
  /** Null when the side has no match in the period. The newer sections are missing in builds from before them. */
  figures: ({ record: Record5; first: string; last: string } & Omit<TeamSections, NewTeamSections> & Partial<Pick<TeamSections, NewTeamSections>>) | null;
  /** The last ten results in the format, newest first, whatever the period. */
  form: MatchRow[];
};

export type MatchupPlan = {
  formatKey: FormatKey;
  /** The period the figures cover; "all" when the build has no recent figures. */
  period: PlanPeriod;
  /** False for builds from before recent figures existed: the page then hides the period switch. */
  hasRecent: boolean;
  /** The recent window's dates; null without recent figures, or when neither side played in it. */
  window: { months: number; from: string; to: string } | null;
  team: MatchupSide;
  opponent: MatchupSide;
  /** From the team's side. Null when the two have not met in the period (or in the window). */
  headToHead: { recent: H2HRow | null; all: H2HRow | null };
  /** Their last meetings, newest first, whatever the period. */
  meetings: MatchRow[];
  /** Both sides' leading players. Weaknesses are each player's most unusual one, from the whole career in the format. */
  people: Record<PersonId, { bowlingType: string | null; weakness: Partial<Record<"batting" | "bowling", TraitRow>> }>;
};
