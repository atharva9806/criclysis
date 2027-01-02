# Criclysis architecture (v2)

Status: the design for the v2 build (men's and women's internationals, team analysis, an index of all matches, daily refresh and replays). Written 2026-10-08 against `main` @ `2e8bd37`. Owner: F (docs). Sections 1, 2 and 4.3 are **contracts**: change them only through a contract PR (§5.0).

## 0. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Every player is keyed by **Cricsheet person id**, never by name. | Keying by name merges different people today (R1, verified). |
| D2 | `formatKey = "<format>-<m\|w>"` (e.g. `odi-w`) keys cohorts, database rows, models and URLs. A player's gender is stored on the player. | Women are only compared with women, and the format key alone tells men's ODI from women's ODI. |
| D3 | The pipeline computes every number and the web reads Postgres. The maths in TypeScript is the win-probability port and the replay state, both tested against Python output, plus sums, rates and comparisons of stored counts (`metrics.ts`, `career.ts`, `compare.ts`, `duel.ts` in `web/src/lib/`), which have unit tests. | One source of truth, covered by Python tests. |
| D4 | Player tables stay normalised (the proven design). Team summaries are JSONB. Replays are gzip `bytea`, for every international. | Fits in 0.5 GB, and any match can be replayed. |
| D5 | A refresh is a set of hash-guarded upserts in small transactions, not a second full copy of the data. | Two copies plus Neon's write history do not fit the free tier (§6). |
| D6 | "Live" means the latest results from a daily Cricsheet import, plus replays in the browser. | No score API and no scraping (CLAUDE.md). |

```
cricsheet.org --(GitHub Action, daily)--> .cache/raw/cricsheet/{tests,odis,t20s}_json.zip
  --python -m pipeline--> data/out/ (§1) --node web/scripts/import--> Neon Postgres (§2)
  --Drizzle--> Next.js on Vercel (§4)
```

---

## 1. Pipeline output contract (`data/out/`, `schemaVersion: 2`)

### 1.1 Identifiers

| Name | Form | Example | Source |
|---|---|---|---|
| `Gender` | `"male" \| "female"` | | `info.gender` |
| `G` | `"m" \| "w"` | | |
| `Fmt` | `"test" \| "odi" \| "t20i"` | | archive |
| `FormatKey` | `` `${Fmt}-${G}` `` | `odi-w` | |
| `PersonId` | Cricsheet registry id (8 hex characters) | `ba607b88` | `info.registry.people`; equals `players.source_id` |
| `Slug` | `` `${slug(name)}-${PersonId}` `` | `v-kohli-ba607b88` | `export.slugify` (unchanged) |
| `TeamId` | `` `${slug(teamName)}-${G}` `` | `india-w` | |
| `MatchId` | Cricsheet file stem | `1384439` | The pipeline asserts it is unique across archives. |
| `VenueKey` | Ground name before the first comma, with `\|<city>` added for ambiguous names | `County Ground\|Bristol` | §1.10 |

