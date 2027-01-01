"""Per-player, per-format accumulators.

One pass over the ball-by-ball stream fills every dimension we display:

batting   overall, vs bowling type, vs pace/spin, by phase, by opposition,
          by venue country, home/away, by innings number, chasing vs setting,
          by calendar year, by batting position, by dismissal kind, by ground
          and how the ground has played, and a head-to-head record against
          individual bowlers, innings by innings
bowling   overall, vs batter hand (and hand by phase), by the position of the
          batter facing, by phase, by opposition, by venue country, by
          calendar year, by ground and how the ground has played, dismissal
          kinds induced, head-to-head vs batters

Plus an innings-by-innings log, which is what the career-progression chart and
the rolling-form line are drawn from.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from ..config import THRESHOLDS
from .base import BatSplit, BowlSplit, dict_of_splits

MIN_HEAD_TO_HEAD_BALLS = 24


def bat_order(position: int) -> str:
    """Where in the order a batting position is: 1-3, 4-7, 8 and below."""
    return "top" if position <= 3 else "middle" if position <= 7 else "tail"


def _bat() -> defaultdict[str, BatSplit]:
    return defaultdict(BatSplit)


def _bowl() -> defaultdict[str, BowlSplit]:
    return defaultdict(BowlSplit)


@dataclass(slots=True)
class BattingInnings:
    match_id: str
    date: str
    opposition: str
    venue: str
    country: str
    runs: int = 0
    balls: int = 0
    fours: int = 0
    sixes: int = 0
    out: bool = False
    position: int = 0
    innings_no: int = 1
    chasing: bool = False
    dismissal: str = ""
    dismissed_by: str = ""
    dismissed_by_id: str = ""
    team: str = ""            # the player's side (not exported per innings)

    def to_dict(self) -> dict:
        return {
            "m": self.match_id, "d": self.date, "vs": self.opposition,
            "g": self.venue, "c": self.country, "r": self.runs, "b": self.balls,
            "f4": self.fours, "f6": self.sixes, "out": self.out,
            "pos": self.position, "inn": self.innings_no,
            "chase": self.chasing, "how": self.dismissal, "by": self.dismissed_by,
            "byId": self.dismissed_by_id,
        }


@dataclass(slots=True)
class BowlingInnings:
    match_id: str
    date: str
    opposition: str
    venue: str
    country: str
    balls: int = 0
    runs: int = 0
    wickets: int = 0
    maidens: int = 0
    team: str = ""
    innings_no: int = 1       # of the match: 1 to 4 in a Test

    def to_dict(self) -> dict:
        return {
            "m": self.match_id, "d": self.date, "vs": self.opposition,
            "g": self.venue, "c": self.country, "b": self.balls,
            "r": self.runs, "w": self.wickets, "md": self.maidens,
            "inn": self.innings_no,
        }


#: Splits by a fact of the match rather than of the ball: they count every
#: dismissal of the batter, so their baseline is ``bat_overall``.
MATCH_SPLITS = frozenset({
    "bat_by_opposition", "bat_by_country", "bat_by_venue", "bat_by_home", "bat_by_innings_no",
    "bat_by_chase", "bat_by_year", "bat_by_position", "bat_by_ground_assist",
    "bat_by_ground_scoring"})


def over_band(fmt: str, over: int) -> str:
    """Where in the innings an over (from 0) falls: every over of a T20I, five at
    a time in an ODI and ten at a time in a Test, where all from the 81st are one."""
    if fmt == "t20i":
        return str(min(over, 19) + 1)
    if fmt == "test" and over >= 80:
        return "81+"
    size = 10 if fmt == "test" else 5
    first = (over if fmt == "test" else min(over, 49)) // size * size + 1
    return f"{first}-{first + size - 1}"


@dataclass(slots=True)
class Meeting:
    """One batter against one bowler in one innings."""
    date: str
    match_id: str
    innings_no: int
    runs: int = 0             # off the bat
    balls: int = 0            # faced
    dots: int = 0
    fours: int = 0
    sixes: int = 0
    out: str = ""             # how this bowler got the batter out, or ""

    def to_list(self) -> list:
        """[match id, innings, runs, balls, dots, fours, sixes, how out]"""
        return [self.match_id, self.innings_no, self.runs, self.balls, self.dots,
                self.fours, self.sixes, self.out]


@dataclass(slots=True)
class FieldingRecord:
    """What the scorecards credit a player with in the field. A substitute's
    catch is nobody's here, as in the official records."""
    innings: int = 0          # innings their side bowled in while they were in the XI
    catches: int = 0          # caught and bowled included
    caught_bowled: int = 0
    stumpings: int = 0
    run_outs: int = 0         # dismissals they are named in, alone or with others
    most: int = 0             # most catches and stumpings in one innings

    @property
    def dismissals(self) -> int:
        """A wicketkeeper's tally: catches and stumpings."""
        return self.catches + self.stumpings


