# Data sources and provenance

This file records where every field on Criclysis comes from, under what
licence, and what the data does *not* cover. Counts are from the 9 Nov 2026
build (GitHub Actions run 42620030605) unless another date is given; the data
is refreshed every 6 hours.

In short:

| Source | What it provides | Licence |
|---|---|---|
| [Cricsheet](https://cricsheet.org) JSON archives | Every ball of every match: batter, bowler, runs, extras, wickets, plus match info | ODC-By 1.0 |
| Cricsheet people register (`register/people.csv`) | A link from ESPNcricinfo player ids to Cricsheet person ids, used to attach bowling styles, career records, names, biodata and photos | ODC-By 1.0 |
| `data/player_styles.csv` | Bowling style, batting hand, role and country | Not open data; see section 2 |
| `data/styles.csv` | 74 hand-curated corrections | Part of this repository |
| [Wikimedia Commons](https://commons.wikimedia.org) | Player photos, each with its author and licence; never a number | Per image: CC0, public domain, CC BY, CC BY-SA or GODL-India; see section 3 |
| [Wikidata](https://www.wikidata.org) | The link from a player's ESPNcricinfo id to their article and image; awards; the name of players without an article | CC0; see sections 3 and 6 |
| [English Wikipedia](https://en.wikipedia.org) articles | Career totals where Cricsheet lacks matches, and a check on every other career (section 4); the names players are shown by, and biodata of players and teams (section 6) | CC BY-SA 4.0 |

Nothing else is used. There is no live-score API, no scraping and no paid
feed. The pipeline uses the network in three places: `python -m pipeline
fetch`, which downloads Cricsheet's files; `build --photos`, which asks
Wikidata and Commons for photos (section 3); and `build --records`, which asks
Wikidata and Wikipedia for career records (section 4), names, biodata and
awards (section 6). The website itself fetches one thing: the photo files,
from Commons.

## 1. Ball-by-ball match data: Cricsheet

Every delivery on the site comes from [Cricsheet](https://cricsheet.org).

- **Files.** `python -m pipeline fetch` downloads one zip per format from
  `cricsheet.org/downloads/`: `tests_json.zip`, `odis_json.zip` and
  `t20s_json.zip`. Each zip holds men's and women's matches side by side;
  each match's `info.gender` tells them apart.
- **Licence.** Cricsheet publishes the data under the
  [Open Data Commons Attribution Licence (ODC-By 1.0)](https://opendatacommons.org/licenses/by/1-0/),
  which requires credit wherever the data appears.
  It allows commercial use. [Cricsheet's licensing
  page](https://cricsheet.org/licensing/) gives this licence for the JSON, YAML
  and CSV files, which is what we download, and for the people register; only
  its XML files are CC BY 4.0. Until 27 Dec 2026 this project named CC BY 4.0
  by mistake.
- **Credit.** The site credits Cricsheet (ODC-By 1.0) in the footer and on
  every data view, together with the "data as of" date. The build also writes
  the credit into `manifest.json`, every replay file and `winprob.json`.
- **Politeness.** All downloads go through `pipeline/net.py`. It sends an
  honest User-Agent, checks `robots.txt` before every host, waits at least two
  seconds between requests to the same host, and caches what it downloads.
  If `robots.txt` disallows a file, or the host can't be reached to check it,
  nothing is requested.

### Coverage: read this before trusting a career total

As of the 9 Nov 2026 build: 10,009 matches, 201 teams and
382 venues, with data through 2 Nov 2026.

| formatKey | Matches | Deliveries | Players | Venues | First match | Last match |
|---|---|---|---|---|---|---|
| `test-m` (men's Tests) | 899 | 1,730,523 | 1,071 | 100 | 2001-12-19 | 2026-10-28 |
| `odi-m` (men's ODIs) | 2,617 | 1,388,575 | 2,018 | 186 | 2002-06-27 | 2026-11-02 |
| `t20i-m` (men's T20Is) | 3,649 | 820,257 | 4,814 | 241 | 2005-02-17 | 2026-11-01 |
| `test-w` (women's Tests) | 24 | 46,751 | 154 | 19 | 2003-02-22 | 2026-07-10 |
| `odi-w` (women's ODIs) | 620 | 324,698 | 703 | 128 | 2007-01-22 | 2026-10-28 |
| `t20i-w` (women's T20Is) | 2,200 | 499,829 | 2,795 | 238 | 2009-06-18 | 2026-10-25 |

"Players" here counts everyone who batted or bowled in that formatKey. A
player gets a profile page once they have faced 60 balls, or bowled 240 balls
or taken 5 wickets, in at least one format: 5,329 players in this build.

**Ball-by-ball data does not reach back to the start of international
cricket.** For a career that began before coverage starts, splits, form and
strategy cover only the matches from that point on. Career totals are
completed from the player's record on Wikipedia where there is one
(section 4). Women's Tests are thin: 24 matches in total. The site computes
the coverage range from the data and shows it on the home page, on every
player profile and on the Method page, so the limitation travels with the
numbers.

**There are no Afghanistan men's matches.** Cricsheet's policy is to
[withhold them](https://cricsheet.org/withheld-matches). So the site has no
Afghanistan men's team, and other players' and teams' totals leave out their
matches against Afghanistan. The README files inside the archives behind the
full build of 26 Dec 2026 count 16 Test, 162 ODI and 166 T20 matches withheld
under this policy, which also covers the Afghanistan Premier League. None of
the build's 10,177 matches involves Afghanistan.

**Nothing is recorded about pitches**, or about where a ball landed. The
site's ground ratings are worked out from results (`docs/ARCHITECTURE.md`
§1.10).

### Identity

Players are keyed by Cricsheet's person id (`info.registry` in each match
file), never by name. Two cricketers who share a name stay separate.

### The GitHub-release mirror (in the code, not used)

`pipeline/sources/cricsheet.py` lists one fallback mirror in `MIRRORS`: GitHub
Release copies of the men's archives. It is not used, for three reasons:

- The data refresh passes `--no-mirror`, so it downloads from cricsheet.org
  only.
- The mirror is incomplete. It has no women's archives, and its latest match
  is 2026-06-28 (`docs/ARCHITECTURE.md` §7 R2).
- When checked from the development sandbox on 9 Nov 2026, the pipeline's
  `robots.txt` check refused the mirror's URLs, so the fallback downloads
  nothing.

Mirrored data would still be Cricsheet data under ODC-By 1.0, with the same
credit obligation.

## 2. Bowling style and batting hand

Cricsheet names the bowler for every ball but never says **what kind of
bowler** they are. That one attribute is what the matchup analysis ("against
left-arm wrist spin in the middle overs") turns on. It comes from two local
files, joined in [`pipeline/enrich.py`](../pipeline/enrich.py). Nothing is
fetched for it.

### `data/player_styles.csv`

- **Contents.** 14,419 rows. Every row has a name and an ESPNcricinfo player
  id; 11,996 have a bowling style and 14,395 a batting hand (counted from the
  file).
- **Provenance, as far as the repository records it.** The file header says
  it was generated by
  [`pipeline/sources/playermeta.py`](../pipeline/sources/playermeta.py). That
  module describes its input as "a published player-metadata table" whose
  attributes "ultimately originate from public player profiles", and says the
  rows carry ESPNcricinfo ids. The file arrived in this repository in commit
  `b3ef4a8` (8 Oct 2026), ported with the rest of the pipeline from an earlier
  project. **The exact upstream table, its author and its licence are not
  recorded anywhere in the repository, so they are unknown.**
- **Licensing caveat.** These attributes are not open data in the way
  Cricsheet is. Treat the file as convenience metadata, not a redistributable
  dataset. Before publishing or commercialising a deployment, source the
  attributes from a feed you are licensed to use and pass it in with
  `python -m pipeline build --styles-file your.csv`.

### `data/styles.csv`

74 hand-curated rows for frequently seen international bowlers. The 63 marked
`source=curated` arrived in the same commit; who curated them, and from what
reference, is not recorded. It is the place for corrections, and the 11 marked
`source=corrected` were put right on 27 Dec 2026: nine rows of this file that
`player_styles.csv` and the player's Wikipedia article (or, for three players
without one read, `player_styles.csv` alone) contradicted, and two players
whose article contradicted `player_styles.csv`. Every build logs the players
whose article still differs from ours on left or right, or on pace or spin
(`biodata: our playing style differs`).

### How a row finds its player

The layers are applied in rising order of precedence: `player_styles.csv`,
then an optional `--styles-file`, then `styles.csv`, which nothing overrides.
A row attaches to a player:

- **by id,** when its ESPNcricinfo id maps to a Cricsheet person id through
  Cricsheet's people register (`register/people.csv`, downloaded by `fetch`).
  An ESPNcricinfo id that the register gives to two people is ignored;
- **by name,** only when the name belongs to exactly one person in the corpus
  (both genders), appears on exactly one row of the file, and the row's
  country is a team that person played for.

Otherwise the player gets no style rather than a guessed one. In the 9 Nov
2026 build, 6,718 players were resolved by id, 65 by name, and 1 was rejected
because its name belongs to more than one person. 5,650 players have a
bowling style and 6,776 a batting hand.

Bowlers with no style drop out of the bowling-type splits only; every other
statistic is unaffected. Bowlers still missing a style, per formatKey:

| `test-m` | `odi-m` | `t20i-m` | `test-w` | `odi-w` | `t20i-w` |
|---|---|---|---|---|---|
| 11 | 59 | 711 | 2 | 36 | 510 |

The Method page shows the same per-format count from the current build.

## 3. Player photos: Wikidata and Wikimedia Commons

Photos are optional decoration, never data. `build
--photos` (`pipeline/photos.py`), which the data refresh runs, finds them by
id only:

1. Cricsheet's people register gives each player's ESPNcricinfo ids
   (`key_cricinfo`, `key_cricinfo_2`).
2. One SPARQL query to the Wikidata Query Service lists every item with an
   ESPNcricinfo player id (property P2697) and its image (P18). The same
   query reads P2697's formatter URL, and the join is refused unless it
   points at espncricinfo.com.
3. The player's Wikipedia infobox can name a picture too. The career-records
   step (section 4) reads it from the article that the same Wikidata item
   leads to. It is usually a closer portrait than Wikidata's image, so it is
   tried first. Pictures that the article crops with a template are skipped,
   because the site could not show the same part.
4. The Commons API, 50 files per call, gives each image's 480px thumbnail,
   author (`Artist`, as plain text), licence (`LicenseShortName`,
   `LicenseUrl`), and width and height.

- **Which one is shown.** The first acceptable image that is not wide, else
  the least wide. Wide means more than 1.15 times as wide as it is high: in an
  upright frame, the middle of a wide action shot can be the crowd instead of
  the player. The site shows wide photos whole. In the full build of 27 Dec
  2026, 983 of 5,399 players have a photo, and 138 of those are wide.
- **Licences.** Only CC0, public domain, CC BY and CC BY-SA (any version) and
  the Government Open Data Licence – India (GODL-India, reuse with
  attribution; many Indian government photos) are kept. Everything else
  (GFDL, NonCommercial, NoDerivatives, others) is dropped and counted in the
  build log.
- **Titles.** P18 values are percent-decoded and normalised as MediaWiki
  does (underscores to spaces, NFC, first letter upper case); Commons' own
  `normalized` and `redirects` (renamed files) map its answers back.
  Commons gives a thumbnail URL for only some of the files in each request,
  so files answered without one are asked for again.
- **Hosts.** A thumbnail is used only from `upload.wikimedia.org` or
  `thumb.wikimedia.org/wikipedia/commons/`, or from
  `commons.wikimedia.org` under `/w/thumb.php` or `/wiki/Special:FilePath/`,
  and a file page only from `commons.wikimedia.org/wiki/File:` (or its
  mobile host), all as https; anything else is refused, so the site never
  hotlinks from another host. Without a thumbnail, the original on
  `upload.wikimedia.org` is scaled with `Special:FilePath/<name>?width=480`.
- **How the site serves them.** Pages point at the site's own address,
  `/api/photo/<slug>`. It fetches the file from Commons and lets the CDN (the
  network of servers in front of the site) keep it for 30 days, because
  Commons answers some browsers with HTTP 429, "too many requests". It serves
  only files stored for our own players. When Commons refuses the site as
  well, the browser is sent to the file on Commons.
- **Credit.** Large photos carry "Photo: author, licence", linked to
  the file's Commons page and the licence. On cards the credit opens from a
  "©" link on the photo, and a list of small photos ends with the credits of
  every photo in it. The search box says that each player's page has the
  credit. The Method page explains the
  source. Nothing comes from Cricbuzz, ESPNcricinfo or photo agencies.
- **Nothing guessed.** An ESPNcricinfo id claimed by two Wikidata items, a
  player whose ids lead to two items, and an item two players lead to all
  get no photo.
- **Politeness.** A User-Agent naming the project and its repository, two
  seconds between requests, `maxlag`, and few calls: one query and about one
  Commons call per 50 files (at most two files a player), then nothing for six days (the answers are
  cached in `.cache/photos/photos.json`, which the refresh keeps between runs).
  `pipeline/net.py` exempts exactly the two API endpoints from its
  `robots.txt` check: Wikimedia's `robots.txt` addresses crawlers, and these
  are documented APIs for programs.
- **Outages.** If Wikidata or Commons is down or slow, the build uses the
  cached answers, however old, or builds without photos. It never fails
  because of them.

## 4. Career records: Wikipedia

Cricsheet does not have every match. It withholds every men's match involving
Afghanistan ([its policy](https://cricsheet.org/withheld-matches)) and has no
ball-by-ball data for many older ones, so a career total from it can be too
low. Virat Kohli's only T20I hundred, for example, came against Afghanistan.
`build --records` (`pipeline/records.py`), which the data refresh runs,
compares every career with the table in the player's article on the English
Wikipedia:

1. The player's ESPNcricinfo id leads to one Wikidata item, and that item to
   one article, exactly as for photos. Never a name.
2. The MediaWiki API, 50 articles per call, gives each article's lead
   section. Its cricketer infobox is read for Tests, ODIs and T20Is only.
3. Figures that contradict themselves (a highest score of 122 with no
   hundred) make the table for that format `unusable`.
4. Each format is then compared with ours:

| Status | Meaning | The site shows |
|---|---|---|
| `agrees` | As many matches, same figures | Ours. Where the player has too few balls for a batting or bowling record of ours in the format, the article's |
| `fuller` | More matches, and nothing lower than ours or higher than the missing matches could add | **Wikipedia's**, credited |
| `only` | We have too few balls to keep a record | **Wikipedia's**, credited |
| `mixed` | Each has matches the other lacks: an old article, and matches Cricsheet withholds | **The higher figure of the two**, credited. Runs and average, and the bowling figures, come from the source that has counted more |
| `behind` | Fewer matches, nothing higher: not updated yet | Ours |
| `differs`, `conflict` | The matches do not explain the difference | Ours, and it is listed on `/fact-check` |
| `unusable` | Incomplete or self-contradicting | Ours |

- **What it is used for.** Career totals only: matches, runs, average,
  hundreds, fifties, highest score, balls bowled, wickets, bowling average,
  best figures and five-wicket hauls. The table has no innings, balls faced,
  strike rate or boundaries, so those cover only our matches and are marked
  with a dagger. Splits, form, strengths, weaknesses, strategy and the win
  model never use it.
- **Never lower than our own count.** A career only grows, so the audit
  refuses a career record with fewer runs, wickets, hundreds and so on than we
  have counted ourselves.
- **Credit.** Each profile links the article, with the licence and the date it
  was read.
- **Politeness and outages.** As for photos: a User-Agent naming the project,
  two seconds between requests, `maxlag`, about 60 calls for everyone and then
  only what may have changed (daily for active players and national sides,
  weekly for the rest). The full build of 27 Dec 2026 started from an empty
  cache and read 3,066 articles in 62 calls.
  An outage means cached records.
- **Limits.** Wikipedia is written by volunteers. It can lag, and it can be
  wrong in ways these checks do not catch.

## 5. The fact check

`python -m pipeline audit` (`pipeline/audit.py`) runs in every refresh, before
the import. It works every career total, yearly record, rate, player list and
team record out again from the innings and matches, and checks that the career
tables were read in full. It also checks every batter v bowler match-up: the
bowlers a batter faced in an innings must account for all of its balls, runs,
fours and sixes, only the bowler on the scorecard may have the wicket, and the
batter's file and the bowler's file must say the same. In the full build of
27 Dec 2026 none of those 649,058 comparisons failed. One wrong sum stops the
refresh, and the site keeps its last good data. It also compares Cricsheet with itself (match totals
against the stated result and target); the few matches that disagree are
listed, not corrected. The outcome is stored in `manifest.json` (`quality`)
and shown on the site's `/fact-check` page.

## 6. Names, biodata and awards: Wikipedia and Wikidata

`build --records` reads these from the articles it already has for section 4,
so the player is found by id in the same way. None of it is used in any
figure.

### The name a player is shown by

Cricsheet names most players as a scorecard does: "JE Root". The site shows
the name people use (`pipeline/names.py`), the first of these that exists:

1. the title of the player's English Wikipedia article, without a note in
   brackets: "Steve Smith (cricketer)" becomes "Steve Smith";
2. the English name on the player's Wikidata entry;
3. the full name in `data/player_styles.csv` (section 2), shortened to first
   name and surname when the scorecard has one initial and the same surname. A
   full name of more than four words is taken for a legal one and not shown;
4. the scorecard name.

The scorecard name is kept as `scorecardName`. It still makes the page
address, and search accepts either name. In the full build of 27 Dec 2026,
3,882 of 5,399 players have initials on the scorecard, and 424 are still shown
with them.

### Biodata

- **Players.** Full name, birth date and birthplace, date of death, height,
  nicknames, role, batting and bowling style, the years of the international
  career (one span over every country played for), first and last match in
  each format with cap number, and domestic and league teams. Where the
  article has no full name, role or style, the site shows the one from
  section 2.
- **Teams.** Nicknames, governing body, captains, coach, ICC status, the year
  of Test status, and entries and best result in the World Cup, the T20 World
  Cup and the World Test Championship.
- **Licence and credit.** CC BY-SA 4.0. Every biodata section links the
  article and the licence, and gives the day the article was read.
- **How much there is.** In the full build of 27 Dec 2026: 2,749 of 5,399
  players, and 198 of the 199 national sides (all but Swaziland's men). The
  three composite sides, such as the ICC World XI, are not looked up. Not
  every article has every fact: 2,719 players have a birth date, 767 a height.
- **Left out.** A value that cannot be read plainly, has wiki markup left in
  it, or says "none", "N/A" or "unknown". A birth date that would put the first
  match before the age of 10 or after 60, and a date of death before the last
  match here. An ICC status of "affiliate", which the ICC ended in 2017, and
  the status of a women's side where it differs from the men's: the member is
  the country's board, so one of the two articles is old.
- **Checked against our matches.** A player took part in a match when they are
  in Cricsheet's list of the side, also without batting or bowling.
  - *A first or last match that we hold* gets our opponent and the match's
    first day.
  - *One that we do not hold* is left out when it cannot have been played: when
    the player's side had a match that day without them; when Cricsheet's
    official match numbers leave no gap around that day; when we hold as many
    of the player's matches as the article counts, up to the article's own date
    or last match; or when it is later than their first match here, or earlier
    than their latest. A date from before our coverage stands. An opponent
    that is the player's own side is not shown.
  - *The span* is left out when it does not cover the years of our matches, or
    when one of several countries has none.
  - *Cap numbers* are given in the order of debut, for each country, gender and
    format. One that two players of a country share is left out for both, and so
    is one that breaks the order: the largest set in order stays, and where two
    sets are as large, only what they have in common. For a player of two
    countries a cap is shown only when all their matches in the format, from
    the debut on, were for one of them.
  - *Batting and bowling* are left to section 2 where the article says another
    hand or arm, or pace instead of spin: the splits are worked out with the
    styles there, and one page should not say two things.
  - *World titles.* One that a final we hold gives to another side is left out,
    and a final won that the article does not have yet is added. The number of
    tournaments is left out when we hold matches from more than that.
- **Limits.** Everything else is as the article says. Volunteers write it, it
  can be wrong or out of date, and our match data cannot check a height, a
  birthplace, a captain or a coach. World titles from before our coverage are
  not checked either. Nor is a first or last match that we lack, beyond the
  rules above: it can still be a day out.

### Awards

Awards such as "Wisden Cricketer of the Year", with their years, are the
player's "award received" entries (P166) on Wikidata, whose data is CC0. They
include honours from outside cricket. Wikidata does not list every award, so a
player without one may still have won it. In the full build of 27 Dec 2026, 182
players have any.

Player-of-the-match awards are not from there: they are counted from
Cricsheet's match files, so they cover only the matches we hold.

## What is not in the data

- **Ball tracking:** line, length, speed, swing and turn. No openly licensed
  ball-by-ball dataset carries them, so the site makes no claims about them.
- **Shot direction and field placement.** So the site has no map of where a
  player fields.
- **Fielding beyond the scorecard, and fitness.** Cricsheet names who took each
  catch, stumping and run-out, and the site counts those. Dropped catches, runs
  saved and who kept wicket in a match are not recorded, so they are left out.
- **Domestic and franchise cricket.** `fetch` can download the IPL, BBL and
  PSL archives, but `build` only accepts Tests, ODIs and T20Is.

## Known limitations

- **Partial careers** for players whose careers began before ball-by-ball
  coverage (see Coverage above): only their career totals are complete, and
  only when Wikipedia has their record (section 4).
- **Missing meetings.** The face to face lists a pair's meetings in a format
  only when the batter has a record here in that format: 60 balls faced, 240
  balls bowled or 5 wickets. Where only the bowler has one, it shows the
  totals without the innings. Where neither has one, it shows nothing.
- **One person id, two people.** Four Cricsheet person ids appear in both
  men's and women's matches. In each case Cricsheet's registry gives one id
  to two different people:

  | Name | Women's side | Men's side |
  |---|---|---|
  | Hassan Nawaz | Singapore | Pakistan |
  | N Magagula | Eswatini | Swaziland |
  | S Ravikumar | Sri Lanka | Costa Rica |
  | Dilum Fernando | Bahrain | Romania |

  A profile has one gender, so the build keeps the side with more balls faced
  or bowled and logs a warning naming both sides and their matches. The other
  person's matches still count in team and match records, but they have no
  profile page. This is an upstream registry issue; the fix belongs in
  Cricsheet's data.
- **Style coverage is thinnest in T20Is,** where many associate-nation
  bowlers have no recorded style (711 men's and 510 women's bowlers, above).

## Reproducing a build

```bash
python -m pipeline fetch --formats test odi t20i            # archives and people register
python -m pipeline build --genders male female              # data/out
python -m pipeline winprob --genders male female            # data/out/winprob.json
python -m pipeline replays --all --genders male female      # data/out/replays/
python -m pipeline verify-replays --data data/out           # check replays against the build
```

`cricsheet.org` must be reachable. From the development sandbox it is not, so
local work uses the committed fixture in `fixtures/data-out` (110 men's
matches); see [OPERATIONS.md](OPERATIONS.md).