The shapes below are TypeScript. **NEW** and **CHANGED** mark differences from the v1 output (the men's sample). Everything else is unchanged. The importer refuses a build whose `manifest.provenance.dataset` is not `"live"`; `"demo"` marks the simulated output of `pipeline/seed.py`.

### 1.2 Files

```
data/out/
  manifest.json               build metadata                        CHANGED
  fingerprint.json            source fingerprint                    NEW
  players.json                player index                          CHANGED
  players/<slug>.json         one file per player                   CHANGED
  cohorts.json                cohort quartiles per formatKey        CHANGED
  venues.json                 ground context per formatKey          CHANGED
  matches.json                every international match             NEW
  teams/index.json            team list                             NEW
  teams/<teamId>.json         team analysis                         NEW
  winprob.json                models per formatKey                  CHANGED
  replays/index.json          featured replays                      CHANGED
  replays/<matchId>.json.gz   ball by ball, every match, gzipped    NEW
```

Removed:
- `teams.json` (v1 squads), superseded by `teams/*.json`.
- `rankings.json`: ICC rankings are not Cricsheet data, so they are never shown.

### 1.3 `manifest.json` and `fingerprint.json`

```ts
type Manifest = {
  schemaVersion: 2;                                   // NEW
  buildId: string;                                    // NEW `${generated}-${gitSha7 | "local"}`
  generated: string;                                  // ISO timestamp, UTC
  fingerprint: string;                                // NEW, = fingerprint.json .combined
  playerCount: number;
  matchCount: number;                                 // NEW
  formats: Partial<Record<FormatKey, {                // CHANGED: keyed by formatKey
    formatKey: FormatKey; format: Fmt; gender: Gender; label: string;
    archive: string; innings_limit: number; balls_per_innings: number | null; white_ball: boolean;
    matches: number; deliveries: number; players: number; venues: number;
    bowlersMissingStyle: number; firstDate: string; lastDate: string;
  }>>;
  phases: Record<Fmt, { key: string; from: number; to: number; label: string }[]>;   // unchanged
  bowlingTypes: Record<string, { label: string; family: "pace" | "spin"; arm: string; swing?: string; turn?: string }>;
  thresholds: { minBallsSplit: 60; minBallsClaim: 150; minBallsCohort: 600;
                minBallsBowledSplit: 90; minBallsBowledClaim: 240; minBallsBowledCohort: 900;
                strengthPercentile: 70; weaknessPercentile: 30;
                teamMinMatches: 5; venueMinInnings: 3 };             // NEW: the last two
  sources: Record<string, { name: string; base: string; licence: string; role: string; bulk: boolean }>;
  provenance: { sources: { id: string; used: boolean; note: string }[]; enrichment: Record<string, number | boolean>;
                dataset: "live" | "demo";
                identity: { ambiguousNames: number; stylesSkippedAmbiguous: number } };  // NEW
};

type Fingerprint = {                                  // sha256 over sorted (name, CRC32, size) from each zip's central directory
  archives: Record<string, { files: number; sha256: string }>;   // "tests_json.zip" -> ...
  combined: string;                                   // "sha256:<hex>"
};
```

### 1.4 `players.json` and `players/<slug>.json`

The `formats` keys stay `"test" | "odi" | "t20i"`. The gender comes from the player, so `formatKey = `${fmt}-${G(player.gender)}``.

`name` is the name to show ("Joe Root") and `scorecardName` the one on Cricsheet's scorecards ("JE Root"). `pipeline/names.py` picks `name` in this order: the title of the player's English Wikipedia article without a note in brackets, the English label of their Wikidata item, the full name we hold, the scorecard name. The first two are matched by id and need `build --records`. The slug is made from `scorecardName`, so a page keeps its address when the shown name changes. Names inside other files (`vsBowler`, `vsBatter`, team leaders, `playerOfMatch`) are the shown ones. Replay files keep the scorecard names, and `getReplay` puts the shown ones in their place.

`photo` is matched by id only: the player's ESPNcricinfo ids from Cricsheet's people register, then Wikidata's ESPNcricinfo player id (P2697, checked through its formatter URL). The candidates are the picture in the player's Wikipedia infobox (known only with `--records`) and Wikidata's image (P18), in that order. Commons gives each one's thumbnail, credit and shape. The first acceptable one that is not wide is used, else the least wide. Wide means a `ratio` (width over height) above 1.15; one of unknown shape counts as not wide. Ambiguous ids get no photo. The UI must show "Photo: {author}, {license}" with the image (`web/src/components/PlayerPhoto.tsx`). See `DATA_SOURCES.md` §3.

```ts
type PlayersIndex = { players: Array<{
  id: PersonId; slug: string; name: string; fullName: string;
  scorecardName: string;                              // the name on Cricsheet's scorecards
  gender: Gender;                                     // NEW
  teams: string[]; teamIds: TeamId[];                 // teamIds NEW
  country: string; role: string; battingHand: string; bowlingType: string; bowlingLabel: string;
  born: string; debut: string; lastPlayed: string; cricinfoId: string;
  sampleBalls: number;                                // NEW: balls faced plus bowled, all formats
  photo?: PlayerPhoto;                                // NEW (optional): same object as the file's meta.photo
  formats: Partial<Record<Fmt, {
    matches: number;                                  // NEW
    bat?: { inns: number; runs: number; balls: number; avg: number | null; sr: number; hs: number; "100s": number; "50s": number };
    bowl?: { inns: number; wkts: number; balls: number; runs: number; avg: number | null; econ: number; sr: number | null; "5w": number };
    strengths: number; weaknesses: number;
  }>>;
}> };

type PlayerFile = {
  id: PersonId; slug: string; name: string;
  scorecardName: string;                              // the name on Cricsheet's scorecards
  gender: Gender;                                     // NEW
  meta: { bowlingType: string; battingHand: string; role: string; country: string; cricinfoId: string;
          fullName: string; born: string; teams: string[]; teamIds: TeamId[] /* NEW */;
          debut: string; lastPlayed: string; gender: Gender /* NEW */;
          photo?: PlayerPhoto /* NEW, optional */ };
  formats: Partial<Record<Fmt, FormatPayload>>;
  record?: CareerRecord;                              // only with `build --records`; see below
  bio?: PlayerBio;                                    // the same
};

// Optional enrichment from Wikimedia Commons (pipeline/photos.py), only with `build --photos`.
// Absent when the player has no usable image. Licence is CC0, public domain, CC BY, CC BY-SA or GODL-India.
type PlayerPhoto = {
  thumbUrl: string;          // 480px-wide thumbnail: https://upload.wikimedia.org/... or thumb.wikimedia.org/wikipedia/commons/..., or commons.wikimedia.org
                             // /w/thumb.php or /wiki/Special:FilePath/<name>?width=480 (no other host)
  pageUrl: string;           // the file's page, https://commons.wikimedia.org/wiki/File:...
  author: string;            // Commons "Artist", HTML stripped; "Unknown author" when empty
  license: string;           // Commons "LicenseShortName", e.g. "CC BY-SA 4.0", "Public domain"
  licenseUrl: string | null; // Commons "LicenseUrl"; null when there is none (public domain, usually)
  ratio?: number;            // width over height of the original; absent when Commons does not say
};

// `record` on the player file (pipeline/records.py), only with `build --records`: each format's career
// figures from the player's English Wikipedia article, with how they compare with ours
// (DATA_SOURCES.md §4; the types are CareerRecord and RecordFigures in web/src/lib/contract/pipeline.ts).
// The site lays them over career_stats for the statuses fuller, only and mixed (web/src/lib/career.ts).

// `bio` on the player file (pipeline/bio.py), only with `build --records`: who the player is, from the infobox of
// the same article, plus awards from Wikidata (DATA_SOURCES.md §6). Every key but `source` is optional: a value that
// cannot be read plainly is left out, and so is one that our own matches contradict (check_player_bios).
type PlayerBio = {
  source: BioSource;
  fullName?: string; born?: string; birthPlace?: string; died?: string;      // dates are YYYY-MM-DD
  heightCm?: number; nicknames?: string[]; role?: string; batting?: string; bowling?: string;
  span?: string;                                                             // "2008–present", over every country played for
  debuts?: Partial<Record<Fmt, { date: string; against: string; cap?: number }>>;   // the match's first day; `against` "" when unknown
  last?: Partial<Record<Fmt, { date: string; against: string }>>;
  clubs?: { name: string; years: string }[];                                 // at most 24
  awards?: { name: string; years: number[] }[];                              // Wikidata "award received" (P166)
};
type BioSource = { title: string; url: string; revision: number; checked: string };   // the article, CC BY-SA 4.0

// `manifest.quality` (pipeline/audit.py, `python -m pipeline audit`): the checks and their failures, official
// matches held per formatKey, and every disagreement with Wikipedia. Shown on /fact-check.

type FormatPayload = {
  format: Fmt; formatLabel: string;
  formatKey: FormatKey; gender: Gender;               // NEW
  matches: number;                                    // NEW: appearances in info.players (XIs)
  strengths: Claim[]; weaknesses: Claim[];            // at most 12 each, ranked (unchanged)
  profile: Record<string, { label: string; value: number; percentile: number; discipline: "batting" | "bowling"; balls: number }>;
  duels: Duels;                                       // everyone the player faced or bowled to in this format (§1.10)
  fielding?: Fielding;                                // what the scorecards credit in the field (§1.10); missing in older builds
  batting?: {
    overall: BatSplit;
    milestones: { fifties: number; hundreds: number; oneFifties: number; doubleHundreds: number;
                  notOuts: number; highest: number; highestNotOut: boolean };
    // CHANGED: exported only when balls >= thresholds.minBallsSplit (60). byYear is not gated.
    byType: Rec<BatSplit>; byFamily: Rec<BatSplit>; byPhase: Rec<BatSplit>; byEntry: Rec<BatSplit>;
    byOver: Rec<BatSplit>;                 // every ball: "1" to "20" (T20I), "1-5" to "46-50" (ODI), "1-10" to "71-80" and "81+" (Test)
    byTypePhase: Rec<BatSplit>;            // key "<type>|<phase>", e.g. "lb|middle"
    byOpposition: Rec<BatSplit>; byCountry: Rec<BatSplit>;
    byVenue: Rec<BatSplit>;                // CHANGED: keyed by VenueKey
    byGroundAssist?: Rec<BatSplit>;        // "pace" | "spin" | "even": the per-venue splits summed by ground rating (§1.10), then gated
    byGroundScoring?: Rec<BatSplit>;       // "high" | "par" | "low"
    byHome: Rec<BatSplit>; byInningsNo: Rec<BatSplit>; byChase: Rec<BatSplit>; byPosition: Rec<BatSplit>;
    byYear: Rec<BatSplit>;
    dismissals: Rec<number>; dismissedByType: Rec<number>;
    // When a ball came (NEW): only with 300 balls or more in the format, and then not gated, so each adds up to every ball.
    byBallInOver?: Rec<BatSplit>;          // "1" to "6"; a wide or no-ball counts as the ball it was meant to be
    byBallsFaced?: Rec<BatSplit>;          // "1-10" | "11-20" | "21-30" | "31-50" | "51-100" | "101+"
    byBallBefore?: Rec<BatSplit>;          // the batter's ball before: "first" | "dot" | "dots" (3+ in a row) | "run" | "boundary"
    dismissedHow?: Rec<number>;            // "<pace|spin>|<how>", dismissals while facing
    vsBowler: Record<PersonId, BatSplit & { name: string }>;   // CHANGED: keyed by id; gated; top 40 by balls; outs are that bowler's wickets
    innings: Array<{ m: MatchId; d: string; vs: string; g: string; c: string; r: number; b: number;
                     f4: number; f6: number; out: boolean; pos: number; inn: number; chase: boolean;
                     how: string; by: string; byId: PersonId | "" /* NEW */ }>;
  };
  bowling?: {
    overall: BowlSplit;
    milestones: { best: { wickets: number; runs: number } | null; fiveWickets: number; fourWickets: number };
    // CHANGED: exported only when balls >= thresholds.minBallsBowledSplit (90). byYear is not gated.
    byHandPhase?: Rec<BowlSplit>;          // key "<hand>|<phase>", e.g. "left|new_ball"
    byBatOrder?: Rec<BowlSplit>;           // position of the batter facing: "top" 1-3, "middle" 4-7, "tail" 8-11
    byVenue?: Rec<BowlSplit>;              // keyed by VenueKey
    byGroundAssist?: Rec<BowlSplit>; byGroundScoring?: Rec<BowlSplit>;     // as for batting
    byHand: Rec<BowlSplit>; byPhase: Rec<BowlSplit>; byOver: Rec<BowlSplit>; byOpposition: Rec<BowlSplit>; byCountry: Rec<BowlSplit>;
    byHome: Rec<BowlSplit>; byInningsNo: Rec<BowlSplit>; byYear: Rec<BowlSplit>;
    wicketKinds: Rec<number>;
    byBatterIn?: Rec<BowlSplit>;           // this and the next only from 300 balls: how long the batter had been in, in the bands of byBallsFaced
    wicketsHow?: Rec<number>;              // "<batter's hand>|<how>"
    vsBatter: Record<PersonId, BowlSplit & { name: string }>;  // CHANGED
    innings: Array<{ m: MatchId; d: string; vs: string; g: string; c: string; b: number; r: number; w: number; md: number }>;
  };
};
type Fielding = { innings: number;                    // innings their side bowled in while they were in the XI
                  catches: number; caughtBowled: number; stumpings: number; runOuts: number; most: number; keeper: boolean;
                  rank: { percentile: number; median: number; players: number } | null };
// Not gated and not capped. By the opponent's person id, most balls first; a batter's meetings are oldest first.
type Duels = {
  faced: Record<PersonId, Array<[matchId: MatchId, inningsNo: number, runs: number, balls: number, dots: number,
                                 fours: number, sixes: number, out: string]>>;   // out: how this bowler got them out, or ""
  bowledTo: Record<PersonId, [innings: number, runs: number, balls: number, dots: number,
                              fours: number, sixes: number, wickets: number]>;   // the innings are in the batter's file
};
type Rec<T> = Record<string, T>;
type BatSplit = { balls: number; runs: number; outs: number; fours: number; sixes: number; dots: number; innings: number;
                  avg: number | null; sr: number; bpd: number | null; dotPct: number; bdryPct: number; bdryRunsPct: number };
type BowlSplit = { balls: number; runs: number; wickets: number; dots: number; fours: number; sixes: number; innings: number;
                   overs: number; econ: number; avg: number | null; sr: number | null; dotPct: number; bdryPct: number };
type Claim = { id: string; kind: "strength" | "weakness"; discipline: "batting" | "bowling";
               dimension: string; dimensionKey: string; subject: string; subjectKey: string;
               metric: string; metricLabel: string; value: number; baseline: number | null; cohortMedian: number;
               percentile: number; balls: number; sampleNote: string; confidence: "high" | "medium" | "low";
               text: string; higherIsBetter: boolean };
```

### 1.5 `cohorts.json` and `venues.json`

```ts
type Cohorts = Partial<Record<FormatKey,          // CHANGED: was keyed by Fmt; cohorts never mix genders
  Record<"batting.average" | "batting.strike_rate" | "batting.dot_pct" | "batting.boundary_pct" |
         "batting.balls_per_dismissal" | "bowling.average" | "bowling.economy" | "bowling.strike_rate" | "bowling.dot_pct",
         { n: number; p10: number; p25: number; p50: number; p75: number; p90: number }>>>;

type Venues = { venues: Record<VenueKey, {         // CHANGED: keyed by VenueKey, not the raw name
  key: VenueKey; name: string; city: string; country: string;
  formats: Partial<Record<FormatKey, { matches: number; runsPerOver: number; ballsPerWicket: number | null;
                                       firstInnings: { n: number; avg: number | null };       // firstInnings NEW
                                       ground?: GroundRating }>>;
}> };

// How a ground has played in one formatKey, from the balls bowled there; not a pitch report (§1.10).
type GroundRating = {
  pace: { balls: number; runs: number; wickets: number };    // runs charged and wickets credited to the bowler,
  spin: { balls: number; runs: number; wickets: number };    // for bowlers whose type is known
  assist: "pace" | "spin" | "even" | null;                   // null: below the sample gate, or not rated in this formatKey
  scoring: "high" | "par" | "low" | null;
  assistIndex: number | null;                                // shrunk ratios to the norm; null exactly when the label is
  scoringIndex: number | null;                               // above 1: spin has done better than usual; more runs than usual
};
```

### 1.6 `matches.json` (NEW)

```ts
type MatchesFile = { schemaVersion: 2; matches: Match[] };   // sorted by endDate desc, then id desc
type Match = {
  id: MatchId; gender: Gender; format: Fmt; formatKey: FormatKey;
  matchTypeNumber: number | null;
  startDate: string; endDate: string; season: string;        // dates[0], dates[-1]
  event: { name: string | null; stage: string | null; matchNumber: number | null; group: string | null };
  venue: string; venueKey: VenueKey; city: string | null; country: string | null;   // country from venues.py; null when unknown
  teams: [{ id: TeamId; name: string }, { id: TeamId; name: string }];             // info.teams order
  toss: { winner: string | null; decision: "bat" | "field" | null };
  result: {
    type: "win" | "tie" | "draw" | "noResult";
    winner: string | null; winnerId: TeamId | null;
    by: { runs?: number; wickets?: number; innings?: number };   // outcome.by verbatim
    method: string | null;                                       // outcome.method verbatim ("D/L", "Awarded")
    eliminator: string | null;                                   // outcome.eliminator ?? outcome.bowl_out
    text: string;   // "X won by 6 wickets" | "X won by an innings and 12 runs" | "X won (awarded)" |
                    // "Match tied (X won after a Super Over)" | "Match drawn" | "No result"; " (D/L method)" appended when method is D/L
  };
  playerOfMatch: { id: PersonId | null; name: string }[];
  scheduledOvers: number | null;                                  // info.overs; null for Tests
  innings: Array<{ team: string; teamId: TeamId;
                   runs: number;          // sum of runs.total plus penalty_runs.pre/post
                   wickets: number;       // excludes "retired hurt" and "retired not out"
                   balls: number;         // legal balls
                   overs: string;         // "43.4"
                   declared: boolean;
                   target: { runs: number; overs: number | null } | null;
                   penaltyRuns: number }>;                       // super overs excluded
  missing: string[];                                             // info.missing verbatim (e.g. ["player_of_match"])
  hasReplay: boolean; featuredRank: number | null;
};
```

### 1.7 `teams/index.json` and `teams/<teamId>.json` (NEW)

```ts
type Record5 = { matches: number; won: number; lost: number; tied: number; drawn: number; noResult: number; winPct: number | null };

type TeamsIndex = { schemaVersion: 2; teams: Array<{
  id: TeamId; name: string; gender: Gender; label: string;    // label: "India Women" / "India"
  formats: Partial<Record<Fmt, Record5 & { first: string; last: string }>>;
}> };

type TeamFile = { schemaVersion: 2; id: TeamId; name: string; gender: Gender; label: string;
                  formats: Partial<Record<Fmt, TeamFormat>>;
                  bio?: TeamBio };                            // only with `build --records`

// From the infobox of the side's Wikipedia article (pipeline/bio.py). Every key but `source` is optional.
type TeamBio = {
  source: BioSource;                                          // §1.4
  nicknames?: string[]; association?: string; coach?: string;
  captains?: Partial<Record<Fmt | "all", string>>;            // `all`: the article names one captain for the side
  iccStatus?: string; iccSince?: number;                      // the present status, and the year it was given
  testSince?: number;                                         // the year of Test status, not of the first Test
  tournaments?: Partial<Record<"World Cup" | "T20 World Cup" | "World Test Championship",
    { entries?: number; best: string; result?: "won" | "final"; years?: number[] }>>;   // years: titles won, or finals lost
};
type TeamFormat = {
  formatKey: FormatKey;
  span: { first: string; last: string };
  record: Record5;
  byYear: Array<{ year: string } & Record5>;                                   // ascending
  headToHead: Array<{ opponentId: TeamId; opponent: string; lastMatchId: MatchId; lastDate: string } & Record5>;  // by matches desc
  venueType: { home: Record5; away: Record5; neutral: Record5; unknown: Record5 };
  batFirstChase: { battingFirst: Record5; chasing: Record5 };
  toss: { won: number; lost: number;
          winPctWonToss: number | null; winPctLostToss: number | null;
          decisions: { bat: Record5; field: Record5 } };                     // decisions when this team won the toss
  venues: Array<{ venueKey: VenueKey; name: string; city: string; country: string;
                  firstInnings: { n: number; avg: number | null };         // all sides, this formatKey
                  teamFirstInnings: { n: number; avg: number | null };     // this team batting first
                  record: Record5 }>;                                      // top 40 by matches
  phases: { batting: PhaseRow[]; bowling: PhaseRow[] };                    // team totals incl. extras
  topBatters: Array<{ playerId: PersonId; name: string; slug: string | null; innings: number; runs: number;
                      balls: number; outs: number; hundreds: number; fifties: number; highest: number }>;  // top 15, for THIS team only
  topBowlers: Array<{ playerId: PersonId; name: string; slug: string | null; innings: number; balls: number;
                      runsConceded: number; wickets: number; fiveWickets: number }>;                       // top 15
  recentMatchIds: MatchId[];                                                // last 10, newest first
  // All-time, and again inside `recent`:
  battingVsType?: TeamTypeRow[]; bowlingByType?: TeamTypeRow[];             // in manifest.bowlingTypes order
  groundAssist?: Record<"pace" | "spin" | "even", Record5>;                 // matches at unrated grounds are left out
  groundScoring?: Record<"high" | "par" | "low", Record5>;
  firstInnings?: { scored: { n: number; avg: number | null };               // completed first innings, batting first ...
                   conceded: { n: number; avg: number | null } };           // ... and bowling first
  recent?: TeamRecent | null;                                               // null: no match in the window
};
type TeamSections = Pick<TeamFormat, "headToHead" | "venueType" | "batFirstChase" | "toss" | "phases" | "topBatters" | "topBowlers" |
                                     "battingVsType" | "bowlingByType" | "groundAssist" | "groundScoring" | "firstInnings">;
type TeamRecent = TeamSections & { months: number; from: string; to: string; record: Record5 };
type TeamTypeRow = { type: string; innings: number; balls: number; runs: number; wickets: number; dots: number; fours: number; sixes: number };
type PhaseRow = { phase: string; label: string; innings: number; balls: number; runs: number;
                  wickets: number; dots: number; fours: number; sixes: number };
```

`slug` is null when the player is below the export gates and has no page.

World titles are checked against the finals in `matches.json` (`check_team_bio`): a title that a final we hold gives to another side is dropped, and a final won that the article does not have yet is added. `entries` is left out when our matches come from more editions than the article counts; an edition's matches start within 62 days (`editions_played`). Each correction is a `biodata:` line in the build log.

### 1.8 `winprob.json` (CHANGED)

```ts
type WinProbFile = { schemaVersion: 2; generatedFrom: string; holdoutFrom: string;
  formats: Partial<Record<"odi-m" | "t20i-m" | "odi-w" | "t20i-w", WinModelJson>> };   // CHANGED: keyed by formatKey
type WinModelJson = {
  formatKey: FormatKey; gender: Gender; format: "odi" | "t20i";            // formatKey and gender NEW
  maxBalls: number; theta: number[]; features: ["1", "x", "x*f", "f", "x*w/10"];
  resources: number[][];                  // [10][maxBalls+1]
  dispersion: number[]; resourceParams: { z: number; b: number }[];
  firstInningsWin: number[];              // [601]
  par: number; matches: number; halfLifeYears: number | null;
  validation: { trainMatches: number; testMatches: number; halfLifeSelection: object[];
                firstInnings: ScoreSummary; chase: ScoreSummary };
  venues: Record<VenueKey, { matches: number; averageFirstInnings: number; par: number }>;
  golden: Array<{ ballsLeft: number; wickets: number; runs: number; need: number;
                  chase: number; battingFirst: number; projected: [number, number, number] }>;
  // CHANGED: golden is computed from the model reloaded from this JSON (model_from_json), so the TS port can match to 1e-9.
};
```

### 1.9 Replays (CHANGED)

- `replays/index.json` stays a bare array (the v1 shape). Each row is `{ id, format, formatKey, gender, title, event, stage, date, venue, result }`. formatKey and gender are NEW.
- Featured matches are the curated `FEATURED` list followed by a rule: `event.stage == "Final"` and the event name matches `/World Cup|World T20|T20 World Cup|Champions Trophy/`.
- `replays/<matchId>.json.gz` holds the gzip of compact JSON for **every** match in `matches.json`.
- Super overs are excluded from replays.

```ts
type Replay = {
  schemaVersion: 2;                                                         // NEW
  id: MatchId; format: Fmt; formatKey: FormatKey; gender: Gender;           // formatKey and gender NEW
  title: string; event: string; stage: string; date: string;
  venue: string; venueKey: VenueKey /* NEW */; city: string;
  teams: string[]; toss: { winner?: string; decision?: string };
  result: string; winner: string | null;
  scheduledOvers: number | null; method: string | null;                     // NEW
  people: Array<{ id: PersonId; name: string; team: string;
                  bt?: string; bh?: "right" | "left" }>;                    // bt and bh NEW: bowling type, batting hand
  innings: Array<{ team: string; target: number | null;
                   targetOvers: number | null;                              // NEW
                   penaltyRuns: { pre: number; post: number };              // NEW
                   balls: Ball[] }>;
  credit: string;
};
type ExtraKind = "wides" | "noballs" | "byes" | "legbyes" | "penalty";
// The first nine elements are the v1 ball, unchanged. [9] to [11] are NEW, optional and trailing.
type Ball = [over: number, batter: number, bowler: number, nonStriker: number,   // indexes into people
             runsBat: number,                       // runs.batter
             extras: number,                        // runs.extras: every extra run on the ball
             extraType: ExtraKind | null,           // the first ExtraKind (in the order above) present in Cricsheet's extras
             wicketKind: string | null, playerOut: number | null,                  // the first wicket
             extrasByKind?: Partial<Record<ExtraKind, number>> | null,             // NEW
             moreWickets?: [kind: string, playerOut: number | null][] | null,      // NEW
             allRun?: 1];                                                          // NEW
```

Ball encoding (CHANGED, backward compatible):
- **`[9]` extras by kind.** Cricsheet's `extras` object for the delivery, kinds in `ExtraKind` order. It is written only when `[5]` and `[6]` cannot say it: two or more kinds, any `penalty`, or one kind whose value differs from `runs.extras`. Otherwise it is left out and `extraType` carries all of `extras`. It is `null` only when `[10]` or `[11]` follows.
- **`[10]` further wickets.** The delivery's second and later wickets, in Cricsheet's order, as `[kind, playerOut]`. Written only when there are any; `null` when only `[11]` follows.
- **`[11]` not a boundary.** `1` when `runsBat` is 4 or 6 and Cricsheet says `non_boundary`: the runs were run, or came with overthrows. Such a ball is no four or six in any figure.
- Trailing elements are left out, so a ball has 9 to 12 elements, and almost every ball stays 9 long. A v1 ball (always 9 long) means what it always did.
- Read balls with `ballExtras`/`ballWickets` (`web/src/lib/contract/pipeline.ts`, which also has the `isBall` guard) or `replay.ball_extras`/`ball_wickets` in Python, never by position past `[8]`.
- **Legal balls.** A ball is legal unless `extraType` is `wides` or `noballs`. Those two come first in the order, so `[9]` never changes legality.
- **Counting**, as `aggregate.py` and `matches.py` count:
  - The batting side loses a wicket for every wicket in `[7]` and `[10]` except `retired hurt` and `retired not out`, in either position.
  - The bowler is charged `runsBat` plus wides and no-balls. Byes, leg byes and penalty runs are never the bowler's, even off a no-ball.
  - The bowler is credited with one wicket for a ball with any wicket other than run out, retired hurt, retired out, retired not out, obstructing the field, handled the ball, hit the ball twice and timed out.

Examples (indexes illustrative):

| Ball | Meaning |
|---|---|
| `[23,4,11,5,1,1,"noballs",null,null]` | A no-ball hit for 1: 2 runs, both charged to the bowler. 9 elements, as in v1. |
| `[23,4,11,5,0,5,"noballs",null,null,{"noballs":1,"byes":4}]` | A no-ball that ran away for 4 byes: 5 runs, 1 charged to the bowler. |
| `[17,2,8,3,0,5,"wides",null,null]` | Five wides (a wide that went for four): all 5 charged to the bowler. |
| `[50,0,16,3,0,5,"penalty",null,null,{"penalty":5}]` | 5 penalty runs on the delivery: extras, not the bowler's. |
| `[24,9,17,6,0,0,null,"caught",9,null,[["timed out",10]]]` | Caught, then the next batter timed out: 2 wickets, 1 to the bowler. |
| `[12,2,7,3,1,0,null,"run out",3,null,[["retired hurt",2]]]` | Run out, and the other batter retired hurt: 1 wicket. |

**Checks.** `python -m pipeline verify-replays --data <dir>` checks every replay in a build against the rest of it, and the daily refresh runs it on the full corpus before importing:
- each innings' team, runs, wickets, legal balls and penalty runs against `matches.json` (penalty runs are the only extras it records by kind);
- each bowler's balls, runs conceded, wickets and maidens in each innings against the `bowling.innings` of their player file (players exported with bowling in that formatKey);
- each team's `topBowlers` against the same figures summed over the replays.

`npm run test:replays` (`REPLAY_DATA_DIR`, default `fixtures/data-out`) plays every replay through `web/src/lib/replay/engine.ts` and checks its scorecard against `matches.json` and the player files the same way.

### 1.10 Definitions used by the pipeline

- **Result buckets.**
  - `win`/`loss` come from `outcome.winner`; awarded matches count as results.
  - `tie` is `outcome.result == "tie"`, including super-over and bowl-out deciders, which are recorded in `eliminator`.
  - `draw` and `noResult` map directly.
  - `winPct = 100·won/(won+lost+tied+drawn)`, or null when the denominator is 0.
- **Home, away and neutral.**
  - The match country comes from `venues.py`.
  - `home` if it is in `TEAM_HOME[team]`, `away` if it is in `TEAM_HOME[opponent]`, otherwise `neutral`.
  - `unknown` when the country or the team's home is unknown. Never guessed. The build log and the refresh name every ground without a country and every team without a home; only the sides in `NO_HOME` (Africa XI, Asia XI, ICC World XI) have none.
  - `TEAM_HOME` becomes a set per team, e.g. England = {England, Wales}.
- **Batting first and chasing.** Decided by innings order. Matches with no innings are excluded.
- **First-innings average.**
  - Limited overs: only first innings that ran their course (all out or full overs) in matches with the standard scheduled overs. This is the rule `winprob.venue_pars` uses.
  - Tests: every first innings.
- **Phase rows.**
  - Legal balls; runs include extras.
  - Wickets exclude retired hurt and retired not out.
  - Phases come from `config.PHASES`.
- **Batting splits** come in two kinds.
  - About the match (`byOpposition`, `byCountry`, `byVenue`, `byGroundAssist`, `byGroundScoring`, `byHome`, `byInningsNo`, `byChase`, `byYear`, `byPosition`): every dismissal counts, as in `overall`.
  - About the ball faced (`byType`, `byFamily`, `byPhase`, `byEntry`, `byTypePhase`, `byBallInOver`, `byBallsFaced`, `byBallBefore`, `vsBowler`): only dismissals while facing count. A run-out at the other end is in none of them, so their averages run slightly above the career average. Claims compare each kind with a career figure counted the same way. `vsBowler` is stricter: it counts only the wickets that bowler took.
- **Face to face** (`Aggregator._add_meetings`, shown by `web/src/lib/duel.ts`).
  - A meeting is one batter against one bowler in one innings. Super overs are left out, as everywhere.
  - A ball faced is any ball but a wide; a no-ball counts. Runs are off the bat. A dot is a ball faced from which nobody scored, extras included.
  - A wicket is one credited to the bowler, so never a run-out. A stumping off a wide counts, without a ball faced.
  - `duels` is part of a format's payload, and a player has one only in a format where they faced 60 balls, bowled 240 or took 5 wickets. The site reads a pair from the batter's side. In a format where the batter has none, it takes the totals from the bowler's `bowledTo` (without the innings); where neither has one, the meetings are not shown.
  - **Expected dismissals.** For each format, the runs scored divided by `batter average × bowler average ÷ format average`. The batter's average is against every bowler and the bowler's against every batter, both from `duels`. Each is steadied with 10 wickets at the format's average, which is batting runs over bowlers' wickets, summed over `career_stats` for the formatKey. The formats are then added up.
  - **Who is on top.** Nobody below 60 balls. A side is on top when the tail of a Poisson count with the expected mean, at the actual number, is below 0.1. Otherwise it has a slight edge when `(expected + 0.5) / (actual + 0.5)` is 1.25 or more (batter) or 0.8 or less (bowler), and the rest is even. The rate of scoring plays no part. It describes the past only: in 4,774 pairs of the 27 Dec 2026 preview, whoever was ahead in the first half of the meetings did hardly any better in the second.
- **Fielding** (`pipeline/fielding.py`, shown by `web/src/lib/fielding.ts`).
  - Catches, stumpings and run-outs are the names in `wickets[].fielders[]`, without substitutes and super overs. Caught and bowled is a catch of the bowler's. Everyone named in a run-out is credited. A dismissal without a name is credited to nobody, so a count can be short.
  - **Keepers** are players whose listed role starts with "Wicketkeeper", or who have no listed role and a stumping. Someone listed as anything else with a stumping has done both jobs: `keeper` is false and `rank` null. Cricsheet does not record who kept in a match.
  - **Rank.** Per innings in the field, from 50 innings, among at least 20 players of the same job and formatKey: catches for fielders, catches and stumpings for keepers.
  - Lists and leaders take the higher of our count and Wikipedia's where the fuller record is shown (§4.3). Drops, runs saved and fielding positions are not in the data, so there is no map of where a player fields.
- **Bowling-type rows.**
  - Only balls from bowlers whose type is known, and wickets credited to the bowler.
  - Batting (`battingVsType`): balls faced and the batter's runs. Bowling (`bowlingByType`): legal balls and the runs charged to the bowler.
- **Recent window (`TeamFormat.recent`).**
  - `to` is the newest start date in the whole build, `from` the same day `config.TEAM_RECENT_MONTHS` (24) months earlier; both days count. The clock is never read, so the same archives give the same file.
  - A match belongs by its start date. Every section is worked out again from those matches alone.
- **Ground ratings** (`pipeline/grounds.py`), per ground and formatKey.
  - Cricsheet records nothing about pitches. These are ratings of results, and the site must say so wherever they appear.
  - `assistIndex`: (pace average / spin average) at the ground, over the same ratio at the typical ground (the geometric mean of the grounds' ratios, weighted by sample). Not adjusted for who bowled.
  - `scoringIndex`: runs scored there, over the runs the same teams would usually make from as many balls in those years, over the same figure at the typical ground. Usual runs per ball are a rate for the year (with one year either side) times a factor for the batting side, the bowling side and the ground, fitted together. By years alone, 40 of the 50 rated men's T20I grounds that mostly host full members came out high-scoring, only because most T20Is are now between weaker sides; allowing for the teams, 13 do.
  - Both are shrunk towards 1 on the log scale: `ratio ** (n / (n + k))`. The label takes a side at `cut` or above, or at `1/cut` or below. The assist sample `n` is `Wp·Ws/(Wp+Ws)`, from the pace and spin wickets, so 20 is 40 of each; the scoring sample is matches.
  - A formatKey is rated only where labels made from half of each ground's matches hold up in the other half. "Later" columns: labels from each ground's earlier matches, checked on its later ones. *Right side* counts the labelled grounds whose later figure fell on the labelled side of the norm; *gap* is the later figure at grounds labelled spin (high) over that at grounds labelled pace (low); *p* is how often shuffled grounds gave a gap as large (1,000 shuffles). "Halves" is the same over 40 random halvings.

    | formatKey, index | k | gate | cut | Later: right side | Later: gap | Later: p | Halves: right side | Halves: p | Labels, all matches |
    |---|---|---|---|---|---|---|---|---|---|
    | test-m assist | 75 | 20 | 1.07 | 22 of 27 | 1.44 | <0.001 | 83% | <0.001 | 21 spin, 27 even, 20 pace |
    | odi-m assist | 110 | 20 | 1.07 | 7 of 10 | 1.46 | 0.009 | 70% | 0.002 | 7 spin, 85 even, 9 pace |
    | t20i-m assist | 110 | 20 | 1.07 | 8 of 11 | 1.20 | 0.125 | 71% | 0.002 | 18 spin, 99 even, 15 pace |
    | odi-m scoring | 20 | 8 | 1.04 | 7 of 8 | 1.10 | 0.031 | 92% | <0.001 | 9 high, 80 par, 10 low |
    | t20i-m scoring | 4 | 8 | 1.04 | 40 of 46 | 1.16 | <0.001 | 88% | <0.001 | 37 high, 66 par, 36 low |
    | t20i-w scoring | 4 | 8 | 1.04 | 16 of 24 | 1.09 | 0.008 | 88% | <0.001 | 30 high, 40 par, 25 low |
    | *Tried, not rated:* test-m scoring (runs per wicket) | 25 | 8 | 1.04 | 3 of 8 | 1.03 | 0.386 | 64% | 0.028 | none given |
    | *Tried, not rated:* t20i-w assist | 110 | 20 | 1.07 | 2 of 5 | 1.09 | 0.333 | 69% | 0.060 | none given |
    | *Not rated:* odi-w and test-w, both indexes | | | | too few to test | | | | | none given |

  - Full corpus of 10,177 matches to 21 December 2026. The constants were chosen with these figures in view, so the table is a consistency check, not a test on untouched data. Men's T20I assist is the weakest rating kept: its halves agree, but 11 grounds are too few for the later check to rule out chance.
  - To repeat it: `python scripts/analysis/ground_ratings.py dump --out innings.csv`, then `... report innings.csv` (needs the archives).
- **Claims about grounds** are made only for grounds that take a side: none about "even" or "par".
- **VenueKey.**
  - The ground name before the first comma.
  - When that name occurs in more than one normalised city, `|<city>` is appended.
  - An alias table in `venues.py` folds spelling variants: Bangalore/Bengaluru, Chittagong/Chattogram, Port Elizabeth/Gqeberha, Mirpur/Dhaka, Dharmasala/Dharamsala, and island names to cities.
  - The web never recomputes it.

---

## 2. Postgres schema (Drizzle, `web/src/db/schema.ts`)

Conventions:
- camelCase in TypeScript and snake_case in SQL (the existing pattern).
- `liveMatches`, `syncLog` and every `attr*` column are deleted.
- drizzle-orm 0.45.2 has no `bytea` builder (checked: `pg-core/columns` has none), so `bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" })`.

```
enums  gender(male,female)  format(test,odi,t20i)  discipline(batting,bowling)
       format_key(test-m,odi-m,t20i-m,test-w,odi-w,t20i-w)

players                                    PK id
  id serial | source_id text NOT NULL UNIQUE (Cricsheet person id) | slug text NOT NULL UNIQUE
  name text NOT NULL (the name to show) | scorecard_name text NULL (Cricsheet's; migration 0003)
  full_name text | gender gender NOT NULL | country text
  teams text[] NOT NULL default '{}' | team_ids text[] NOT NULL default '{}'
  role text | batting_hand text | bowling_type text | cricinfo_id text | born text
  debut date | last_played date | sample_balls int NOT NULL
  photo_thumb_url, photo_page_url, photo_author, photo_license, photo_license_url text NULL   -- §1.4 PlayerPhoto; migration 0001
  photo_ratio real NULL                                -- width over height; migration 0003
  record jsonb NULL                                    -- §1.4 career record from Wikipedia; migration 0002
  bio jsonb NULL                                       -- §1.4 PlayerBio; migration 0003
  overall_rating real NULL | form_index real NULL      -- reserved, unpopulated; never rendered
  content_hash text NOT NULL | updated_at timestamptz NOT NULL default now()
  idx (gender, last_played)

career_stats   -- one row per player x formatKey     PK (player_id, format_key)
  player_id int FK players ON DELETE CASCADE | format_key format_key | matches int
  bat_innings, not_outs, runs, balls, outs, highest, hundreds, fifties, fours, sixes, dots int NULL
  highest_not_out bool NULL | bat_avg real NULL | bat_sr real NULL
  bowl_innings, bowl_balls, runs_conceded, wickets, maidens, bowl_dots, four_wkts, five_wkts int NULL
  best_wickets int NULL | best_runs int NULL | bowl_avg real NULL | bowl_econ real NULL | bowl_sr real NULL
  strengths smallint | weaknesses smallint
  stats_hash text NOT NULL | analysis_hash text NOT NULL     -- drive incremental import (§3)

fielding       -- catches, stumpings, run-outs and rank (§1.4); migration 0004     PK (player_id, format_key)
duels          -- who faced whom (§1.4 Duels); migration 0003     PK (player_id, format_key)
  player_id int FK players ON DELETE CASCADE | format_key format_key
  faced json NOT NULL | bowled_to json NOT NULL          -- json, not jsonb: keeps the order, only read whole
  content_hash text NOT NULL

innings        -- no PK; replaced per (player_id, format_key)
  player_id int FK CASCADE | format_key | discipline | match_id text NOT NULL | played_on date NOT NULL
  opponent text NOT NULL | innings_no smallint NULL
  batting: runs, balls_faced, fours, sixes, position smallint NULL | out bool NULL | chase bool NULL
           dismissal text NULL | dismissed_by_id text NULL
  bowling: balls_bowled, runs_conceded, wickets, maidens smallint NULL
  idx (player_id, format_key)              -- venue/country dropped: join matches on match_id

yearly_stats                                PK (player_id, format_key, year)
  player_id | format_key | year smallint | bat_innings, runs, balls, outs, fours, sixes int NULL
  bowl_innings, bowl_balls, runs_conceded, wickets int NULL

splits         -- no PK; replaced per (player_id, format_key)
  player_id | format_key | discipline | dimension text | subject text | label text NULL (names for vsBowler/vsBatter)
  balls int NOT NULL | runs int NOT NULL | outs int NULL | wickets int NULL | dots int | fours int | sixes int | innings smallint NULL
  idx (player_id, format_key)
  dimension: batting type|family|phase|entry|typePhase|opposition|country|venue|groundAssist|groundScoring|home|inningsNo|chase|position|vsBowler
             bowling hand|handPhase|batOrder|phase|opposition|country|venue|groundAssist|groundScoring|home|inningsNo|vsBatter      (overall -> career_stats, byYear -> yearly_stats)
  derived values (avg, sr, econ, dot%, boundary%) are computed in web/src/lib/metrics.ts, not stored

traits                                      idx (player_id, format_key)
  player_id | format_key | kind text | rank smallint | claim_id text | discipline | dimension_key | dimension
  subject_key | subject | metric | metric_label | value real | baseline real NULL | cohort_median real
  percentile real | balls int | confidence text | higher_is_better bool | text text

profile_dimensions                          idx (player_id, format_key)
  player_id | format_key | axis text | label text | discipline | value real | percentile real | balls int

dismissal_counts                            idx (player_id, format_key)
  player_id | format_key | discipline | kind text ('how'|'byType'|'wicketKind') | subject text | count int

teams                                       PK id
  id text ('india-w') | name text | gender gender | label text | first_match date | last_match date
  matches int | bio jsonb NULL (§1.7 TeamBio; migration 0003) | content_hash text           idx (gender, name)

team_summaries                              PK (team_id, format_key)
  team_id text FK teams CASCADE | format_key | matches, won, lost, tied, drawn, no_result int | win_pct real NULL
  first_date date | last_date date | detail jsonb NOT NULL ($type<TeamFormatDetail>: §1.7 minus record/span)
  content_hash text

venues                                      PK key
  key text | name text | city text | country text | formats jsonb | content_hash text

matches                                     PK id
  id text | gender | format | format_key | match_type_number int NULL | start_date date | end_date date | season text
  event_name, event_stage, event_group text NULL | event_match_number smallint NULL
  venue text | venue_key text | city text NULL | country text NULL
  team1_id, team1, team2_id, team2 text NOT NULL      -- no FK to teams (simpler upsert order)
  toss_winner text NULL | toss_decision text NULL
  result_type text | winner_id text NULL | winner text NULL | margin_runs smallint NULL | margin_wickets smallint NULL
  margin_innings bool | method text NULL | eliminator text NULL | result_text text NOT NULL
  player_of_match jsonb | innings jsonb ($type<Match["innings"]>) | scheduled_overs smallint NULL
  missing text[] | has_replay bool | featured_rank smallint NULL | content_hash text
  idx (end_date DESC, id) | (format_key, end_date DESC) | (team1_id, end_date DESC) | (team2_id, end_date DESC)

match_replays                               PK match_id
  match_id text FK matches ON DELETE CASCADE | gz bytea NOT NULL (the .json.gz file as is)
  bytes int (uncompressed) | balls int | content_hash text (sha256 of gz)

win_models                                  PK format_key   (odi-*, t20i-* only)
  format_key | model jsonb (maxBalls, theta, features, resources, dispersion, resourceParams, firstInningsWin, par)
  venues jsonb | validation jsonb | golden jsonb | matches int | half_life_years real NULL
  holdout_from date | content_hash text | updated_at timestamptz

dataset_meta   -- one row per import run; the "active" dataset is the latest status='complete'
  id serial PK | build_id text | schema_version smallint | source_fingerprint text | status text
  started_at timestamptz | finished_at timestamptz NULL | generated_at timestamptz
  manifest jsonb (formats, phases, bowlingTypes, thresholds, sources, provenance) | cohorts jsonb
  counts jsonb | changes jsonb | error text NULL       idx (status, finished_at DESC)
```

**JSON to table mapping**

| Source | Tables | Key | Replace unit |
|---|---|---|---|
| `players.json` and `players/<slug>.json` `.meta` (including `photo`), `.record` and `.bio` | players | source_id | row when `content_hash` differs |
| `formats.<fmt>` without duels, strengths, weaknesses and profile | career_stats, innings, yearly_stats, splits, dismissal_counts | (player_id, format_key) | all five when `stats_hash` differs |
| `formats.<fmt>` strengths, weaknesses and profile | traits, profile_dimensions | (player_id, format_key) | both when `analysis_hash` differs |
| `formats.<fmt>.fielding` | fielding | (player_id, format_key) | row when `content_hash` differs |
| `formats.<fmt>.duels` | duels | (player_id, format_key) | row when `content_hash` differs |
| `teams/index.json` and `teams/*.json` (including `bio`) | teams, team_summaries | id; (team_id, format_key) | row hash |
| `venues.json` | venues | key | row hash |
| `matches.json` and `replays/index.json` | matches (featured_rank) | id | row hash |
| `replays/<id>.json.gz` | match_replays | match_id | sha256 of the file |
| `winprob.json` | win_models | format_key | row hash |
| `manifest.json` and `cohorts.json` | dataset_meta | new row per run | |

Field details:
- **players.photo_\*:** from `meta.photo` (or the index row's `photo`). A player without a photo has no `photo_*` keys in the hashed row, so their `content_hash` is the same as before photos existed; a new, changed or removed photo changes it. `bio` and `record` are left out in the same way.
- **innings:**
  - `m`→match_id, `d`→played_on, `vs`→opponent, `inn`→innings_no.
  - Batting: `r`→runs, `b`→balls_faced, `f4`, `f6`, `out`, `pos`, `chase`, `how`→dismissal (`""`→null), `byId`→dismissed_by_id.
  - Bowling: `b`→balls_bowled, `r`→runs_conceded, `w`, `md`.
  - `g` and `c` are not stored.
- **yearly_stats:** counts come from `byYear`; innings per year come from counting the innings arrays.
- **career_stats:** comes from `overall`, `milestones` and sums over the innings (maidens).

---

## 3. Import and refresh

### 3.1 Refresh workflow (`.github/workflows/refresh.yml`)

The step numbers below are the ones the comments in `refresh.yml` cite. Steps 4 (`npm ci`) and 7 (`db:migrate`) are split: their first halves run early, before the fetch.

1. **Triggers:** `schedule: "23 */6 * * *"` (UTC; daily `"23 4 * * *"` until 25 Dec 2026) plus `workflow_dispatch` with inputs `force` (bool, default false) and `import` (bool, default true). Scheduled runs import and never force. Concurrency group `refresh`, no cancelling. Timeout 90 minutes.
   - **Plan.** `scripts/ci/refresh-plan.sh` runs first. It decides which steps may run (`fingerprint`, `build_mode`, `winprob`, `replays`, `golden`, `migrate`, `check_fingerprint`, `import`, `revalidate`, `node`) and writes a table of reasons to the run summary. `build_mode` is `genders` now that `build --genders` exists, so the legacy single-gender build steps in the workflow are switched off.
   - **Early web steps.** `npm ci`, then `npm run db:migrate` (idempotent). Migrate runs on every run that may import, even when the archives turn out to be unchanged; it is skipped when `import=false` or the `DATABASE_URL` secret is missing.
2. `python -m pipeline fetch --refresh --no-mirror --formats test odi t20i` fetches from cricsheet.org. The mirror has no women's data and stops at 2026-06-28 (R2).
3. `python -m pipeline fingerprint --out data/out/fingerprint.json`.
4. `npm run check-fingerprint -- ../data/out/fingerprint.json` compares against the latest complete `dataset_meta.source_fingerprint` and prints `changed` or `unchanged`. If unchanged, steps 5 to 8 are skipped and the run ends successfully with an "Unchanged, skipped" notice. The check is skipped (so everything is rebuilt) when `force=true`, when `import=false`, or when `DATABASE_URL` is missing.
5. Build, then check the replays in Python:
   - `python -m pipeline build --genders male female --photos --records`. Whatever the order of the flags, the records step runs before the photos step, because an infobox also names the picture it shows. `--photos` adds player photos (§1.4, `DATA_SOURCES.md` §3) with one Wikidata query and about one Commons call per 50 files, at most two files a player. The answers are cached in `.cache/photos/photos.json` for six days; `actions/cache` keeps that directory under the key `player-photos-v<cache version>-<ISO week>` (restore-keys `player-photos-v<cache version>-`), restored before the build and saved after it, both allowed to fail. The first run of a week starts from the newest earlier cache, refreshes it and saves it; later runs that week reuse it and make no requests. An outage means cached photos or none, never a failed build. The build log has two summary lines for photos, copied to the run summary, and any Wikidata or Commons failure also becomes a warning:
     - `photos: N players with a cricinfo id, M matched on Wikidata, I with an image, K accepted (licences: CC BY-SA 4.0 n, …), W of them wide, J rejected (GFDL n, file missing on Commons n [File:…; up to 3 examples], …)[, U without Commons metadata]`. Reasons other than a licence (file missing, invalid title, no thumbnail, no licence given) name up to 3 example files. Commons calls count every request, including the repeats for files answered without a thumbnail.
     - `photos: wikidata <queried, n ESPNcricinfo ids | cached from <date> | unavailable (…)>; commons C calls (F failed), X files fetched, Y from the cache[ (Z older than 6 days)][; skipped: …]`
     - `--records` adds the career records (`DATA_SOURCES.md` §4), the shown names, the biodata of players and teams and the awards (`DATA_SOURCES.md` §6), with two Wikidata queries and one Wikipedia call per 50 articles. The answers are cached in `.cache/records/records.json`: 20 hours for national sides and for players active in the last 120 days, six days for the other players and the Wikidata lists. `actions/cache` keeps the directory under `career-records-v<cache version>-<date>`, with restore-keys as for the photos. Its `records:` lines go to the run summary:
       - `records: N players, M matched to a Wikipedia article, K with international figures in the infobox[; skipped: …]`
       - `records: wikidata <queried, n players | cached from <date> | unavailable, …>; C calls (F failed), A articles read, the rest cached`
       - `records: biodata of P players and S of T sides; awards of W players`
       - `biodata: of P players, n cap left out, n date put right, …` (in the build log only): what the checks of §1.4 `bio` changed.
       - `records: N players compared; formats: fuller n, agrees n, …`, then one line for each of the first 40 disagreements.
     - The cache versions are `CACHE_VERSION` in `pipeline/photos.py` (3) and `pipeline/records.py` (6). They are part of the cache keys, so raising one starts an empty cache and the next build asks for everything again.
   - `python -m pipeline winprob --genders male female`
   - `python -m pipeline replays --all --genders male female`
   - `python -m pipeline verify-replays --data data/out` checks every replay against the rest of the build (§1.9): innings totals, wickets, legal balls and penalty runs against `matches.json`, bowler figures against the player files, and team top bowlers against the replays summed. It lists the first mismatches and fails the run.
   - `python -m pipeline audit --data data/out` is the fact check (`DATA_SOURCES.md` §5): it works every total out again, stops the run on one wrong sum, and writes the outcome to `manifest.json`.
   - `scripts/ci/volume_summary.py` writes the build's size to the run summary (it always runs once a build was attempted).
6. Check the TypeScript side against the new build:
   - `WINPROB_FILE=../data/out/winprob.json npm run test:golden` checks the TypeScript port against all four models. This is the only place the women's models are checked.
   - `REPLAY_DATA_DIR=../data/out npm run test:replays` plays every replay through the TypeScript replay engine and checks its scorecard against `matches.json` and the player files.
7. `npm run import -- --data ../data/out` (`db:migrate` already ran in step 1). The output goes through `scripts/ci/redact.py`, which masks `DATABASE_URL`, into `data/import-report.txt`.
8. `curl -fsS --retry 3 -X POST "${SITE_URL%/}/api/revalidate" -H "x-revalidate-secret: $REVALIDATE_SECRET"`. Skipped unless the import ran and both `REVALIDATE_SECRET` and `SITE_URL` are set.
9. With `import=true`, upload `manifest.json`, `fingerprint.json` and the import report as `refresh-report-<run id>`, kept for 14 days. With `import=false`, the run skips steps 4, 7 and 8 (and the migration) and uploads all of `data/out*` as `data-out-<run id>` instead, kept for 3 days, so the real build can be inspected.

On 9 Nov 2026 (run 42620030605), both replay checks passed on the full build: 10,009 replays, 21,432 innings and 116,443 bowling innings in Python, and 109,118 bowling innings in TypeScript.

Secrets and variables:
- GitHub secret `DATABASE_URL`: the Neon **direct** URL, which advisory locks and DDL need.
- GitHub secret `REVALIDATE_SECRET`; GitHub variable `SITE_URL`.
- Vercel `DATABASE_URL`: the Neon **pooled** URL; plus `REVALIDATE_SECRET`.

If any step fails, the import never starts or stops at a batch boundary, and the site keeps serving its current data.

### 3.2 Importer (`web/scripts/import/index.mjs`, Node and `pg`)

0. Load the manifest. Require `schemaVersion === 2` and `provenance.dataset === "live"`. Take `pg_try_advisory_lock(4242)` or exit. Insert a `dataset_meta` row with status `running`.
1. **Shrink guard.** If the player or match count of any formatKey falls more than 5% below the last complete run, abort (override with `--allow-shrink`).
2. **Reference data, in one transaction:** upsert teams, venues, matches, team_summaries and win_models with `INSERT … ON CONFLICT (pk) DO UPDATE … WHERE t.content_hash IS DISTINCT FROM excluded.content_hash`. Unchanged rows are not rewritten.
3. **Players, in batches of 50 per transaction.**
   - Before the first batch, preload `career_stats(player_id, format_key, stats_hash, analysis_hash)`, which is about 8K rows.
   - Upsert `players` by `source_id`, using `RETURNING id`.
   - For each player-format whose `stats_hash` differs: delete and re-insert innings, yearly_stats, splits and dismissal_counts.
   - For each whose `analysis_hash` differs: delete and re-insert traits and profile_dimensions.
   - Then upsert `career_stats`.
   - Upsert the `fielding` row the same way as the `duels` row below.
   - Upsert the `duels` row where its own `content_hash` differs (also preloaded), so a change in the match-ups rewrites nothing else.
   - Inserts are multi-row, at most 1,000 rows per statement, which keeps well under Postgres's 65,535 bind-parameter limit.
   - After every 1,000 changed player-formats, run `VACUUM (ANALYZE)` on the churned tables outside a transaction, so freed space is reused and peak bloat stays near 1.2x.
   - Hashes are sha1 of stable-stringified JSON (keys sorted).
4. **Replays.** Upsert files whose sha256 differs, 200 per transaction.
5. **Deletions, in one transaction:** players not in `players.json` (cascades), player-formats that are no longer present, matches, teams, venues and models that are no longer present (cascades replays).
6. Update `dataset_meta`: status `complete`, `counts`, `changes` (inserted, updated and deleted per table) and `finished_at`. Keep the last 30 rows.
7. Run `ANALYZE` and print `pg_total_relation_size` per table and `pg_database_size()`. Exit non-zero if the database is over `--budget-mb` (default 400).

### 3.3 Guarantees

- **No half-empty site.** Every player, team and match is replaced atomically, so a reader sees a complete set of rows from exactly one build. Different entities can come from different builds only during the import window, which should be about a minute for a daily change (unverified until measured).
- **Idempotent.** Re-running on the same `data/out` changes 0 rows; CI asserts this.
- **Resumable.** After a crash, a re-run only redoes rows whose hashes still differ.
- **Single writer.** The advisory lock and the workflow concurrency group prevent two imports at once.

### 3.4 Alternatives rejected

- **Staging schema then rename.** It needs two full copies (about 2 × 170 MB) plus the history of writing a whole copy, which comes to roughly 600 MB at peak (§6). That is over the 0.5 GB cap.
- **Dataset version column.** Same doubling, and the table files stay at about 2x after the old version is deleted.

If the measured database ends up under about 150 MB, and Neon history turns out not to count towards the cap, the schema swap becomes a valid drop-in replacement for steps 2 to 5.

### 3.5 Migrations and caching

- **Migrations.**
  - `drizzle-kit generate` writes `web/drizzle/*.sql`, which is committed.
  - `drizzle-kit migrate` runs in `refresh.yml` and in a `migrate` job on pushes to `main` that touch `web/drizzle/**`.
  - Changes follow expand then contract: add columns first, deploy readers, drop columns later. Each step is its own pull request, because a deployment does not wait for the migrate job.
- **Caching (Next 16 without Cache Components; checked against the bundled docs).**
  - Data functions are wrapped in `unstable_cache(fn, key, { tags: ["dataset"], revalidate: 86400 })`. Every key ends with `SHAPE` (`lib/data/cache.ts`), which is raised when a cached result changes shape: the cache outlives a deployment.
  - Pages without search params set `export const revalidate = 86400`.
  - The "Last checked" time has its own tag, `source-check`. A refresh that finds Cricsheet unchanged records the time in `dataset_meta.counts.sourceCheckedAt` and calls `POST /api/revalidate?only=check`, which drops only that tag. If the cached data is older than the newest import, because an earlier call failed or its run stopped first, that call revalidates everything.
  - `POST /api/revalidate` calls `revalidateTag("dataset", "max")` (Next 16's two-argument form) and `revalidatePath("/", "layout")`.

---

## 4. Web route map

### 4.1 Pages

| Route | Owner (phase 1) | Shows | Queries (all indexed) |
|---|---|---|---|
| `/` | B | Coverage per formatKey, latest 8 results, featured replays, run, wicket, catch and wicketkeeping leaders with a Men/Women toggle | `getDatasetMeta`, `getLatestResults({limit:8})`, `listReplayable({featured:true})`, `getLeaders(fk, metric, 8)`: `career_stats JOIN players WHERE format_key=$1 ORDER BY runs DESC LIMIT 8` |
| `/players?q&gender&format&team&role&sort&page` | B | Paginated table (50 rows); a search accepts either name, then near ones (§4.3); `role=wicketkeeper` shows catches, stumpings and both per innings in place of bowling | `listPlayers`: `players JOIN career_stats` filtered, `ORDER BY <sort> LIMIT 50 OFFSET n`, `count(*) OVER()`. "All formats" uses `SUM … GROUP BY p.id`. Innings are never loaded. |
| `/players/[slug]?f=odi` | B | Header (gender, teams, debut and last match, "since <first date>" coverage note); overall career (batting and bowling totals over every format from summed counts, `lib/career.ts`, with a row per format and runs or wickets per year); in every format: the latest matches, biodata and awards, fielding or wicketkeeping (catches per match, rank, by format), and the opponents met most, each opening the face to face; strengths and weaknesses with value, baseline, cohort median, percentile and balls; over by over, a heat map of when the player bats, scores and gets out, or bowls, concedes and takes wickets (`lib/overs.ts`; when, not where: there is no ball tracking); percentiles, batting and bowling apart; matchups by type, family, phase, type×phase and stage of innings; opposition, venue, country, home, chase and position tables; head-to-heads; career by year; recent innings, each linking its match, and form; dismissals | `getPlayerProfile`: 1 + 7 parallel queries `WHERE player_id=$1 [AND format_key=$2]`; innings `JOIN matches` for venue. `getCareerYears`: `yearly_stats` for all formats, only when a chart needs it. `getLatestMatches`, `getPlayerBreakdown`, `getFielding`, `getRivals` |
| `/compare?a&b&f` | B | Two players side by side, over every format or one (`f`): face to face with every meeting; batting and bowling, each with career figures, by format, by year and in the same situations; how they got out; percentiles in one format, batting and bowling apart, with a note when the genders differ (different cohorts); biodata. `a` and `b` are slugs or typed names; the form also sends `aid` and `bid`, the slugs behind the names it showed | `getPlayerSummary` ×2 (career_stats and profile_dimensions; twice more for the percentiles' format), `getFaceToFace`, `getPlayerBreakdown` ×2, `getCareerYears` ×2; `searchPlayers` for a typed name |
| `/strategy?mode=player\|team&…` | B | Dossiers built only from traits, splits and team summaries; every line carries its number and sample size | `buildPlayerDossier(slug, fk)`, `buildMatchupPlan(teamId, oppId, fmt)` |
| `/strategy?mode=out&p&f` | B | "Get a player out": what has got one batter out in one format. A plan in at most six steps, then grounds, bowling, moments of the innings, ways out, bowlers, countries and opponents, each beside similar batters. The rules are in `lib/getout.ts`: what counts as hard, and when a gap is called clear. `p` is a slug or a typed name. Not streamed, so it reads without JavaScript | `getGetOut(slug, fmt)`, `searchPlayers` for a typed name |
| `/strategy?mode=face&p&f` | B | "Face a bowler", for the batting side: getting through the first 20 balls (from all similar bowlers, pace or spin; from all bowlers when the style is not known), the phase to score in, the hand to send in, grounds, how the wickets come and who has done well. The rules are in `lib/face.ts`: every part is set against what similar bowlers do there, scaled to this bowler's record | `getFace(slug, fmt)`, `searchPlayers` for a typed name |
| `/strategy?mode=beat&opp&team&f&period` | B | "Beat a team": one plan for a whole side from its present players' records added up (`lib/beat.ts`), a card per batter and per bowler with the top of their own plans, with `team` the meetings of both sides' players, and when the side wins. Prints as a handout. The side is everyone who batted or bowled in at least two of its last ten matches | `getSide(teamId, fmt)` ×1-2, `getSideMeetings` ×2, `getTeam` |
| `/teams?gender` | B | Teams grouped by gender, with records per format | `listTeams`: `teams JOIN team_summaries` |
| `/teams/[teamId]?f=` | B | About the team in every format (world titles, team facts, finals, most player-of-the-match awards), then every section of §1.7 plus recent results | `getTeam`: a team_summaries row plus `matches WHERE (team1_id=$1 OR team2_id=$1) AND format_key=$2 ORDER BY end_date DESC LIMIT 10`; `getTeamAbout` |
| `/teams/[teamId]/vs/[oppId]?f=` | B | Head-to-head summary and every match between the two | `getHeadToHead` |
| `/matches?gender&format&team&year&page` | B | Index of all matches | `listMatches` (index on format_key, end_date) |
| `/matches/[id]` | C | Header, result, toss, player of the match, innings totals, full scorecard and worm built from the replay, win-probability curve when eligible, link to the replay | `getMatch`, `getReplay`, `getWinModel` |
| `/live` | C | Latest 12 results (filter chips); "Replay a match" (featured plus recent limited-overs); an explanation of what "live" means here and the date the data runs to | `getLatestResults`, `listReplayable`, `getDatasetMeta` |
| `/live/[matchId]` | C | Replay player: scoreboard, ball ticker, controls (play, pause, 1×/5×/20×, step ball or over, scrubber), win probability and curve so far, projected score with 80% band, par (venue par with match count, otherwise format par), required rate, matchup card, both XIs with their top strength and weakness | `getMatch`, `getReplay`, `getReplayContext` |
| `/search?q` | B | Everything a search finds, grouped: two teams together, teams, players, matches and pages of the site. The box in the header (and on the home page) suggests the same from `/api/search` and leads here on Enter or without JavaScript. How the words are read is in `lib/search.ts`; near spellings ("kholi") in `lib/fuzzy.ts` | `searchSite(q)` |
| `/method` | E (copy from F) | Sources, Cricsheet credit, names, biodata and photos, thresholds, cohorts, percentiles, fielding, face to face, win-prob validation per formatKey, coverage | `getDatasetMeta`, `getWinModel` |

Every route segment has `loading.tsx`, `error.tsx` and, where it applies, `not-found.tsx`. `/strategy` has no `loading.tsx`: it streams its two older tabs itself, and sends the other three whole.

**What was tested before the plans were allowed to say it** (27 Dec 2026, on the 348 players of the preview build; chi-squared over degrees of freedom of each player's dismissals against what similar players do, so luck alone gives 1):

| Batters, records of 1,000 balls | | Bowlers, records of 1,000 balls and 20 wickets | |
| --- | --- | --- | --- |
| Balls faced so far | 1.31 | Kind of ground | 1.32 |
| Pace or spin | 1.16 | Hand of the batter | 1.20 |
| The ball before | 1.04 | How long the batter has been in | 1.03 |
| Type of bowling | 1.03 | The ball before | 1.02 |
| Ball of the over | 1.01 | Phase | 1.01 |
| | | Over of the spell | 0.98 |
| | | Ball of the over | 0.96 |

Where the figure is close to 1, players differ only as much as luck would make them. The plans therefore never mark a ball of the over, or a stage at which one bowler takes more wickets; for bowlers those counts are not even exported. Runs are different: a bowler's economy by phase (2.4) and by hand (4.1) does differ from others', but it also swings about twice as much from innings to innings as ball-by-ball luck, so `lib/face.ts` doubles the variance (`SWING`). For a whole side (`lib/beat.ts`, 28 sides), wickets dealt out at random give a clear weakness against a kind of bowling in 7% of sides, the real records in 36%.

### 4.2 API routes

| Route | Owner | Returns |
|---|---|---|
| `GET /api/health` | B | `{ ok, dataset: { buildId, generatedAt, importedAt, checkedAt, ageHours, stale } }`; `stale` when `checkedAt` is over 72 hours old |
| `GET /api/meta` | B | Public subset of the active `dataset_meta` row |
| `GET /api/players`, `/api/players/[slug]` | B | `listPlayers`, `getPlayerProfile` |
| `GET /api/players/search?q=` | B | `searchPlayers`: `{ hits, loose }`, at most 8 players, for the search box. Nothing below 2 characters. The CDN keeps an answer for a day |
| `GET /api/search?q=` | B | `searchSite`: `{ hits, loose }` for the search box in the header: teams, players, matches and pages; kept by the CDN for under an hour (`lib/cdn.ts`), since a refresh cannot clear it |
| `GET /api/photo/[slug]?v=&s=` | B | The player's photo, fetched from Wikimedia Commons (`web/src/lib/photo.ts`), because Commons answers some browsers with HTTP 429. Only files stored for our players, and only from Wikimedia's hosts, so it is no open proxy. `v` is a fingerprint of the file, so a new photo gets a new address; `s=120` asks for the 120 px size. The CDN keeps a photo for 30 days and browsers for 7. When Commons refuses, times out (8 seconds) or sends no usable image: a 302 to the file itself, not cached. No photo: 404 |
| `GET /api/teams`, `/api/teams/[teamId]` | B | `listTeams`, `getTeam` |
| `GET /api/matches`, `/api/matches/[id]` | B | `listMatches`, `getMatch` |
| `POST /api/revalidate` | B | Checks the `x-revalidate-secret` header, then revalidates (§3.5) |
| `GET /api/replays/[id]` | C | Replay JSON, gunzipped on the server (whether Vercel passes `Content-Encoding` through is unverified, so it isn't relied on); `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800` |
| `GET /api/replays/[id]/context` | C | `getReplayContext` |
| `GET /api/models/[formatKey]` | C | `getWinModel` |

Deleted: `/api/live`, `/api/sync`, `/api/strategy`, `lib/live.ts`, `lib/seed.ts`, `lib/seed-data.ts`, `lib/analytics.ts`, `components/LiveTicker.tsx`, `app/live/LiveBoard.tsx`. Nav polling of `/api/live` goes too.

### 4.3 Data-layer signatures (`web/src/lib/data/*.ts`, owned by B and used by C and E)

```ts
listPlayers(q: { search?: string; gender?: Gender; format?: Fmt; teamId?: string; role?: string;
                 sort?: "runs"|"wickets"|"batAvg"|"batSr"|"bowlAvg"|"econ"|"name"; page?: number; pageSize?: number })
  : Promise<{ rows: PlayerListRow[]; total: number; page: number; pageSize: number; minBalls: number | null; loose: boolean }>;
searchPlayers(q: string, limit?: number): Promise<{ hits: PlayerHit[]; loose: boolean }>;     // 8 unless asked
getPlayerProfile(slug: string, fmt?: Fmt): Promise<PlayerProfile | null>;
getPlayerSummary(slug: string, fmt?: Fmt): Promise<PlayerSummary | null>;
getCareerYears(slug: string): Promise<CareerYearRow[]>;        // runs and wickets per year, every format
getLatestMatches(slug: string, limit?: number): Promise<PlayerMatchRow[]>;                   // 6 unless asked, any format
getPlayerBreakdown(slug: string): Promise<PlayerBreakdown | null>;   // splits, dismissals and awards for Compare
getFaceToFace(slugA: string, slugB: string): Promise<FaceToFace>;    // { ready, aBatting, bBatting }
getRivals(slug: string, fmt?: Fmt): Promise<Rivals | null>;          // the opponents met most, by balls
getPhotoFile(slug: string): Promise<string | null>;                  // the file on Commons, for /api/photo
getLeaders(fk: FormatKey, metric: "runs" | "wickets", limit: number): Promise<LeaderRow[]>;
listTeams(gender?: Gender): Promise<TeamListRow[]>;
getTeam(teamId: string, fmt?: Fmt): Promise<TeamPage | null>;
getTeamAbout(teamId: string): Promise<TeamAbout | null>;            // biodata, finals, player-of-the-match awards
getHeadToHead(teamId: string, oppId: string, fmt: Fmt): Promise<{ summary: H2HRow | null; matches: MatchRow[] }>;
listMatches(q: { gender?: Gender; format?: Fmt; teamId?: string; year?: number; page?: number; pageSize?: number })
  : Promise<{ rows: MatchRow[]; total: number }>;
getLatestResults(q: { gender?: Gender; format?: Fmt; limit?: number }): Promise<MatchRow[]>;
getMatch(id: string): Promise<MatchRow | null>;
listReplayable(q: { featured?: boolean; gender?: Gender; format?: Fmt; limit?: number }): Promise<MatchRow[]>;
getReplay(matchId: string): Promise<Replay | null>;            // gunzip + JSON.parse
getWinModel(fk: FormatKey): Promise<WinModelJson | null>;
getDatasetMeta(): Promise<DatasetMeta | null>;
getReplayContext(matchId: string): Promise<ReplayContext | null>;

type ReplayContext = {
  formatKey: FormatKey; model: WinModelJson | null; datasetAsOf: string;
  thresholds: { minBallsSplit: number; minBallsBowledSplit: number };
  people: Array<{ id: PersonId; name: string; team: string;
    player: { slug: string; bowlingType: string | null; battingHand: string | null } | null;   // null if not in the dataset
    traits: { strengths: TraitRow[]; weaknesses: TraitRow[] };                                // top 2 each, this formatKey
    batting: { vsType: SplitRow[];          // dimension 'type', only types bowled in this match
               vsTypePhase: SplitRow[];     // only "<type>|<phase>" for those types
               vsBowler: SplitRow[] } }>;   // only bowlers in this match; rows below the gates omitted
};
```

**Searching for a player** (`searchSteps`) tries three things and stops at the first that finds anyone: every word typed appears in the shown name, the scorecard name, the full name or the title of the Wikipedia article; the surname with the same first letter before it ("Joy Root" finds Joe Root); the surname alone. `loose` says that one of the last two was needed.

**Before the first import with fielding**, `hasFielding` (`lib/data/ready.ts`) is false, whether the table is missing or empty: `getFielding` returns null, the fielding leaders are empty, and lists leave the columns out and sort by runs.

**Before the first import with match-ups**, `getFaceToFace` returns `ready: false` and `getRivals` null when the `duels` table does not exist yet, and the pages say that the meetings come with the next refresh. The other new columns have no such guard: the migration must run before the new site serves pages.

The `MatchRow`, `PlayerProfile` and other row types live in `web/src/lib/contract/db.ts`, created in Phase 0. The JSON types from §1 live in `web/src/lib/contract/pipeline.ts`.

### 4.4 Display rules (every stream)

- Splits are hidden below `thresholds.minBallsSplit` and `minBallsBowledSplit`. The UI shows "not enough balls" instead.
- Team win percentages are hidden below `teamMinMatches`; venue averages below `venueMinInnings`.
- Every claim shows its sample size.
- Cricsheet (ODC-By 1.0) is credited in the footer and on every data view, together with the "data as of" date.
- Biodata links its Wikipedia article and licence (CC BY-SA 4.0) and gives the day it was read. A list of small photos ends with the credits of every photo in it; the search box, which has no room for them, points to each player's page.
- A wide photo is shown whole, never cropped to the upright frame.
- Team lists come from Cricsheet `teams`. The `country` metadata is secondary.
- A player's main side is the national side they represented most often in the format and gender shown (over every format on the profile header), counted from the matches in which they have a stored batting or bowling innings. Composite sides (Asia XI, Africa XI, ICC World XI) always come after national ones. The pipeline's `teams` is alphabetical; the data layer orders it (`web/src/lib/teams/order.ts`), so `teams[0]` is the side to show.
- Win probability, projected score and par are shown only for `odi`/`t20i` matches whose `method` is null and whose scheduled and target overs are the full format. Otherwise the UI states why they are missing.
- Replays label player context as "career figures as of <dataset date>". It is hindsight for older matches.
- Replay scorecards split extras by kind (§1.9 ball `[9]`). Byes and leg byes run off a no-ball are byes and leg byes, in the extras and never in the bowler's figures; penalty runs are extras and never the bowler's.
- Every wicket of a ball counts in the replay's score, fall of wickets and partnerships (§1.9 ball `[10]`). A retirement (retired hurt or not out) is shown against the batter but never costs a wicket, and the ball ticker never shows it as one.

---

## 5. Work breakdown

### 5.0 Phase 0: scaffold (serial, about 1 hour, done by the orchestrator before fan-out)

1. Commit this file as `docs/ARCHITECTURE.md`.
2. Create `fixtures/data-out-v1/` (about 1.5 MB) from real v1 pipeline output:
   - From `/home/user/atharva9806/web/data/`: `manifest.json`, `cohorts.json`, `players.json` filtered to the players below, and the player files `v-kohli-ba607b88`, `rg-sharma-740742ef`, `ma-starc-3fb19989`, `a-zampa-14f96089`, `jm-anderson-d12143bf`, and `a-mishra-6b19d823` (a merged identity, kept as a regression case).
   - From `/tmp/claude-0/-home-user-atharva9806/ba3a875a-2168-5911-8364-1263a8d59dab/scratchpad/wp/`: `winprob.json`, `replays/{1384439,1415755,1144530}.json` and `replays/index.json`.
3. Create `web/src/lib/contract/{pipeline,db}.ts`, the types from §1 and §4.3.
4. Update `web/package.json`:
   - Add `vitest` as a dev dependency.
   - Scripts: `"test": "vitest run --passWithNoTests"`, `"test:golden": "vitest run src/lib/winprob/golden.test.ts"`, `"db:generate": "drizzle-kit generate"`, `"db:migrate": "drizzle-kit migrate"`, `"import": "node scripts/import/index.mjs"`, `"check-fingerprint": "node scripts/import/check-fingerprint.mjs"`.

**Contract-change rule.** §1, §2, §4.3, `web/src/lib/contract/**` and the fixture shapes change only in a PR that touches just those files and the fixtures, with A, B and C agreeing.

### 5.1 A: pipeline (Python)

**Owns:** `pipeline/**`, `tests/**`, `data/*.csv`, `fixtures/data-out/**` (generated).

**Can rely on:**
- Men's archives in `.cache/raw/cricsheet/`.
- Cricsheet-shaped fixtures in `tests/fixtures.py`; add female and same-name-different-id variants.
- Women's data only through D1's dispatch artifact.

**Delivers, in order:**
1. **A1: contract-complete v2 output for men's data, plus `python -m pipeline fixtures --out fixtures/data-out`.**
   - Covers every file in §1.2, with logic allowed to be naive at first.
   - The fixture is about 60 matches per format, under 3 MB, deterministic.
   - It includes the full real `winprob.json`, plus `replays/1384439.wincurve.json`: `[innings, ballIndex, p]` from `replay.win_curve`, for C's end-to-end test.
2. **A2: person-id identity.**
   - `Delivery` carries `*_id` fields.
   - `Aggregator`, `export`, `vsBowler`/`vsBatter` and innings `byId` are keyed by id.
   - Styles are looked up by id. If that is not possible, by name only when the name maps to exactly one id in the corpus; ambiguous names get no style and are counted in `provenance.identity`.
   - `playermeta.convert` writes `cricsheet_id`.
3. **A3: gender.**
   - `--genders male female`; aggregators keyed by (gender, fmt); cohorts per formatKey.
   - `matches` count per player-format from `info.players`.
   - Export gates set to the display thresholds.
   - `byVenue` keyed by VenueKey.
4. **A4: `matches.json`.** Includes the result-text fixes, penalty runs and `missing`.
5. **A5: `teams/*`.** A new `pipeline/teams.py`, with `TEAM_HOME` as sets.
6. **A6: win probability per gender and formatKey.** `trace_match(gender)`, `model_from_json`, golden computed from the reloaded model, and VenueKey-based venue pars.
7. **A7: `replays --all` (gzip, v2 fields) and the featured rule.**
8. **A8: the `fingerprint` command** and `manifest.buildId`/`fingerprint`.
9. Catches, stumpings and run-outs from `wickets[].fielders[]`, excluding `substitute: true` (`pipeline/fielding.py`, §1.10).

**Done when:**
- `python -m unittest discover -s tests -p "test_*.py"` is green.
- New tests cover:
  - Two people with the same name stay separate.
  - Cohorts never mix genders.
  - Result text for innings wins and draws.
  - Penalty runs are included in totals.
  - No VenueKey spans two cities.
  - The golden round trip matches to 1e-12.
  - `tests/test_contract.py` validates every file in `fixtures/data-out` against §1.
- Two builds are byte-identical.
- A men's full build in the sandbox reports `ambiguousNames` and no merged identities.

### 5.2 B: schema, importer and server data layer

**Owns:**
- `web/src/db/**`, `web/drizzle/**`, `web/drizzle.config.ts` (deletes `drizzle.config.json`).
- `web/scripts/import/**`, `web/src/lib/data/**`, `web/src/lib/metrics.ts`, `web/src/lib/format.ts`.
- `web/.env.example`, `web/package.json` (dependency changes).
- Phase-1 pages: `web/src/app/{page.tsx,layout.tsx,players/**,compare/**,strategy/**,teams/**,matches/page.tsx,matches/loading.tsx,matches/error.tsx}`.
- `web/src/app/api/**` except `api/replays/**` and `api/models/**`.
- `web/src/components/**` except `components/replay/**`.
- Deleting the fake modules (§4.2).

**Can rely on:**
- `fixtures/data-out-v1/` immediately; `fixtures/data-out/` once A1 lands.
- Contract types.
- A local Postgres (a Docker or system Postgres in the sandbox is unverified), or the CI service container.

**Delivers:**
1. **B1 (first, unblocks C):** schema, migrations, the full importer, and `getMatch`, `getLatestResults`, `listReplayable`, `getReplay`, `getReplayContext`, `getWinModel` and `getDatasetMeta`.
2. **B2:** the remaining data functions, every B page wired to real data, and the fake code removed.
3. **B3:** the size report and the budget, shrink and demo guards.

**Done when:**
- `npm run typecheck && npm run lint && npm run test && npm run build` are green.
- Vitest covers:
  - `metrics.ts` matches the `avg`/`sr`/`econ`/`dotPct`/`bdryPct` values in the fixture JSON for every split.
  - Every importer mapper.
- Importing the fixtures into an empty database and then re-importing reports 0 changes.
- An import killed mid-run and re-run converges.
- No `Math.random`, `seed` or `live` imports remain under `web/src`.

### 5.3 C: live and replay engine

**Owns:** `web/src/lib/winprob/**`, `web/src/lib/replay/**`, `web/src/components/replay/**`, `web/src/app/live/**`, `web/src/app/matches/[id]/**`, `web/src/app/api/replays/**`, `web/src/app/api/models/**`.

**Can rely on:**
- `fixtures/data-out-v1/winprob.json`: real men's ODI and T20I models, 60 golden states each.
- v1 replays: the 2023 ODI final, the 2024 T20 final, and the 2019 tie. Treat the v2 fields as optional.
- Signatures from §4.3. Pages are wired after B1 merges; until then, build the pure libraries and prop-driven components.

**Delivers:**
1. **C1: `winprob/model.ts`.** Ports `expected`, `variance`, `chase`, `battingFirst`, `projected`, `par` and `venuePar`, reproducing Python semantics exactly:
   - `int(round(x))` is round-half-to-even.
   - `int(x)` truncates.
   - `lo..hi` ranges are inclusive.
   - `max(expected, 0.5)`.
   - Early-return order in `chase`: `need <= 0` returns 1, then `wickets >= 10 || ballsLeft <= 0` returns 0.
   - `golden.test.ts` reads `WINPROB_FILE`.
2. **C2: `replay/engine.ts`, a port of `replay_states` and `win_curve`.** Also:
   - Scorecard, partnerships, required rate and phase.
   - Eligibility for win probability (§4.4).
   - The final state shows the official result. A tie must not display the model's last probability.
3. **C3: the replay components** plus `/live`, `/live/[matchId]`, `/matches/[id]` and the C API routes.

**Done when:**
- Golden tolerance:
  - Against the v1 golden: ≤ 5e-5 for probabilities and ≤ 5e-3 runs. Measured: rebuilding from the rounded JSON gives ≤ 1.4e-5 and ≤ 1.4e-3.
  - After A6: ≤ 1e-9 and ≤ 1e-6.
- The win curve matches `1384439.wincurve.json` to ≤ 1e-6.
- Replay innings totals equal `matches.json` totals for every fixture match.
- The controls work by keyboard.
- Checks are green, and a full replay plays in `next build && next start`.

### 5.4 D: CI and daily refresh

**Owns:** `.github/workflows/ci.yml` (exists from PR #1; extend it), `.github/workflows/refresh.yml`, `scripts/ci/**`.

**Can rely on:** the CLI commands in §3.1 and §5.1 and the npm script names from Phase 0. Steps for commands that don't exist yet are guarded with `if: hashFiles(...)` until they land.

**Delivers:**
1. **D1 (day 1):** `refresh.yml` with `workflow_dispatch import=false`, running the **current** pipeline with `--gender female`. This measures real women's volume (R4) and produces the first women's artifact.
2. **D2:** the `ci.yml` additions:
   - A vitest step.
   - An `e2e` job with a `postgres:16` service: `db:migrate` → `import` from the fixtures → import again and assert 0 changes → `next build && next start` → `scripts/ci/smoke.sh` curls every route in §4.1 and §4.2 and expects 200 with no `NaN` or `undefined` in the HTML.
3. **D3:** the full refresh in §3.1, including the `migrate` job.

**Done when:**
- CI is green on a PR.
- A dispatch run against a Neon branch completes. A second run the same day reports "unchanged, skipped" in under 3 minutes.
- An injected fetch failure leaves the database untouched.

### 5.5 E: UI polish (starts after B2 and C3 merge)

**Owns:** all page and route-segment UI files under `web/src/app/**` (page, layout, loading, error and not-found), `web/src/components/**` including the markup of `components/replay/**`, `globals.css`, and `app/method/**`. It must not edit `lib/data/**`, `lib/replay/**`, `lib/winprob/**`, `db/**` or `scripts/**`; changes there are requested from B or C.

**Delivers:**
- A design system and the Criclysis rename. The footer currently claims ESPN and CricAPI sources and a simulation, and must be rewritten.
- Responsive layouts from 360px, and loading, empty and error states everywhere.
- Charts that are accessible (tables as fallbacks).
- The gender toggle kept in the URL.
- Replay accessibility: `aria-live` updates throttled to the end of each over, and reduced motion.
- The method page.

**Done when:** checks are green; the PR has screenshots at 360, 768 and 1280 px for every route; there are no console errors under `next start`; and an automated accessibility pass is clean if a tool is available (unverified).

### 5.6 F: docs (and first deploy, task #8)

**Owns:** `docs/**`, `README.md`, `CLAUDE.md`.

**Delivers:**
- Update `DATA_SOURCES.md`: women's coverage, person-id identity, mirror versus cricsheet.org, the Afghanistan gap, styles provenance.
- Update `WINPROB.md`: per-gender models, with numbers from the first CI build.
- Write `OPERATIONS.md`: Neon and Vercel setup, secrets, the refresh runbook, a forced full re-import with `--format-keys` split across two days, and recovery.
- Update the README.
- Update the layout table in `CLAUDE.md` (`fixtures/`, `web/scripts/import`, workflows).
- Carry out the first deploy following `OPERATIONS.md`.

**Done when:** every documented command has been run once as written, and the numbers match the latest manifest and `winprob.json`.

### 5.7 Sequencing

```
Phase 0 ─┬─ A1 ─ A2 ─ A3 ─ A4 ─ A5 ─ A6 ─ A7 ─ A8
         ├─ B1 ─ B2 ─ B3 ─────────────┐
         ├─ C1 ─ C2 ──(after B1) C3 ──┼─ E ── F (final)
         ├─ D1 ─ D2 ─ D3 (needs A8, B1)│
         └─ F (drafts) ────────────────┘
```

Branches: `feat/pipeline-v2`, `feat/db-importer`, `feat/replay-engine`, `ci/refresh`, `ui/polish`, `docs/v2`. Every merge needs CI green.

---

## 6. Storage estimate

**Measured** (men's sample built 2026-08-22 from the mirror; every one of the 3,531 player files streamed):
- 5,234 player-formats.
- Innings: 205,258 rows (123,100 batting, 82,158 bowling).
- Splits exported: 282,918. Of the 250,272 non-year rows, 93,634 are below the display gates, leaving 156,638. byYear has 32,646, which becomes 22,237 `yearly_stats` rows.
- Traits 30,686; profile axes 33,458; dismissal counts 50,060.
- Matches: 6,872 (884 Test, 2,548 ODI, 3,440 T20I); 3.83M deliveries; archives 47.7 MB zipped, 1.32 GB as JSON.
- Replays at gzip -6: ODI 5.9 MB (2.3 KB each), T20I 5.4 MB (1.6 KB), Test 4.5 MB (5.1 KB); 15.8 MB in all. The last 15 months alone are 1.4 MB.

**Modelled** bytes per row: column widths, plus a 24 to 32 B tuple header, plus a 4 B line pointer, on 8 KB pages. Indexes on `(player_id, format_key)` use btree deduplication (Postgres 13 and later). Accuracy is about ±20%. It is verified by B3's size report on first import.

| Table | Men's rows | B/row | Men's MB |
|---|---|---|---|
| innings | 205,258 | ~116 + index | 25.2 |
| splits (gated, without year and overall) | 156,638 | ~100 + index | 16.9 |
| match_replays (all formats, gzip) | 6,872 | 2.3 KB | 16.5 |
| traits | 30,686 | ~312 | 9.9 |
| matches | 6,872 | ~520 | 4.4 |
| dismissal_counts | 50,060 | ~68 | 3.8 |
| profile_dimensions | 33,458 | ~84 | 3.1 |
| yearly_stats | 22,237 | ~76 + PK | 2.3 |
| players, career_stats | 3,531, 5,234 | | 2.9 |
| teams, team_summaries, venues, win_models, dataset_meta | ~500 | | 1.8 |
| **Men's total** | | | **≈ 87 MB** |

**Totals.**
- Men's: about 87 MB. Cricsheet withholds Afghanistan men's matches (`DATA_SOURCES.md` §1), so none are counted.
- Assumption, as given: women's adds 35 to 50% of men's volume.
- Data total: about 123 to 137 MB. With Postgres and Neon fixed overhead (catalogs; estimated at 10 to 30 MB, unverified): **≈ 135 to 170 MB**.
- Ground ratings, the new splits and claims, and the teams' recent window add about 8 MB. That is worked out from the full build of 26 Dec 2026: 54,658 more split rows and 3,455 more claims at the row sizes measured on a 143-player import (105 and 428 bytes, indexes included), plus 1.2 MB measured for teams and venues.
- **Measured:** the import of 26 Dec 2026 (GitHub Actions run 51992672241) left a database of 170.8 MB, before the match-ups. In the full build of 27 Dec 2026 the match-ups are 7,711 `duels` rows holding 29.4 MB of JSON, which a rough test (zlib, fastest level) packed into 15.5 MB. Their size in Postgres, and that of the biodata, is in the size report of the first import that has them.
- A naive port (every exported row, derived columns stored, venue text kept in innings) would be about 115 MB for men's, or about 175 to 210 MB in total.

**Peak headroom on the 0.5 GB (about 512 MB) cap.**
- **Daily delta:**
  - It rewrites traits and profile rows for the affected formatKeys (at most about 18 MB), plus rows for players who played (under about 5 MB).
  - Dead tuples stay at or below about 25 MB. Write history is about 1.5 to 2x the rows written (unverified for Neon).
- **Full re-import** (only after a contract change):
  - About 130 MB is rewritten, with bloat held at about +30 MB by periodic VACUUM.
  - If Neon counts history towards the cap (unverified), the worst case is about 170 + 30 + 260 ≈ 460 MB. That is why full re-imports are split by `--format-keys` across two days.
  - A schema swap would need about 600 MB, so it is not viable.

**Guard.** The importer fails above 400 MB and prints sizes per table.

**What to cap if needed**, largest saving first (men's measurements):
1. **Replays:** keep only featured matches plus the last 3 seasons, or drop Test replays first (4.5 MB; Tests have no win probability). Saves about 12 to 14 MB of 16.5.
2. **Innings detail:** keep the last 50 per player, format and discipline. 161,271 rows instead of 205,258, saving about 5 MB. Older seasons then rely on `yearly_stats`.
3. **Traits:** keep the top 6 per kind instead of 12. 22,649 rows instead of 30,686, saving about 2.5 MB.
4. **vsBowler/vsBatter:** after gating they are already 15,833 rows (down from 44,770). A top-15 cap gives 10,594, saving about 0.5 MB. Low yield.
5. **byVenue:** 17,379 rows at 60 balls or more; 8,103 at 120 or more. Saves about 0.9 MB. Low yield.

---

## 7. Risks and unverified items

**Risks (with mitigation and owner):**

1. **R1: identities merged by name (verified).**
   - 48 names map to more than one person id in men's data (43 within T20Is).
   - Examples: `A Mishra` has teams [Ghana, India]; `Rashid Khan` has [Belgium, ICC World XI, Nepal] and the Afghan player's style, `lb`.
   - Styles keyed by name repeat the error.
   - Mitigation: A2 and its tests.
2. **R2: the source mirror (verified).**
   - The mirror has no women's archives (404 for `*_female_json.zip`).
   - It has no Afghanistan matches, and neither does cricsheet.org, which withholds them (`DATA_SOURCES.md` §1).
   - Its latest match is 2026-06-28.
   - cricsheet.org is blocked from this sandbox.
   - Mitigation: production builds only from cricsheet.org in Actions (`--no-mirror`); fixtures are labelled men's-only.
   - Unverified: whether cricsheet.org reliably serves GitHub runners. A failure leaves the site on its last good data, and `/api/health` reports `stale`.
3. **R3: VenueKey collisions (verified).** Cutting at the comma merges distinct grounds (County Ground, Nehru Stadium, National Stadium, Gymkhana Club Ground). Today this corrupts venue pars. Mitigation: §1.10 and A6.
4. **R4: women's volume and coverage are unknown.**
   - The 35 to 50% figure is an assumption, and women's coverage start dates are unverified.
   - Women's cohorts, especially Tests, may be too small for percentiles; the existing `len(dist) < 8` guard hides those claims.
   - Mitigation: D1 measures the real volume on day 1.
5. **R5: Neon free tier.**
   - Verify at neon.tech, all unverified:
     - whether history counts towards 0.5 GB, and the minimum restore window;
     - compute-hour limits;
     - autosuspend and cold-start latency;
     - PgBouncer transaction mode with `pg` (the web uses the pooled URL; the importer uses the direct URL, which advisory locks need).
   - Mitigation: §3 and §6 guards, plus `unstable_cache` to cut database hits.
6. **R6: GitHub may disable scheduled workflows in public repos after 60 days without activity** (GitHub's documented policy; check the current wording). Mitigation: `workflow_dispatch`, the `stale` flag in `/api/health`, and the "data as of" date on the site.
7. **R7: model scope.**
   - Training uses only full-length, decided, non-D/L matches, so the model is disabled outside that scope.
   - Replays of historical matches are in-sample.
   - Women's models are validated only in CI, through `test:golden` on the real build.
8. **R8: numerical parity of the TypeScript port** (round-half-to-even, truncation). Mitigation: golden computed from the reloaded model, with tight tolerances.
9. **R9: data quirks (verified).**
   - Test results print "won by N runs" for innings wins (165 Tests) and an empty string for draws (167).
   - 8 innings have `penalty_runs` `{pre|post}`.
   - 98 have `absent_hurt`.
   - 1,883 of 6,872 files are revisions (so the fingerprint uses CRCs).
   - 8 matches in the T20I archive have `overs: 50` (unexplained; investigate).
   - The v1 replay format kept only the first wicket of a delivery and one extras kind. Fixed in PR #9: each replay ball now keeps every wicket (`[10]`) and the extras by kind (`[9]`) (§1.9), and both replay checks (§3.1 steps 5 and 6) run on the full corpus before every import.
   - Mitigation: A4, A7 and A8.
10. **R10: fabricated content in the web app.**
    - `seed.ts`, `seed-data.ts`, `live.ts` and analytics `attr*` ratings are fake.
    - The footer cites ESPN, CricAPI and a simulator.
    - The pipeline's `seed`/`simulate` output is fictional; it is kept only for tests.
    - Mitigation: B2 deletes the fake code, the importer refuses `dataset: "demo"`, and E rewrites the copy.
11. **R11: provenance of non-Cricsheet metadata.** Styles and roles come from `data/player_styles.csv` (see the `DATA_SOURCES.md` caveat). The ICC and ESPNcricinfo fetchers in `pipeline/sources` must never run in CI. Rankings are removed.
12. **R12: partial career coverage.** Ball-by-ball data starts in about 2001 to 2005 for men; women's start is unverified. Mitigation: "since <first date>" on every career view.
13. **R13: slug churn.** A2 splits merged players, so some v1 slugs disappear. There is no redirect table; acceptable before launch.

**Not verified in this session:**
- Postgres byte sizes (modelled, not measured; Postgres couldn't be run without creating files).
- Neon plan details, and Vercel's handling of a pre-gzipped response.
- Cricsheet's gender-specific or "recently added" archive names (not used by this design).
- That Cricsheet match ids are unique across archives (A asserts it).
- How long the full two-gender build and the four model fits take in Actions (measure in D1 and D3, timeout 90 minutes).
- Whether the upstream player-metadata table with `cricsheet_id` is available to regenerate `data/player_styles.csv`.
- Whether an accessibility tool and a local Postgres are available in the sandbox.