def _meetings() -> defaultdict[str, list[Meeting]]:
    return defaultdict(list)


@dataclass
class PlayerFormat:
    """Everything we know about one player in one format."""
    player_id: str
    name: str
    fmt: str
    teams: set[str] = field(default_factory=set)
    # Appearances in a Cricsheet XI (info.players), whether or not they batted
    # or bowled.
    matches: int = 0

    # --- batting ---------------------------------------------------------
    bat_overall: BatSplit = field(default_factory=BatSplit)
    # The same balls with only the dismissals that happened while facing
    # them, i.e. the accounting of the splits about the ball faced (bowling
    # type, phase, stage of the innings, bowler). bat_overall also counts the
    # batter's dismissals at the other end (run out backing up, timed out),
    # which those splits cannot hold; comparing them with bat_overall would
    # tilt every average towards "above their baseline". The splits about the
    # match (MATCH_SPLITS) count every dismissal, as bat_overall does.
    bat_per_ball: BatSplit = field(default_factory=BatSplit)
    bat_by_type: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_family: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_phase: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_opposition: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_country: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_venue: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_home: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_innings_no: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_chase: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_year: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_position: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_entry: defaultdict[str, BatSplit] = field(default_factory=_bat)
    # When the ball came (Aggregator._add_moments): "1" to "6" in the over,
    # a band of balls faced, and what the batter did with the ball before.
    bat_by_ball_in_over: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_balls_faced: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_ball_before: defaultdict[str, BatSplit] = field(default_factory=_bat)
    # The over of the innings, in the bands of over_band().
    bat_by_over: defaultdict[str, BatSplit] = field(default_factory=_bat)
    # Summed from bat_by_venue once the grounds are rated (add_ground_splits).
    bat_by_ground_assist: defaultdict[str, BatSplit] = field(default_factory=_bat)
    bat_by_ground_scoring: defaultdict[str, BatSplit] = field(default_factory=_bat)
    # Keyed "<bowling type>|<phase>". This is what makes a phase plan genuinely
    # phase-specific rather than a global ranking filtered by convention.
    bat_by_type_phase: defaultdict[str, BatSplit] = field(default_factory=_bat)
    dismissals: defaultdict[str, int] = field(default_factory=lambda: defaultdict(int))
    dismissed_by_type: defaultdict[str, int] = field(default_factory=lambda: defaultdict(int))
    # Keyed "<pace or spin>|<how>", for dismissals while facing.
    dismissed_how: defaultdict[str, int] = field(default_factory=lambda: defaultdict(int))
    # Head-to-heads are keyed by the opponent's person id. The "outs" of
    # vs_bowler are the wickets that bowler took: a run-out is not theirs.
    vs_bowler: defaultdict[str, BatSplit] = field(default_factory=_bat)
    # The same duels innings by innings: every bowler faced, and every batter
    # bowled to. Both players of a duel hold the same Meeting objects.
    faced: defaultdict[str, list[Meeting]] = field(default_factory=_meetings)
    bowled_to: defaultdict[str, list[Meeting]] = field(default_factory=_meetings)
    bat_innings: list[BattingInnings] = field(default_factory=list)

    # --- bowling ---------------------------------------------------------
    bowl_overall: BowlSplit = field(default_factory=BowlSplit)
    bowl_by_hand: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_phase: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    # Keyed "<batter's hand>|<phase>".
    bowl_by_hand_phase: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_bat_order: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_venue: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_ground_assist: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_ground_scoring: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_opposition: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_country: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_home: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_year: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_innings_no: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    # How many balls the batter had faced (Aggregator._add_bowler_moments).
    bowl_by_batter_in: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_by_over: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    wicket_kinds: defaultdict[str, int] = field(default_factory=lambda: defaultdict(int))
    # Keyed "<batter's hand>|<how>".
    wickets_how: defaultdict[str, int] = field(default_factory=lambda: defaultdict(int))
    vs_batter: defaultdict[str, BowlSplit] = field(default_factory=_bowl)
    bowl_innings: list[BowlingInnings] = field(default_factory=list)

    # --- fielding --------------------------------------------------------
    fielding: FieldingRecord = field(default_factory=FieldingRecord)

    # ------------------------------------------------------------------
    # Batting
    # ------------------------------------------------------------------
    def add_batting_ball(self, d, *, bowler_type: str, bowler_family: str,
                         home: str, position: int, year: str, out: bool,
                         out_to_bowler: bool) -> None:
        faced = d.is_batter_ball
        dot = d.is_dot
        runs = d.runs_batter
        args = (runs, faced, out, dot, d.all_run)

        self.bat_overall.add(*args)
        self.bat_per_ball.add(*args)
        if bowler_type:
            self.bat_by_type[bowler_type].add(*args)
            self.bat_by_type_phase[f"{bowler_type}|{d.phase}"].add(*args)
        if bowler_family:
            self.bat_by_family[bowler_family].add(*args)
        self.bat_by_phase[d.phase].add(*args)
        self.bat_by_over[over_band(self.fmt, d.over)].add(*args)
        for split in self.match_splits(d, home=home, position=position, year=year):
            split.add(*args)
        # bat_by_entry is filled by add_entry_phase(), which needs the ball
        # index within the batter's own innings rather than the team's.
        if d.bowler_id:
            self.vs_bowler[d.bowler_id].add(runs, faced, out_to_bowler, dot, d.all_run)

    def match_splits(self, d, *, home: str, position: int, year: str) -> list[BatSplit]:
        """The splits that describe the match or the innings, not the ball."""
        out = []
        if d.bowling_team:
            out.append(self.bat_by_opposition[d.bowling_team])
        if d.country:
            out.append(self.bat_by_country[d.country])
        if d.venue_key:
            out.append(self.bat_by_venue[d.venue_key])
        if home:
            out.append(self.bat_by_home[home])
        out.append(self.bat_by_innings_no[str(d.innings)])
        # Chasing versus batting first is a limited-overs question. In a Test
        # only the fourth innings chases, and innings two and three are not
        # "batting first"; byInningsNo already splits Tests by innings.
        if self.fmt != "test":
            out.append(self.bat_by_chase["chasing" if d.chasing else "setting"])
        if year:
            out.append(self.bat_by_year[year])
        if position:
            out.append(self.bat_by_position[str(position)])
        return out

    def add_dismissal_off_strike(self, d, *, home: str, position: int, year: str) -> None:
        """Out without facing the ball: run out at the other end, timed out."""
        for split in (self.bat_overall,
                      *self.match_splits(d, home=home, position=position, year=year)):
            split.outs += 1

    def add_entry_phase(self, phase_key: str, runs: int, faced: bool,
                        out: bool, dot: bool) -> None:
        """Split by how far into the batter's own innings the ball came.

        'New at the crease' vs 'set' is one of the most actionable weaknesses in
        the game - a batter who averages 45 but is dismissed disproportionately
        inside their first 15 balls has a very different plan bowled at them.
        """
        self.bat_by_entry[phase_key].add(runs, faced, out, dot)

    def add_batting_innings(self, inn: BattingInnings) -> None:
        self.bat_innings.append(inn)
        self.bat_overall.innings += 1
        if inn.out and inn.dismissal:
            self.dismissals[inn.dismissal] += 1
        if inn.position:
            self.bat_by_position[str(inn.position)].innings += 1

    # ------------------------------------------------------------------
    # Bowling
    # ------------------------------------------------------------------
    def add_bowling_ball(self, d, *, batter_hand: str, home: str,
                         year: str, wicket: bool, position: int = 0) -> None:
        # A bowler is charged with everything except byes and leg byes.
        conceded = d.runs_batter + d.wides + d.noballs
        legal = d.is_legal
        dot = legal and d.runs_total == 0
        four, six = d.is_boundary_four, d.is_boundary_six
        args = (conceded, legal, wicket, dot, four, six, d.wides, d.noballs)

        self.bowl_overall.add(*args)
        if batter_hand:
            self.bowl_by_hand[batter_hand].add(*args)
            self.bowl_by_hand_phase[f"{batter_hand}|{d.phase}"].add(*args)
        self.bowl_by_phase[d.phase].add(*args)
        self.bowl_by_over[over_band(self.fmt, d.over)].add(*args)
        if position:
            self.bowl_by_bat_order[bat_order(position)].add(*args)
        if d.venue_key:
            self.bowl_by_venue[d.venue_key].add(*args)
        if d.batting_team:
            self.bowl_by_opposition[d.batting_team].add(*args)
        if d.country:
            self.bowl_by_country[d.country].add(*args)
        if home:
            self.bowl_by_home[home].add(*args)
        if year:
            self.bowl_by_year[year].add(*args)
        self.bowl_by_innings_no[str(d.innings)].add(*args)
        if d.batter_id:
            self.vs_batter[d.batter_id].add(*args)
        if wicket and d.credited_wicket:
            self.wicket_kinds[d.credited_wicket.kind] += 1

    def add_bowling_innings(self, inn: BowlingInnings) -> None:
        self.bowl_innings.append(inn)
        self.bowl_overall.innings += 1

    # ------------------------------------------------------------------
    def add_ground_splits(self, ratings: dict[str, dict]) -> None:
        """Group the per-ground splits by how each ground has played.

        ``ratings`` maps VenueKeys to GroundRatings for this formatKey. Balls
        at a ground without a label are left out rather than called "even".
        """
        for by_venue, by_assist, by_scoring in (
            (self.bat_by_venue, self.bat_by_ground_assist, self.bat_by_ground_scoring),
            (self.bowl_by_venue, self.bowl_by_ground_assist, self.bowl_by_ground_scoring),
        ):
            for key, split in by_venue.items():
                rating = ratings.get(key)
                if rating is None:
                    continue
                if rating["assist"]:
                    by_assist[rating["assist"]].merge(split)
                if rating["scoring"]:
                    by_scoring[rating["scoring"]].merge(split)

    # ------------------------------------------------------------------
    def has_batting(self) -> bool:
        return self.bat_overall.balls >= 60

    def has_bowling(self) -> bool:
        """Is this a real bowling record, or a part-timer filling in?

        The gate used to be 60 balls, which gave specialist batters who bowl the
        occasional over a full Bowling section reading "0 wickets, best 0/0".
        Forty overs, or five wickets however few overs they came in, is the
        point at which the splits start meaning something."""
        return self.bowl_overall.balls >= 240 or self.bowl_overall.wickets >= 5

    def career_span(self) -> tuple[str, str]:
        dates = [i.date for i in self.bat_innings if i.date]
        dates += [i.date for i in self.bowl_innings if i.date]
        if not dates:
            return "", ""
        return min(dates), max(dates)
