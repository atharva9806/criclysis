"""Stream ball-by-ball matches into per-player aggregates.

The whole point of this module is that it never holds more than one match of
deliveries in memory. A full men's international corpus is ~10 million balls;
building a dataframe of that on a laptop is unpleasant, whereas a single
streaming pass with counters finishes in a couple of minutes.
"""
from __future__ import annotations

import logging
from collections import defaultdict

from .config import ALL_FORMATS, format_key
from .metrics.player import BattingInnings, BowlingInnings, Meeting, PlayerFormat
from .sources.cricsheet import NOT_DISMISSALS
from .styles import family as style_family
from .venues import TEAM_HOME

log = logging.getLogger(__name__)

# How far into their own innings a batter is still "new at the crease".
NEW_BATTER_BALLS = 15
SET_BATTER_BALLS = 40


#: So many scoreless balls in a row are pressure; fewer are just a dot ball.
DOTS_IN_A_ROW = 3
#: The last ball of each band of balls faced; the last band has no end.
_BANDS = (10, 20, 30, 50, 100)


def balls_faced_band(faced: int) -> str:
    """The band of the next ball, after so many faced: 0 -> "1-10", 10 -> "11-20", 100 -> "101+"."""
    start = 1
    for end in _BANDS:
        if faced < end:
            return f"{start}-{end}"
        start = end + 1
    return f"{start}+"


def entry_phase(balls_faced: int) -> str:
    if balls_faced < NEW_BATTER_BALLS:
        return "new"
    if balls_faced < SET_BATTER_BALLS:
        return "settling"
    return "set"


class Aggregator:
    """Accumulates one formatKey's worth of matches (one format, one gender)."""

    def __init__(self, fmt: str, styles: dict[str, str] | None = None,
                 hands: dict[str, str] | None = None, gender: str = "male"):
        self.fmt = fmt
        self.gender = gender
        self.format_key = format_key(fmt, gender)
        self.spec = ALL_FORMATS[fmt]
        # person id -> bowling type key / batting hand, supplied by enrichment.
        self.styles = styles or {}
        self.hands = hands or {}
        # Keyed by Cricsheet person id, never by name: names are not unique
        # (two different "Rashid Khan"s play T20Is).
        self.players: dict[str, PlayerFormat] = {}
        # person id -> (date, name) of their latest match, for display
        self.names: dict[str, tuple[str, str]] = {}
        # person id -> the name to show instead (names.py)
        self.known_as: dict[str, str] = {}
        self.team_of: dict[str, set[str]] = defaultdict(set)
        self.matches = 0
        self.deliveries = 0
        self.first_date = ""
        self.last_date = ""
        self.venues: set[str] = set()
        self.unknown_styles: set[str] = set()
        # Catches and stumpings, and those among them with no fielder named.
        self.held = 0
        self.held_unnamed = 0

    # ------------------------------------------------------------------
    def player(self, person_id: str, name: str = "") -> PlayerFormat:
        record = self.players.get(person_id)
        if record is None:
            record = PlayerFormat(player_id=person_id, name=name, fmt=self.fmt)
            self.players[person_id] = record
        return record

    def name_of(self, person_id: str) -> str:
        return self.known_as.get(person_id) or self.names.get(person_id, ("", person_id))[1]

    def _home_flag(self, team: str, country: str) -> str:
        if not country:
            return ""
        home = TEAM_HOME.get(team)
        if home is None:
            return ""
        return "home" if country in home else "away"

    # ------------------------------------------------------------------
    def add_match(self, match, deliveries: list) -> None:
        if not deliveries:
            return
        self.matches += 1
        self.deliveries += len(deliveries)
        if match.date:
            if not self.first_date or match.date < self.first_date:
                self.first_date = match.date
            if match.date > self.last_date:
                self.last_date = match.date
        for team, squad in match.players.items():
            for name in squad:
                pid = match.registry.get(name) or f"~{name}"
                self.team_of[pid].add(team)
                self.player(pid, name).matches += 1
        if match.venue_key:
            self.venues.add(match.venue_key)

        year = (match.date or "")[:4]

        # --- per-innings state -------------------------------------------
        # batting position is the order in which batters arrive at the crease
        order: dict[tuple[int, str], int] = {}
        next_position: dict[int, int] = defaultdict(lambda: 1)
        bat_innings: dict[tuple[int, str], BattingInnings] = {}
        bowl_innings: dict[tuple[int, str], BowlingInnings] = {}
        balls_faced: dict[tuple[int, str], int] = defaultdict(int)
        # maiden tracking: (innings, bowler, over) -> runs conceded
        over_runs: dict[tuple[int, str, int], int] = defaultdict(int)
        over_balls: dict[tuple[int, str, int], int] = defaultdict(int)

        for d in deliveries:
            self._add_delivery(d, match, year, order, next_position,
                               bat_innings, bowl_innings, balls_faced,
                               over_runs, over_balls)
        self._add_meetings(deliveries)
        self._add_moments(deliveries)
        self._add_bowler_moments(deliveries)
        self._add_fielding(match, deliveries)

        # --- close out innings -------------------------------------------
        maidens: dict[tuple[int, str], int] = defaultdict(int)
        for (inn_no, bowler, _over), runs in over_runs.items():
            if runs == 0 and over_balls[(inn_no, bowler, _over)] >= 6:
                maidens[(inn_no, bowler)] += 1

        for key, inn in bat_innings.items():
            self.player(key[1]).add_batting_innings(inn)
        for key, inn in bowl_innings.items():
            inn.maidens = maidens.get(key, 0)
            self.player(key[1]).add_bowling_innings(inn)

        # A player's display name is the one in their latest match.
        for name, pid in match.registry.items():
            if pid in self.players and match.date >= self.names.get(pid, ("",))[0]:
                self.names[pid] = (match.date, name)

    # ------------------------------------------------------------------
    def _add_meetings(self, deliveries: list) -> None:
        """Who faced whom in this match: one Meeting per batter, bowler and
        innings, kept with both players."""
        meetings: dict[tuple[str, str, int], Meeting] = {}

        def between(d, batter_id: str) -> Meeting:
            key = (batter_id, d.bowler_id, d.innings)
            if key not in meetings:
                meetings[key] = Meeting(d.date, d.match_id, d.innings)
            return meetings[key]

        for d in deliveries:
            if not d.bowler_id:
                continue
            if d.is_batter_ball:
                m = between(d, d.batter_id)
                m.balls += 1
                m.runs += d.runs_batter
                m.dots += d.is_dot
                m.fours += d.is_boundary_four
                m.sixes += d.is_boundary_six
            wicket = d.credited_wicket
            if wicket is not None and wicket.player_out_id:
                between(d, wicket.player_out_id).out = wicket.kind   # even off a wide (stumped)

        for (batter_id, bowler_id, _innings), m in meetings.items():
            self.player(batter_id).faced[bowler_id].append(m)
            self.player(bowler_id).bowled_to[batter_id].append(m)

    # ------------------------------------------------------------------
    def _add_moments(self, deliveries: list) -> None:
        """When in the over and in the innings each batter faced, and got out:
        the ball of the over, how many balls they had faced, and what they did
        with the one before. Every ball falls in one part of each."""
        legal: dict[tuple[int, int], int] = defaultdict(int)
        faced: dict[tuple[int, str], int] = defaultdict(int)
        dots: dict[tuple[int, str], int] = defaultdict(int)
        before: dict[tuple[int, str], str] = {}
        for d in deliveries:
            # A wide or no-ball is bowled again, so it counts as the ball it was meant to be.
            ball = min(legal[(d.innings, d.over)] + 1, 6)
            legal[(d.innings, d.over)] += d.is_legal
            key = (d.innings, d.batter_id)
            out = d.dismissal_of(d.batter_id)
            args = (d.runs_batter, d.is_batter_ball, out is not None, d.is_dot, d.all_run)
            batter = self.player(d.batter_id, d.batter)
            batter.bat_by_ball_in_over[str(ball)].add(*args)
            batter.bat_by_balls_faced[balls_faced_band(faced[key])].add(*args)
            batter.bat_by_ball_before[before.get(key, "first")].add(*args)
            family = style_family(self.styles.get(d.bowler_id, ""))
            if out is not None and family:
                batter.dismissed_how[f"{family}|{out.kind}"] += 1
            if d.is_batter_ball:
                faced[key] += 1
                dots[key] = 0 if d.runs_batter else dots[key] + 1
                before[key] = ("boundary" if d.is_boundary_four or d.is_boundary_six else
                               "run" if d.runs_batter else "dots" if dots[key] >= DOTS_IN_A_ROW else "dot")

    def _add_bowler_moments(self, deliveries: list) -> None:
        """How long the batter had been in when each ball was bowled, and how the
        wickets of right- and left-handers came. Every ball a bowler is charged
        with falls in one band.

        Also tried, and left out: the over of the spell, the ball of the over and
        what the ball before had brought. Bowlers differ there only as much as
        luck would make them (docs/ARCHITECTURE.md, "Face a bowler")."""
        faced: dict[tuple[int, str], int] = defaultdict(int)
        for d in deliveries:
            band = balls_faced_band(faced[(d.innings, d.batter_id)])
            faced[(d.innings, d.batter_id)] += d.is_batter_ball
            if not d.bowler_id:
                continue
            wicket = d.credited_wicket
            bowler = self.player(d.bowler_id, d.bowler)
            bowler.bowl_by_batter_in[band].add(
                d.runs_batter + d.wides + d.noballs, d.is_legal, wicket is not None,
                d.is_legal and d.runs_total == 0, d.is_boundary_four, d.is_boundary_six, d.wides, d.noballs)
            hand = self.hands.get(wicket.player_out_id, "") if wicket is not None else ""
            if hand:
                bowler.wickets_how[f"{hand}|{wicket.kind}"] += 1

    def _add_fielding(self, match, deliveries: list) -> None:
        """Catches, stumpings and run-outs, credited to whoever Cricsheet names.

        A substitute's are credited to nobody, and a catch has one catcher.
        Cricsheet does not say who kept wicket, or where anyone stood."""
        bowled_in: dict[int, str] = {}                       # innings -> the side in the field
        held: dict[tuple[int, str], int] = defaultdict(int)  # (innings, person) -> catches and stumpings
        for d in deliveries:
            bowled_in[d.innings] = d.bowling_team
            for w in d.wickets:
                if w.kind == "run out":
                    for pid, name in {f.person_id: f.name for f in w.fielders if not f.substitute}.items():
                        self.player(pid, name).fielding.run_outs += 1
                    continue
                if w.kind == "caught and bowled":
                    pid, name = d.bowler_id, d.bowler
                elif w.kind in ("caught", "stumped"):
                    self.held_unnamed += not w.fielders
                    if not w.fielders or w.fielders[0].substitute:
                        self.held += 1
                        continue
                    pid, name = w.fielders[0].person_id, w.fielders[0].name
                else:
                    continue
                self.held += 1
                record = self.player(pid, name).fielding
                if w.kind == "stumped":
                    record.stumpings += 1
                else:
                    record.catches += 1
                    record.caught_bowled += w.kind == "caught and bowled"
                held[d.innings, pid] += 1
        for side in bowled_in.values():
            for name in match.players.get(side, ()):
                self.player(match.registry.get(name) or f"~{name}", name).fielding.innings += 1
        for (_innings, pid), count in held.items():
            record = self.player(pid).fielding
            record.most = max(record.most, count)

    # ------------------------------------------------------------------
    def _batting_innings(self, d, person_id: str, name: str, order, next_position,
                         bat_innings) -> BattingInnings:
        """The innings of a batter at the crease (or dismissed) on this ball,
        opened on their first appearance - facing, at the non-striker's end,
        or out without facing (timed out) - which fixes their position."""
        key = (d.innings, person_id)
        inn = bat_innings.get(key)
        if inn is None:
            order[key] = next_position[d.innings]
            next_position[d.innings] += 1
            inn = BattingInnings(
                match_id=d.match_id, date=d.date, opposition=d.bowling_team,
                venue=d.venue, country=d.country, position=order[key],
                innings_no=d.innings, chasing=d.chasing, team=d.batting_team)
            bat_innings[key] = inn
            player = self.player(person_id, name)
            player.teams.add(d.batting_team)
        elif not inn.out and inn.dismissal in NOT_DISMISSALS:
            # Back at the crease after retiring hurt: the retirement no
            # longer describes how the innings ended.
            inn.dismissal = ""
        return inn

    def _add_delivery(self, d, match, year, order, next_position,
                      bat_innings, bowl_innings, balls_faced,
                      over_runs, over_balls) -> None:
        bat_key = (d.innings, d.batter_id)
        bowl_key = (d.innings, d.bowler_id)

        # Both batters at the crease have an innings, in order of arrival,
        # including one who is not out without ever facing a ball.
        inn = self._batting_innings(d, d.batter_id, d.batter, order, next_position, bat_innings)
        if d.non_striker_id:
            self._batting_innings(d, d.non_striker_id, d.non_striker, order, next_position,
                                  bat_innings)
        position = order[bat_key]

        bowler_type = self.styles.get(d.bowler_id, "")
        if not bowler_type and d.bowler_id:
            self.unknown_styles.add(d.bowler_id)
        bowler_family = style_family(bowler_type)
        batter_hand = self.hands.get(d.batter_id, "")

        bat_home = self._home_flag(d.batting_team, d.country)
        bowl_home = self._home_flag(d.bowling_team, d.country)

        # Retiring hurt (or not out) is not a dismissal: the batter is not out.
        striker_out = d.dismissal_of(d.batter_id)
        out_here = striker_out is not None
        credited = d.credited_wicket
        wicket_credited = credited is not None

        # --- batter ------------------------------------------------------
        batter = self.player(d.batter_id, d.batter)
        batter.add_batting_ball(
            d, bowler_type=bowler_type, bowler_family=bowler_family,
            home=bat_home, position=position, year=year, out=out_here,
            out_to_bowler=striker_out is not None and striker_out.bowler_credited)
        batter.add_entry_phase(entry_phase(balls_faced[bat_key]),
                               d.runs_batter, d.is_batter_ball, out_here, d.is_dot)
        if d.is_batter_ball:
            balls_faced[bat_key] += 1
        if out_here and bowler_type:
            batter.dismissed_by_type[bowler_type] += 1

        inn.runs += d.runs_batter
        if d.is_batter_ball:
            inn.balls += 1
        if d.is_boundary_four:
            inn.fours += 1
        elif d.is_boundary_six:
            inn.sixes += 1

        # --- every wicket on the ball ------------------------------------
        # A batter dismissed without facing it - run out at the other end,
        # timed out - is out all the same and counts against their average.
        # We record it in the overall figures, the innings log and the splits
        # that describe the match (year, opposition, country, ground ...), but
        # deliberately keep it out of the per-ball splits: being run out
        # backing up says nothing about how the batter plays leg spin.
        for w in d.wickets:
            if not w.player_out_id:
                continue
            winn = self._batting_innings(d, w.player_out_id, w.player_out, order,
                                         next_position, bat_innings)
            if not w.is_dismissal:
                if not winn.out:
                    winn.dismissal = w.kind      # "retired hurt": shown, not out
                continue
            winn.out = True
            winn.dismissal = w.kind
            winn.dismissed_by = d.bowler if w.bowler_credited else ""
            winn.dismissed_by_id = d.bowler_id if w.bowler_credited else ""
            if w.player_out_id != d.batter_id:
                self.player(w.player_out_id, w.player_out).add_dismissal_off_strike(
                    d, home=bat_home, position=order[(d.innings, w.player_out_id)], year=year)

        # --- bowler ------------------------------------------------------
        if d.bowler_id:
            bowler = self.player(d.bowler_id, d.bowler)
            bowler.teams.add(d.bowling_team)
            bowler.add_bowling_ball(d, batter_hand=batter_hand, home=bowl_home,
                                    year=year, wicket=wicket_credited, position=position)
            binn = bowl_innings.get(bowl_key)
            if binn is None:
                binn = BowlingInnings(
                    match_id=d.match_id, date=d.date, opposition=d.batting_team,
                    venue=d.venue, country=d.country, team=d.bowling_team,
                    innings_no=d.innings)
                bowl_innings[bowl_key] = binn
            conceded = d.runs_batter + d.wides + d.noballs
            binn.runs += conceded
            if d.is_legal:
                binn.balls += 1
                over_balls[(d.innings, d.bowler_id, d.over)] += 1
            binn.wickets += 1 if wicket_credited else 0
            over_runs[(d.innings, d.bowler_id, d.over)] += conceded

    # ------------------------------------------------------------------
    def finalise(self) -> None:
        """Settle each player's display name (their latest) and their teams."""
        for pid, record in self.players.items():
            record.name = self.name_of(pid) if pid in self.names else record.name
            record.teams |= self.team_of.get(pid, set())

    def add_ground_splits(self, ratings: dict[str, dict]) -> None:
        """Split every player by how the grounds have played. ``ratings`` maps
        VenueKeys to GroundRatings (grounds.py), which need the whole build."""
        for record in self.players.values():
            record.add_ground_splits(ratings)

    def summary(self) -> dict:
        return {
            "formatKey": self.format_key,
            "format": self.fmt,
            "gender": self.gender,
            "matches": self.matches,
            "deliveries": self.deliveries,
            "players": len(self.players),
            "venues": len(self.venues),
            "bowlersMissingStyle": len(self.unknown_styles),
            "catchesAndStumpings": self.held,
            "withNoFielderNamed": self.held_unnamed,
            "firstDate": self.first_date,
            "lastDate": self.last_date,
        }
